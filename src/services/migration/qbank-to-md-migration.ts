import { Notice, normalizePath, TFile } from "obsidian";
import type WeaveExamPlugin from "../../main";
import { getV2PathsFromApp } from "../../config/paths";
import { logger } from "../../utils/logger";
import { DOC_QUIZ_CARD_DELIMITER } from "../document-quiz/document-quiz-constants";
import { buildStatsCommentLine } from "../document-quiz/DocumentQuizBlockIdWriter";
import { generateBlockId } from "../../utils/helpers";
import { isRecord, parseJsonUnknown } from "../../utils/typed-json";
import {
	canonicalizeVaultPath,
	normalizeExamSourceEntries,
} from "../exam/exam-source-index";
import { yieldToMainThread } from "../../utils/yield-to-main";
import {
	extractBodyContent,
	getCardMetadata,
} from "../../utils/yaml-utils";
import {
	resolveCardContentFromWeaveApi,
	resolveWeaveDomainAPI,
} from "../weave-integration/resolve-weave-domain-api";

/** Deck names that add no value as exam note tags. */
const NOISE_DECK_NAMES = new Set(["未归组卡片", "未分组", "ungrouped", "Ungrouped"]);

export interface QBankMigrationResult {
	migrated: number;
	skipped: number;
	errors: string[];
	outputPaths: string[];
	missingCardCount: number;
}

export interface QBankDeleteResult {
	deleted: number;
	skipped: number;
	errors: string[];
	deletedPaths: string[];
}

export interface QBankMigrationCandidateInfo {
	/** Path used for reading (may be .qbank.bak). */
	readPath: string;
	/** Logical bank path without .bak. */
	logicalPath: string;
	fromBackup: boolean;
	name: string;
	questionCount: number;
}

type LooseQBank = {
	name?: string;
	questions?: Array<{ cardUuid?: string; stats?: Record<string, unknown> }>;
	questionStats?: Record<string, unknown>;
	metadata?: Record<string, unknown>;
};

export type QBankCandidate = {
	readPath: string;
	logicalPath: string;
	fromBackup: boolean;
};

const WDECK_SCAN_YIELD_EVERY = 8;

function getWeaveCardApi(plugin: WeaveExamPlugin) {
	return resolveWeaveDomainAPI(plugin.app);
}

async function resolveCardMarkdownFromWeaveApi(
	api: NonNullable<ReturnType<typeof getWeaveCardApi>>,
	cardUuid: string
): Promise<string | null> {
	return resolveCardContentFromWeaveApi(api, cardUuid);
}

/**
 * Fallback when Weave API misses: read card bodies directly from vault `.wdeck` files.
 * Serial + periodic yield to avoid blocking the shared Obsidian runtime channel.
 */
async function buildVaultWdeckContentIndex(
	plugin: WeaveExamPlugin,
	neededUuids: Set<string>
): Promise<Map<string, string>> {
	const index = new Map<string, string>();
	if (neededUuids.size === 0) {
		return index;
	}

	const wdeckFiles = plugin.app.vault
		.getFiles()
		.filter((file) => file.path.toLowerCase().endsWith(".wdeck"));

	let scanned = 0;
	for (const file of wdeckFiles) {
		if (index.size >= neededUuids.size) {
			break;
		}
		scanned += 1;
		if (scanned % WDECK_SCAN_YIELD_EVERY === 0) {
			await yieldToMainThread(0);
		}
		try {
			const raw = await plugin.app.vault.cachedRead(file);
			const parsed = parseJsonUnknown(raw);
			if (!isRecord(parsed) || !Array.isArray(parsed.cards)) {
				continue;
			}
			for (const card of parsed.cards) {
				if (!isRecord(card)) continue;
				const uuid = typeof card.uuid === "string" ? card.uuid.trim() : "";
				if (!uuid || !neededUuids.has(uuid) || index.has(uuid)) continue;
				const content = typeof card.content === "string" ? card.content : "";
				if (content.trim()) {
					index.set(uuid, content);
				}
			}
		} catch (error) {
			logger.warn("[qbank-migrate] wdeck read failed:", file.path, error);
		}
	}

	return index;
}

/**
 * Prefer a single vault `.wdeck` scan (reliable even if Review API is cold),
 * then fill remaining gaps via Weave Official API.
 */
