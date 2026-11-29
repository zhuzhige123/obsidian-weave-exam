import { TFile } from "obsidian";
import type { App, TAbstractFile, WorkspaceLeaf } from "obsidian";
import { logger } from "./logger";

type WorkspaceCompat = Omit<App["workspace"], "revealLeaf" | "setActiveLeaf"> & {
	iterateAllLeaves?: (callback: (leaf: WorkspaceLeaf) => void) => void;
	revealLeaf?: (leaf: WorkspaceLeaf) => Promise<void> | void;
	/** Prefer object form; avoid deprecated (leaf, pushHistory, focus) overload. */
	setActiveLeaf?: (leaf: WorkspaceLeaf, options?: { focus?: boolean }) => void;
};

type LeafWithOptionalFileView = WorkspaceLeaf & {
	view: WorkspaceLeaf["view"] & {
		file?: TFile | null;
	};
};

function unwrapLinkText(linkText: string): string {
	let inner =
		linkText
			.trim()
			.replace(/^!?\[\[/, "")
			.replace(/\]\]$/, "")
			.trim() || "";

	// Wikilink 别名在最后一个 | 之后（PDF++ 的 #page=&rect= 等不会含 |）
	const aliasPipeIndex = inner.lastIndexOf("|");
	if (aliasPipeIndex >= 0) {
		inner = inner.slice(0, aliasPipeIndex).trim();
	}

	return inner;
}

function extractLinkSubpath(linkText: string): string {
	const unwrapped = unwrapLinkText(linkText);
	const hashIndex = unwrapped.indexOf("#");
	return hashIndex >= 0 ? unwrapped.slice(hashIndex + 1) : "";
}

