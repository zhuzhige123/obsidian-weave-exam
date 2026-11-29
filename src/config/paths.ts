/**
 * Weave Exam 路径配置
 *
 * Vault（可同步）:
 *   weave/exam/                  Markdown 试卷输出（设置可改）
 *   weave/question-bank/         考试计划 / .qbank 迁移残留路径
 *
 * 插件安装目录（Obsidian 惯例）:
 *   main.js / manifest.json / styles.css / data.json
 *
 * 本地 UI / 会话 / 测验索引一律写在 data.json → localState，
 * 不再使用插件目录下的 state/、cache/ 子文件夹。
 *
 * getPluginPaths().state / .cache 仅保留给一次性迁移旧文件。
 */

import { type App, normalizePath } from "obsidian";
import { isCallable } from "../utils/dynamic-access";
import { isRecord } from "../utils/typed-json";

declare const __WEAVE_EXAM_STANDALONE__: boolean;

type PluginFolderSettings = {
	settings?: {
		weaveParentFolder?: string;
	};
};

type AppWithPluginAccess = {
	vault?: {
		configDir?: string;
	};
	plugins?: {
		getPlugin?: (pluginId: string) => PluginFolderSettings | null | undefined;
		plugins?: Record<string, PluginFolderSettings | null | undefined>;
	};
};

function getActiveWeavePluginId(): string {
	if (typeof __WEAVE_EXAM_STANDALONE__ !== "undefined" && __WEAVE_EXAM_STANDALONE__) {
		return "weave-exam";
	}
	return "weave";
}

/**
 * 运行时已登记的 Weave 父目录（由插件 load/save settings 写入）。
 */
let registeredWeaveParentFolder: string | undefined;

export function setActiveWeaveParentFolder(parentFolder?: string): void {
	registeredWeaveParentFolder = normalizeWeaveParentFolder(parentFolder);
}

export function clearActiveWeaveParentFolder(): void {
	registeredWeaveParentFolder = undefined;
}

function readLooseProperty(value: unknown, key: string): unknown {
	if (typeof value !== "object" || value === null) {
		return undefined;
	}
	try {
		return Reflect.get(value, key);
	} catch {
		return undefined;
	}
}

function readLooseString(value: unknown, key: string): string | undefined {
	const raw = readLooseProperty(value, key);
	return typeof raw === "string" ? raw : undefined;
}

export function resolveWeaveParentFolderFromApp(app?: App | AppWithPluginAccess): string {
	if (registeredWeaveParentFolder !== undefined) {
		return registeredWeaveParentFolder;
	}

	try {
		const pluginId = getActiveWeavePluginId();
		const pluginsContainer = readLooseProperty(app, "plugins");
		const pluginsMap = readLooseProperty(pluginsContainer, "plugins");
		const getPlugin = readLooseProperty(pluginsContainer, "getPlugin");

		const fromMap = isRecord(pluginsMap)
			? (readLooseProperty(pluginsMap, pluginId) ?? readLooseProperty(pluginsMap, "weave"))
			: undefined;
		const fromGetter = isCallable(getPlugin)
			? Reflect.apply(getPlugin, pluginsContainer, [pluginId]) ??
				Reflect.apply(getPlugin, pluginsContainer, ["weave"])
			: undefined;
		const plugin = fromMap ?? fromGetter;
		const settings = readLooseProperty(plugin, "settings");
		return normalizeWeaveParentFolder(readLooseString(settings, "weaveParentFolder"));
	} catch {
		return "";
	}
}

export const WEAVE_DATA = "weave";

/** Exclude folders for vault scans (exam parse / migration helpers). */
export const STATIC_BATCH_PARSE_EXCLUDE_FOLDERS = [".trash", "node_modules", ".git"] as const;

export function normalizeWeaveParentFolder(parentFolder?: string): string {
	const raw = (parentFolder || "").trim();
	if (!raw || raw === "." || raw === "/") return "";
	const normalized = normalizePath(raw);
	if (!normalized || normalized === "." || normalized === "/") return "";
	if (normalized === WEAVE_DATA) return "";
	return normalized;
}

export function getReadableWeaveRoot(parentFolder?: string): string {
	const parent = normalizeWeaveParentFolder(parentFolder);
	return parent ? normalizePath(`${parent}/${WEAVE_DATA}`) : WEAVE_DATA;
}

export function getV2Paths(parentFolder?: string) {
	const root = getReadableWeaveRoot(parentFolder);

	return {
		root,
		schemaVersion: `${root}/schema-version.md`,
		questionBank: {
			root: `${root}/question-bank`,
			banks: `${root}/question-bank/banks.json`,
			banksDir: `${root}/question-bank/banks`,
			questionStats: `${root}/question-bank/question-stats.json`,
			testHistory: `${root}/question-bank/test-history.json`,
			inProgress: `${root}/question-bank/in-progress.json`,
			sessionArchives: `${root}/question-bank/session-archives.json`,
			errorBook: `${root}/question-bank/error-book.json`,
			examPlans: `${root}/question-bank/exam-plans.json`,
		},
	} as const;
}

export function getV2PathsFromApp(app?: App | AppWithPluginAccess) {
	return getV2Paths(resolveWeaveParentFolderFromApp(app));
}

function requireVaultConfigDir(app?: { vault?: { configDir?: string } }): string {
	const configDir = app?.vault?.configDir?.trim();
	if (!configDir) {
		throw new Error("Weave plugin paths require vault.configDir from an initialized App.");
	}
	return configDir;
}

export function getPluginDirById(
	app: { vault: { configDir: string } } | undefined,
	pluginId: string
): string {
	const configDir = requireVaultConfigDir(app);
	return `${configDir}/plugins/${pluginId}`;
}

export function getPluginDir(app?: { vault: { configDir: string } }): string {
	return getPluginDirById(app, getActiveWeavePluginId());
}

export function getPluginPathsById(
	app: { vault: { configDir: string } } | undefined,
	pluginId: string
) {
	const root = getPluginDirById(app, pluginId);
	const cacheRoot = `${root}/cache`;
	const indicesRoot = `${cacheRoot}/indices`;
	const migrationRoot = `${cacheRoot}/migration`;
	const stateRoot = `${root}/state`;
	return {
		root,
		state: {
			root: stateRoot,
			studySession: `${stateRoot}/study-session.json`,
			localStorage: `${stateRoot}/local-storage.json`,
		},
		indices: {
			root: indicesRoot,
		},
		cache: {
			root: cacheRoot,
		},
		backups: `${root}/backups`,
		migration: {
			root: migrationRoot,
			state: `${migrationRoot}/migration-state.json`,
		},
	} as const;
}

export function getPluginPaths(app?: { vault: { configDir: string } }) {
	return getPluginPathsById(app, getActiveWeavePluginId());
}

export function getBackupFolder(app: { vault: { configDir: string } }): string {
	return getPluginPaths(app).backups;
}

export function getIndexPath(indexName: string, app?: { vault: { configDir: string } }): string {
	return `${getPluginPaths(app).indices.root}/${indexName}.json`;
}

export function getBackupPath(
	app: { vault: { configDir: string } },
	backupId?: string
): string {
	const folder = getBackupFolder(app);
	return backupId ? `${folder}/${backupId}` : folder;
}

/** Vault media manifest filename (avoid colliding with plugin manifest.json). */
export const MEDIA_MANIFEST_FILENAME = ".manifest.json";

export function getMediaManifestPath(basePath: string): string {
	return `${basePath}/${MEDIA_MANIFEST_FILENAME}`;
}