async function resolveCardContents(
	plugin: WeaveExamPlugin,
	uuids: string[]
): Promise<{ contents: Map<string, string>; missing: string[] }> {
	const unique = Array.from(
		new Set(uuids.map((uuid) => String(uuid || "").trim()).filter(Boolean))
	);
	const contents = new Map<string, string>();
	const missing: string[] = [];
	if (unique.length === 0) {
		return { contents, missing };
	}

	const needed = new Set(unique);
	const vaultIndex = await buildVaultWdeckContentIndex(plugin, needed);
	for (const uuid of unique) {
		const content = vaultIndex.get(uuid);
		if (content) {
			contents.set(uuid, content);
			needed.delete(uuid);
		}
	}

	const api = needed.size > 0 ? getWeaveCardApi(plugin) : null;
	if (api) {
		let i = 0;
		for (const uuid of [...needed]) {
			i += 1;
			if (i % 12 === 0) {
				await yieldToMainThread(0);
			}
			const content = await resolveCardMarkdownFromWeaveApi(api, uuid);
			if (content) {
				contents.set(uuid, content);
				needed.delete(uuid);
			}
		}
	}

	for (const uuid of needed) {
		missing.push(uuid);
	}

	return { contents, missing };
}

function toExamHashtag(raw: string): string | null {
	const cleaned = String(raw || "")
		.trim()
		.replace(/^#/, "")
		.replace(/\s+/g, "-")
		.replace(/[^\w\u4e00-\u9fff\-_/]/g, "");
	if (!cleaned) {
		return null;
	}
	return `#${cleaned}`;
}

/**
 * Keep Obsidian-native source links as-is:
 * - note link: [[笔记]]
 * - block embed/trace: ![[路径#^blockId]]
 */
function sourceToObsidianLink(source: unknown): string | null {
	const raw = Array.isArray(source)
		? source.find((entry): entry is string => typeof entry === "string" && entry.trim().length > 0)
		: source;
	if (typeof raw !== "string" || !raw.trim()) {
		return null;
	}
	const trimmed = raw.trim().replace(/^["']+|["']+$/g, "");
	const wikiMatch = trimmed.match(/(!?\[\[[^\]]+\]\])/);
	if (wikiMatch?.[1]) {
		return wikiMatch[1];
	}
	if (!trimmed) {
		return null;
	}
	return `[[${trimmed}]]`;
}

function stripTrailingBlockIdAndStats(body: string): string {
	const lines = body.split("\n");
	while (lines.length > 0) {
		const last = lines[lines.length - 1]?.trim() ?? "";
		if (!last) {
			lines.pop();
			continue;
		}
		if (/^<!--\s*weave-test-stats:/.test(last)) {
			lines.pop();
			continue;
		}
		if (/^\^[a-zA-Z0-9_-]+\s*$/.test(last)) {
			lines.pop();
			continue;
		}
		if (/\s\^[a-zA-Z0-9_-]+\s*$/.test(last)) {
			lines[lines.length - 1] = last.replace(/\s\^[a-zA-Z0-9_-]+\s*$/, "").trimEnd();
			continue;
		}
		break;
	}
	return lines.join("\n").trim();
}

function collectExamTagsFromCardMetadata(content: string): string[] {
	const meta = getCardMetadata(content);
	const tags = new Set<string>();
	for (const deck of meta.we_decks ?? []) {
		if (NOISE_DECK_NAMES.has(deck.trim())) {
			continue;
		}
		const tag = toExamHashtag(deck);
		if (tag) {
			tags.add(tag);
		}
	}
	for (const tagRaw of meta.tags ?? []) {
		const tag = toExamHashtag(tagRaw);
		if (tag) {
			tags.add(tag);
		}
	}
	return [...tags];
}

function bodyAlreadyHasSourceLink(body: string, sourceLink: string): boolean {
	return body.includes(sourceLink) || body.includes(`<!-- weave-source: ${sourceLink} -->`);
}

/**
 * Convert Weave Review card markdown into a clean exam-note question block:
 * no per-question YAML; decks/tags → #标签; source → Obsidian [[wikilink]] / ![[#^block]].
 */
export function convertCardContentToExamQuestionMarkdown(
	content: string,
	stats: unknown,
	blockId: string
): string {
	const meta = getCardMetadata(content);
	let body = extractBodyContent(content).trim();
	if (!body.includes("---div---")) {
		body = `${body}\n\n---div---\n\n`;
	}
	body = stripTrailingBlockIdAndStats(body);
	// Drop legacy weave-source HTML comments; rewrite as native links below.
	body = body
		.split("\n")
		.filter((line) => !/^\s*<!--\s*weave-source:/.test(line))
		.join("\n")
		.trim();

	const tags = collectExamTagsFromCardMetadata(content);
	const sourceLink = sourceToObsidianLink(meta.we_source);
	const parts: string[] = [body];

	if (tags.length > 0) {
		parts.push("", tags.join(" "));
	}
	if (sourceLink && !bodyAlreadyHasSourceLink(body, sourceLink)) {
		parts.push(sourceLink);
	}
	parts.push(`^${blockId}`);

	if (stats && isRecord(stats)) {
		parts.push(
			buildStatsCommentLine({
				v: 1,
				attempts: Number(stats.totalAttempts ?? stats.attempts ?? 0) || 0,
				correct:
					Number(stats.correctCount ?? stats.correctAttempts ?? stats.correct ?? 0) || 0,
				accuracy: Number(stats.currentAccuracy ?? stats.accuracy ?? 0) || 0,
			})
		);
	}

	return parts.join("\n").trimEnd();
}

function formatQuestionBlock(content: string, stats: unknown, blockId: string): string {
	return convertCardContentToExamQuestionMarkdown(content, stats, blockId);
}

function sanitizeFileName(name: string): string {
	return name.replace(/[\\/:*?"<>|]/g, "_").trim() || "exam-bank";
}

async function ensureFolder(plugin: WeaveExamPlugin, folder: string): Promise<void> {
	const parts = normalizePath(folder).split("/").filter(Boolean);
	let current = "";
	for (const part of parts) {
		current = current ? `${current}/${part}` : part;
		if (!(await plugin.app.vault.adapter.exists(current))) {
			await plugin.app.vault.createFolder(current);
		}
	}
}

async function listQBankFilesRecursive(
	plugin: WeaveExamPlugin,
	root: string,
	into: Set<string>
): Promise<void> {
	const normalizedRoot = normalizePath(root);
	if (!normalizedRoot || normalizedRoot === ".") {
		return;
	}
	let listed: { files: string[]; folders: string[] };
	try {
		listed = await plugin.app.vault.adapter.list(normalizedRoot);
	} catch {
		return;
	}
	for (const file of listed.files) {
		const lower = file.toLowerCase();
		if (lower.endsWith(".qbank") || lower.endsWith(".qbank.bak")) {
			into.add(normalizePath(file));
		}
	}
	for (const folder of listed.folders) {
		await listQBankFilesRecursive(plugin, folder, into);
	}
}

/** Prefer live `.qbank` over `.qbank.bak` for the same logical bank path. */
export function mergeQBankCandidatePaths(paths: Iterable<string>): QBankCandidate[] {
	const byLogical = new Map<string, QBankCandidate>();
	for (const rawPath of paths) {
		const path = normalizePath(rawPath);
		const lower = path.toLowerCase();
		const fromBackup = lower.endsWith(".qbank.bak");
		const logicalPath = fromBackup ? path.slice(0, -4) : path;
		const existing = byLogical.get(logicalPath);
		if (!existing) {
			byLogical.set(logicalPath, { readPath: path, logicalPath, fromBackup });
			continue;
		}
		if (existing.fromBackup && !fromBackup) {
			byLogical.set(logicalPath, { readPath: path, logicalPath, fromBackup });
		}
	}
	return [...byLogical.values()].sort((a, b) => a.logicalPath.localeCompare(b.logicalPath));
}

async function discoverRawQBankPaths(plugin: WeaveExamPlugin): Promise<Set<string>> {
	const vaultPaths = getV2PathsFromApp(plugin.app);
	const discovered = new Set<string>();
	const roots = [
		vaultPaths.questionBank.root,
		"weave/question-bank",
		"Weave/question-bank",
		"题库/weave/question-bank",
		normalizePath(
			`${plugin.settings.weaveParentFolder || ""}/weave/question-bank`.replace(/^\//, "")
		),
	].filter((root): root is string => Boolean(root && root !== "/weave/question-bank"));

	for (const root of roots) {
		await listQBankFilesRecursive(plugin, root, discovered);
	}

	for (const file of plugin.app.vault.getFiles()) {
		const lower = file.path.toLowerCase();
		if (lower.endsWith(".qbank") || lower.endsWith(".qbank.bak")) {
			discovered.add(file.path);
		}
	}

	return discovered;
}

function readBankMeta(
	raw: string,
	fallbackName: string
): { name: string; questionCount: number; bank: LooseQBank | null } {
	const parsed = parseJsonUnknown(raw);
	if (!isRecord(parsed)) {
		return { name: fallbackName, questionCount: 0, bank: null };
	}
	const bank = parsed as LooseQBank;
	const name =
		(typeof bank.name === "string" && bank.name.trim()) || fallbackName || "exam-bank";
	const questionCount = Array.isArray(bank.questions) ? bank.questions.length : 0;
	return { name, questionCount, bank };
}

function toQBankCandidateFromPath(rawPath: string): QBankCandidate {
	const path = normalizePath(rawPath);
	const lower = path.toLowerCase();
	const fromBackup = lower.endsWith(".qbank.bak");
	return {
		readPath: path,
		logicalPath: fromBackup ? path.slice(0, -4) : path,
		fromBackup,
	};
}

/**
 * Scan vault for migratable `.qbank` / `.qbank.bak` (no writes).
 * Lists every physical file so live + `.bak` can be selected independently (e.g. delete cleanup).
 */
export async function discoverQBankMigrationCandidates(
	plugin: WeaveExamPlugin
): Promise<QBankMigrationCandidateInfo[]> {
	const paths = [...(await discoverRawQBankPaths(plugin))].sort((a, b) =>
		a.localeCompare(b)
	);
	const infos: QBankMigrationCandidateInfo[] = [];

	for (let i = 0; i < paths.length; i += 1) {
		if (i > 0 && i % 4 === 0) {
			await yieldToMainThread(0);
		}
		const candidate = toQBankCandidateFromPath(paths[i]);
		const file = plugin.app.vault.getAbstractFileByPath(candidate.readPath);
		if (!(file instanceof TFile)) {
			continue;
		}
		try {
			const raw = await plugin.app.vault.cachedRead(file);
			const fallbackName = file.basename.replace(/\.qbank(\.bak)?$/i, "");
			const meta = readBankMeta(raw, fallbackName);
			infos.push({
				readPath: candidate.readPath,
				logicalPath: candidate.logicalPath,
				fromBackup: candidate.fromBackup,
				name: meta.name,
				questionCount: meta.questionCount,
			});
		} catch (error) {
			logger.warn("[qbank-migrate] preview failed:", candidate.readPath, error);
			infos.push({
				readPath: candidate.readPath,
				logicalPath: candidate.logicalPath,
				fromBackup: candidate.fromBackup,
				name: file.basename,
				questionCount: 0,
			});
		}
	}

	return infos;
}

async function migrateOneQBankFile(
	plugin: WeaveExamPlugin,
	candidate: QBankCandidate,
	outputFolder: string,
	contentByUuid: Map<string, string>,
	preloaded: { bank: LooseQBank; bankName: string }
): Promise<{ outPath: string; missingCardCount: number }> {
	const bank = preloaded.bank;
	const bankName = preloaded.bankName;
	const questions = Array.isArray(bank.questions) ? bank.questions : [];
	const statsMap = isRecord(bank.questionStats) ? bank.questionStats : {};

	const blocks: string[] = [];
	let missingCardCount = 0;

	for (const ref of questions) {
		const cardUuid = typeof ref?.cardUuid === "string" ? ref.cardUuid.trim() : "";
		if (!cardUuid) continue;
		const content = contentByUuid.get(cardUuid) ?? null;
		const stats =
			(isRecord(statsMap[cardUuid]) ? statsMap[cardUuid] : null) ??
			(isRecord(ref.stats) ? ref.stats : null);
		if (!content) {
			missingCardCount += 1;
			// Avoid ## headings here: heading-first parsing would swallow <-> questions.
			blocks.push(
				formatQuestionBlock(
					`缺少卡片正文\n\ncardUuid: \`${cardUuid}\`\n\n请确认该卡仍存在于库内 \`.wdeck\`（或启用 Weave Review）后重新迁移。\n\n---div---\n\n`,
					stats,
					`we-q-${generateBlockId()}`
				)
			);
			continue;
		}
		blocks.push(formatQuestionBlock(content, stats, `we-q-${generateBlockId()}`));
	}

	if (blocks.length === 0) {
		throw new Error("题组中没有可迁移的题目");
	}

	const header = `---
weave-doc-quiz: true
weave-exam-migrated-from: ${candidate.logicalPath}
---

# ${bankName}

`;
	const md =
		header +
		blocks.map((b) => `${DOC_QUIZ_CARD_DELIMITER}\n\n${b}\n`).join("\n") +
		`\n${DOC_QUIZ_CARD_DELIMITER}\n`;

	await ensureFolder(plugin, outputFolder);
	const outPath = normalizePath(`${outputFolder}/${sanitizeFileName(bankName)}.md`);
	const existing = plugin.app.vault.getAbstractFileByPath(outPath);
	if (existing instanceof TFile) {
		await plugin.app.vault.modify(existing, md);
	} else {
		await plugin.app.vault.create(outPath, md);
	}

	// Keep original .qbank / .qbank.bak untouched. User deletes after verifying Markdown.

	return { outPath, missingCardCount };
}

async function ensureExamSourceFolder(
	plugin: WeaveExamPlugin,
	folder: string
): Promise<void> {
	const canonical = canonicalizeVaultPath(plugin.app, folder);
	plugin.settings.examMdOutputFolder = canonical;
	const sources = normalizeExamSourceEntries(plugin.settings.examSources);
	const id = `folder:${canonical}`;
	if (
		sources.some(
			(entry) =>
				entry.id === id ||
				entry.path === canonical ||
				entry.path.toLowerCase() === canonical.toLowerCase()
		)
	) {
		plugin.settings.examSources = sources.map((entry) =>
			entry.path.toLowerCase() === canonical.toLowerCase()
				? { ...entry, id: `folder:${canonical}`, path: canonical }
				: entry
		);
		await plugin.saveSettings();
		return;
	}
	plugin.settings.examSources = [
		...sources,
		{ id, type: "folder", path: canonical, includeSubfolders: true },
	];
	await plugin.saveSettings();
}

/**
 * Migrate only the selected logical paths (or read paths). Never runs automatically.
 */
export async function migrateSelectedQBanksToMarkdown(
	plugin: WeaveExamPlugin,
	selectedPaths: string[],
	options?: { quiet?: boolean }
): Promise<QBankMigrationResult> {
	const errors: string[] = [];
	const outputPaths: string[] = [];
	let migrated = 0;
	let skipped = 0;
	let missingCardCount = 0;

	const selected = new Set(
		selectedPaths.map((path) => normalizePath(path)).filter(Boolean)
	);
	if (selected.size === 0) {
		if (!options?.quiet) {
			new Notice("请先勾选要迁移的题组");
		}
		return { migrated: 0, skipped: 0, errors: [], outputPaths: [], missingCardCount: 0 };
	}

	const outputFolder = normalizePath(plugin.settings.examMdOutputFolder || "weave/exam");
	const allCandidates = mergeQBankCandidatePaths(await discoverRawQBankPaths(plugin));
	const targets = allCandidates.filter(
		(candidate) =>
			selected.has(candidate.logicalPath) ||
			selected.has(candidate.readPath) ||
			selected.has(normalizePath(`${candidate.logicalPath}.bak`))
	);

	if (targets.length === 0) {
		if (!options?.quiet) {
			new Notice("勾选的题组已不存在，请重新扫描");
		}
		return { migrated: 0, skipped: 0, errors: [], outputPaths: [], missingCardCount: 0 };
	}

	// Collect all referenced card UUIDs once, then resolve bodies in one pass.
	const allUuids: string[] = [];
	const parsedBanks = new Map<
		string,
		{ candidate: QBankCandidate; bank: LooseQBank; bankName: string }
	>();
	for (const candidate of targets) {
		const file = plugin.app.vault.getAbstractFileByPath(candidate.readPath);
		if (!(file instanceof TFile)) {
			errors.push(`${candidate.readPath}: 找不到文件`);
			skipped += 1;
			continue;
		}
		try {
			const raw = await plugin.app.vault.read(file);
			const meta = readBankMeta(raw, file.basename.replace(/\.qbank(\.bak)?$/i, ""));
			if (!meta.bank) {
				errors.push(`${candidate.readPath}: 无效的 qbank JSON`);
				skipped += 1;
				continue;
			}
			parsedBanks.set(candidate.logicalPath, {
				candidate,
				bank: meta.bank,
				bankName: meta.name,
			});
			for (const ref of meta.bank.questions ?? []) {
				const uuid = typeof ref?.cardUuid === "string" ? ref.cardUuid.trim() : "";
				if (uuid) allUuids.push(uuid);
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			errors.push(`${candidate.readPath}: ${message}`);
			skipped += 1;
		}
	}

	const { contents: contentByUuid } = await resolveCardContents(plugin, allUuids);

	for (const entry of parsedBanks.values()) {
		try {
			const result = await migrateOneQBankFile(
				plugin,
				entry.candidate,
				outputFolder,
				contentByUuid,
				{ bank: entry.bank, bankName: entry.bankName }
			);
			outputPaths.push(result.outPath);
			missingCardCount += result.missingCardCount;
			migrated += 1;
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			errors.push(`${entry.candidate.readPath}: ${message}`);
			logger.error("[qbank-migrate]", entry.candidate.readPath, error);
			skipped += 1;
		}
	}

	if (migrated > 0) {
		await ensureExamSourceFolder(plugin, outputFolder);
	}

	if (!options?.quiet) {
		const missingHint =
			missingCardCount > 0 ? `；其中 ${missingCardCount} 题缺少正文` : "";
		const keepOldHint = "；旧 .qbank 未删除，确认新文件无误后再自行删除";
		new Notice(
			errors.length === 0
				? `已迁移 ${migrated} 个考试题组到 Markdown${missingHint}${keepOldHint}`
				: `已迁移 ${migrated} 个；失败 ${errors.length} 个${missingHint}${keepOldHint}`
		);
	}

	return { migrated, skipped, errors, outputPaths, missingCardCount };
}

/**
 * Trash selected `.qbank` / `.qbank.bak` files (respects Obsidian trash settings).
 * Does not touch migrated Markdown. Only deletes exact selected physical paths.
 */
export async function deleteSelectedQBankFiles(
	plugin: WeaveExamPlugin,
	selectedPaths: string[],
	options?: { quiet?: boolean }
): Promise<QBankDeleteResult> {
	const errors: string[] = [];
	const deletedPaths: string[] = [];
	let deleted = 0;
	let skipped = 0;

	const selected = [
		...new Set(selectedPaths.map((path) => normalizePath(path)).filter(Boolean)),
	];
	if (selected.length === 0) {
		if (!options?.quiet) {
			new Notice("请先勾选要删除的旧题组文件");
		}
		return { deleted: 0, skipped: 0, errors: [], deletedPaths: [] };
	}

	for (let i = 0; i < selected.length; i += 1) {
		if (i > 0 && i % 4 === 0) {
			await yieldToMainThread(0);
		}
		const path = selected[i];
		const lower = path.toLowerCase();
		if (!lower.endsWith(".qbank") && !lower.endsWith(".qbank.bak")) {
			errors.push(`${path}: 不是 .qbank / .qbank.bak`);
			skipped += 1;
			continue;
		}
		const file = plugin.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) {
			errors.push(`${path}: 找不到文件`);
			skipped += 1;
			continue;
		}
		try {
			await plugin.app.fileManager.trashFile(file);
			deletedPaths.push(path);
			deleted += 1;
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			errors.push(`${path}: ${message}`);
			logger.error("[qbank-migrate] delete failed:", path, error);
			skipped += 1;
		}
	}

	if (!options?.quiet) {
		new Notice(
			errors.length === 0
				? `已删除 ${deleted} 个旧题组文件（移入回收站）`
				: `已删除 ${deleted} 个；失败 ${errors.length} 个`
		);
	}

	return { deleted, skipped, errors, deletedPaths };
}