function looksLikePdfVaultLink(linkText: string): boolean {
	return /\.pdf(?:#|$)/i.test(unwrapLinkText(linkText));
}

function buildOpenLinkArgForResolvedFile(file: TFile, subpath: string): string {
	return subpath ? `${file.path}#${subpath}` : file.path;
}

function findVaultFileByBasename(app: App, basename: string): TFile | null {
	const target = basename.toLowerCase();
	const matches = app.vault.getFiles().filter((file) => file.name.toLowerCase() === target);
	if (matches.length === 0) {
		return null;
	}

	return [...matches].sort((left, right) => left.path.length - right.path.length)[0] ?? null;
}

/** we_source 常用 ![[...]] 嵌入语法；Workspace 导航应使用 [[...]] 链接语法 */
export function toNavigationLinkText(linkText: string): string {
	const trimmed = String(linkText || "").trim();
	if (trimmed.startsWith("![[")) {
		return trimmed.replace(/^!\[\[/, "[[");
	}
	return trimmed;
}

/** Obsidian Workspace.openLinkText 使用无括号内部链接，如 path#^blockId */
export function toOpenLinkTextArg(linkText: string): string {
	return unwrapLinkText(linkText);
}

export function parseBlockIdFromLinkText(linkText: string): string | undefined {
	const subpath = unwrapLinkText(linkText).split("#").slice(1).join("#");
	const blockMatch = subpath.match(/\^([A-Za-z0-9-]+)/);
	return blockMatch?.[1];
}

function getLinkTargetPath(linkText: string): string {
	return unwrapLinkText(linkText).split("#")[0]?.trim() || "";
}

function collectAllLeaves(app: App): WorkspaceLeaf[] {
	const workspace = app.workspace as WorkspaceCompat;
	const leaves: WorkspaceLeaf[] = [];

	if (typeof workspace.iterateAllLeaves === "function") {
		workspace.iterateAllLeaves((leaf: WorkspaceLeaf) => {
			leaves.push(leaf);
		});
		return leaves;
	}

	const fallbackTypes = ["markdown", "pdf", "canvas", "image", "audio", "video", "media"];
	const seen = new Set<WorkspaceLeaf>();

	for (const type of fallbackTypes) {
		for (const leaf of app.workspace.getLeavesOfType(type)) {
			if (!seen.has(leaf)) {
				seen.add(leaf);
				leaves.push(leaf);
			}
		}
	}

	return leaves;
}

export function findLeafByFile(app: App, file: TFile): WorkspaceLeaf | null {
	for (const leaf of collectAllLeaves(app)) {
		const leafFile = (leaf as LeafWithOptionalFileView).view?.file;
		if (leafFile?.path === file.path) {
			return leaf;
		}
	}

	return null;
}

export function revealLeaf(app: App, leaf: WorkspaceLeaf, focus = true): void {
	const workspace = app.workspace as WorkspaceCompat;

	try {
		const maybeRevealLeaf = workspace?.["revealLeaf"];
		if (typeof maybeRevealLeaf === "function") {
			void maybeRevealLeaf.call(workspace, leaf);
		}
	} catch { /* no-op */ }

	if (!focus) {
		return;
	}

	try {
		workspace.setActiveLeaf?.(leaf, { focus: true });
	} catch { /* no-op */ }
}

function resolveLinkFile(
	app: App,
	linkText: string,
	contextPath: string,
	fallbackContextPaths: string[] = []
): TFile | null {
	const targetPath = getLinkTargetPath(linkText);
	if (!targetPath) return null;

	const contextCandidates = [contextPath, ...fallbackContextPaths].filter(
		(path, index, paths) => Boolean(path) && paths.indexOf(path) === index
	);

	const resolutionContexts = ["", ...contextCandidates];
	for (const context of resolutionContexts) {
		const linked = app.metadataCache.getFirstLinkpathDest(targetPath, context);
		if (linked instanceof TFile) {
			return linked;
		}
	}

	const direct = app.vault.getAbstractFileByPath(targetPath);
	if (direct instanceof TFile) {
		return direct;
	}

	const basename = targetPath.split("/").pop()?.trim();
	if (!basename) {
		return null;
	}

	for (const context of resolutionContexts) {
		const linked = app.metadataCache.getFirstLinkpathDest(basename, context);
		if (linked instanceof TFile) {
			return linked;
		}
	}

	return findVaultFileByBasename(app, basename);
}

function resolveFile(app: App, fileOrPath: TFile | string): TFile | null {
	if (typeof fileOrPath !== "string") return fileOrPath;

	const abstractFile: TAbstractFile | null = app.vault.getAbstractFileByPath(fileOrPath);
	return abstractFile instanceof TFile ? abstractFile : null;
}

export function canResolveVaultLinkForOpen(
	app: App,
	linkText: string,
	contextPath: string,
	fallbackContextPaths: string[] = []
): boolean {
	const openLinkArg = toOpenLinkTextArg(linkText);
	const subpath = extractLinkSubpath(openLinkArg);
	if (looksLikePdfVaultLink(openLinkArg) && subpath) {
		return resolveLinkFile(app, openLinkArg, contextPath, fallbackContextPaths) !== null;
	}
	return true;
}

export async function openLinkWithExistingLeaf(
	app: App,
	linkText: string,
	contextPath: string,
	options: {
		openInNewTab?: boolean;
		focus?: boolean;
		fallbackContextPaths?: string[];
	} = {}
): Promise<WorkspaceLeaf | null> {
	const { openInNewTab = false, focus = true, fallbackContextPaths = [] } = options;
	const openLinkArg = toOpenLinkTextArg(linkText);
	const subpath = extractLinkSubpath(openLinkArg);
	const targetFile = resolveLinkFile(app, openLinkArg, contextPath, fallbackContextPaths);
	const hasSubpath = Boolean(subpath);
	const linkSourcePath = targetFile?.path ?? contextPath;

	// PDF++ 等：必须先解析到 vault 内 PDF，否则 openLinkText 会把整段当成新笔记名
	if (hasSubpath && looksLikePdfVaultLink(openLinkArg) && !targetFile) {
		return null;
	}

	// 块链接 / 标题锚点 / PDF++ 页定位：交给 Obsidian 官方 openLinkText
	if (hasSubpath) {
		const finalOpenArg = targetFile
			? buildOpenLinkArgForResolvedFile(targetFile, subpath)
			: openLinkArg;

		if (!targetFile && !linkSourcePath) {
			return null;
		}

		await app.workspace.openLinkText(
			finalOpenArg,
			linkSourcePath,
			openInNewTab ? "tab" : false,
			{ active: focus }
		);
		return targetFile
			? findLeafByFile(app, targetFile)
			: app.workspace.getMostRecentLeaf?.() ?? null;
	}

	if (targetFile) {
		const existingLeaf = findLeafByFile(app, targetFile);
		if (existingLeaf) {
			revealLeaf(app, existingLeaf, focus);
			return existingLeaf;
		}

		return await openFileWithExistingLeaf(app, targetFile, {
			openInNewTab,
			focus,
		});
	}

	await app.workspace.openLinkText(
		openLinkArg,
		linkSourcePath,
		openInNewTab ? "tab" : false,
		{ active: focus }
	);
	return app.workspace.getMostRecentLeaf?.() ?? null;
}

export async function openFileWithExistingLeaf(
	app: App,
	fileOrPath: TFile | string,
	options: {
		openInNewTab?: boolean;
		focus?: boolean;
		openState?: Record<string, unknown>;
	} = {}
): Promise<WorkspaceLeaf | null> {
	const { openInNewTab = false, focus = true, openState } = options;
	const file = resolveFile(app, fileOrPath);
	if (!file) return null;

	const existingLeaf = findLeafByFile(app, file);
	if (existingLeaf) {
		revealLeaf(app, existingLeaf, focus);
		return existingLeaf;
	}

	const leaf = openInNewTab ? app.workspace.getLeaf("tab") : app.workspace.getLeaf(false);
	await leaf.openFile(file, { active: focus, state: openState });

	if (focus) {
		revealLeaf(app, leaf, focus);
	}

	return leaf;
}

/**
 * detach 前若当前焦点在待关闭列表中，先切到其它 leaf（避免 Obsidian 无法 detach 活动页）。
 * 使用 getMostRecentLeaf 替代已弃用的 workspace.activeLeaf。
 */
export function releaseActiveWorkspaceLeafBeforeDetach(
	workspace: WorkspaceCompat,
	leavesToClose: WorkspaceLeaf[],
	logContext: string
): void {
	const active = workspace.getMostRecentLeaf?.() ?? null;
	if (!active || !leavesToClose.includes(active)) {
		return;
	}

	const fallback =
		workspace.getLeavesOfType("markdown").find((leaf) => !leavesToClose.includes(leaf)) ??
		workspace.getMostRecentLeaf?.() ??
		null;

	if (!fallback || fallback === active || leavesToClose.includes(fallback)) {
		return;
	}

	try {
		workspace.setActiveLeaf?.(fallback, { focus: false });
	} catch (error) {
		logger.warn(`${logContext} setActiveLeaf before detach failed:`, error);
	}
}
