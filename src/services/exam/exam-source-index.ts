import { normalizePath, TFile, TFolder, type App, type TAbstractFile } from "obsidian";
import { hasPotentialDocumentQuizContent } from "../document-quiz/DocumentQuizParser";
import { isDocumentQuizFrontmatterEnabled } from "../document-quiz/DocumentQuizDetector";

export type ExamSourceEntry = {
	id: string;
	type: "folder" | "file";
	path: string;
	includeSubfolders?: boolean;
};

export type ExamIndexedNote = {
	path: string;
	basename: string;
	questionHint: boolean;
};

function isMarkdownFile(file: TFile): boolean {
	return file.extension.toLowerCase() === "md";
}

/**
 * Obsidian vault 索引路径区分大小写；Windows 磁盘不区分。
 * 迁移默认写 `weave/exam` 时，若库内已有 `Weave/`，文件会落在 `Weave/exam`，
 * 而设置仍保存小写路径 → getAbstractFileByPath 直接 miss。
 */
export function resolveVaultAbstractByPath(
	app: App,
	rawPath: string
): TAbstractFile | null {
	const path = normalizePath(String(rawPath || "").trim());
	if (!path || path === "/" || path === ".") {
		return app.vault.getRoot();
	}

	const exact = app.vault.getAbstractFileByPath(path);
	if (exact) {
		return exact;
	}

	const segments = path.split("/").filter(Boolean);
	let current: TFolder = app.vault.getRoot();

	for (let i = 0; i < segments.length; i++) {
		const segment = segments[i];
		if (!segment) {
			return null;
		}
		const want = segment.toLowerCase();
		const child = current.children.find((entry) => entry.name.toLowerCase() === want);
		if (!child) {
			return null;
		}
		if (i === segments.length - 1) {
			return child;
		}
		if (!(child instanceof TFolder)) {
			return null;
		}
		current = child;
	}

	return null;
}

/** 把用户/设置里的路径纠正为 vault 索引中的真实路径（保留大小写）。 */
export function canonicalizeVaultPath(app: App, rawPath: string): string {
	const normalized = normalizePath(String(rawPath || "").trim());
	if (!normalized) {
		return normalized;
	}
	const resolved = resolveVaultAbstractByPath(app, normalized);
	return resolved?.path ?? normalized;
}

export function normalizeExamSourceEntries(raw: unknown): ExamSourceEntry[] {
	if (!Array.isArray(raw)) {
		return [];
	}
	const seen = new Set<string>();
	const out: ExamSourceEntry[] = [];
	for (const item of raw) {
		if (!item || typeof item !== "object") continue;
		const record = item as Record<string, unknown>;
		const type = record.type === "folder" || record.type === "file" ? record.type : null;
		const path = typeof record.path === "string" ? normalizePath(record.path.trim()) : "";
		if (!type || !path) continue;
		const id =
			typeof record.id === "string" && record.id.trim()
				? record.id.trim()
				: `${type}:${path}`;
		if (seen.has(id)) continue;
		seen.add(id);
		out.push({
			id,
			type,
			path,
			...(type === "folder"
				? { includeSubfolders: record.includeSubfolders !== false }
				: {}),
		});
	}
	return out;
}

/** 纠正来源路径大小写，并同步 id，避免重复条目。 */
export function canonicalizeExamSourceEntries(
	app: App,
	sources: ExamSourceEntry[]
): ExamSourceEntry[] {
	const seen = new Set<string>();
	const out: ExamSourceEntry[] = [];
	for (const source of normalizeExamSourceEntries(sources)) {
		const path = canonicalizeVaultPath(app, source.path);
		const id = `${source.type}:${path}`;
		if (seen.has(id)) {
			continue;
		}
		seen.add(id);
		out.push({
			...source,
			id,
			path,
		});
	}
	return out;
}

export async function collectExamNotesFromSources(
	app: App,
	sources: ExamSourceEntry[]
): Promise<ExamIndexedNote[]> {
	const byPath = new Map<string, ExamIndexedNote>();

	const considerFile = async (file: TFile) => {
		if (!isMarkdownFile(file) || byPath.has(file.path)) {
			return;
		}
		let questionHint = false;
		try {
			const content = await app.vault.cachedRead(file);
			questionHint =
				isDocumentQuizFrontmatterEnabled(content) || hasPotentialDocumentQuizContent(content);
		} catch {
			questionHint = false;
		}
		byPath.set(file.path, {
			path: file.path,
			basename: file.basename,
			questionHint,
		});
	};

	for (const source of sources) {
		const abstract = resolveVaultAbstractByPath(app, source.path);
		if (source.type === "file") {
			if (abstract instanceof TFile) {
				await considerFile(abstract);
			}
			continue;
		}
		if (!(abstract instanceof TFolder)) {
			continue;
		}
		const stack: TFolder[] = [abstract];
		while (stack.length > 0) {
			const folder = stack.pop()!;
			for (const child of folder.children) {
				if (child instanceof TFile) {
					await considerFile(child);
				} else if (child instanceof TFolder && source.includeSubfolders !== false) {
					stack.push(child);
				}
			}
		}
	}

	return [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path));
}
