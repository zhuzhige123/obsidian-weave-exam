/**
 * Exam 本地状态统一落在 data.json（loadData / saveData）。
 * 不再使用插件目录下的 state/、cache/ 子文件夹。
 */
import type { App } from "obsidian";
import { normalizePath } from "obsidian";
import type {
	PersistedTestSession,
	QuestionTestStats,
	TestHistoryEntry,
} from "../../types/question-bank-types";
import { getPluginDir, getPluginPaths } from "../../config/paths";
import { logger } from "../../utils/logger";
import { isRecord, parseJsonUnknown } from "../../utils/typed-json";

export interface ExamSessionsLocalState {
	inProgress: Record<string, PersistedTestSession>;
	testHistory: Record<string, TestHistoryEntry[]>;
	questionStats: Record<string, QuestionTestStats>;
	sessionArchives: Record<string, Record<string, unknown>>;
}

export interface ExamLocalState {
	kv: Record<string, string>;
	documentQuizStatsByKey: Record<string, QuestionTestStats>;
	examSessions: ExamSessionsLocalState;
}

export interface ExamDataHost {
	app: App;
	settings: {
		localState?: Partial<ExamLocalState> | null;
	};
	saveSettings(): Promise<void>;
}

function emptySessions(): ExamSessionsLocalState {
	return {
		inProgress: {},
		testHistory: {},
		questionStats: {},
		sessionArchives: {},
	};
}

export function createEmptyExamLocalState(): ExamLocalState {
	return {
		kv: {},
		documentQuizStatsByKey: {},
		examSessions: emptySessions(),
	};
}

function normalizeStringMap(value: unknown): Record<string, string> {
	if (!isRecord(value)) {
		return {};
	}
	const out: Record<string, string> = {};
	for (const [key, entry] of Object.entries(value)) {
		if (typeof entry === "string") {
			out[key] = entry;
		}
	}
	return out;
}

function normalizeStatsMap(value: unknown): Record<string, QuestionTestStats> {
	if (!isRecord(value)) {
		return {};
	}
	return value as Record<string, QuestionTestStats>;
}

function normalizeSessions(value: unknown): ExamSessionsLocalState {
	const base = emptySessions();
	if (!isRecord(value)) {
		return base;
	}
	if (isRecord(value.inProgress)) {
		base.inProgress = value.inProgress as Record<string, PersistedTestSession>;
	}
	if (isRecord(value.testHistory)) {
		const history: Record<string, TestHistoryEntry[]> = {};
		for (const [bankId, list] of Object.entries(value.testHistory)) {
			if (Array.isArray(list)) {
				history[bankId] = list as TestHistoryEntry[];
			}
		}
		base.testHistory = history;
	}
	if (isRecord(value.questionStats)) {
		base.questionStats = value.questionStats as Record<string, QuestionTestStats>;
	}
	if (isRecord(value.sessionArchives)) {
		const archives: Record<string, Record<string, unknown>> = {};
		for (const [bankId, bankArchives] of Object.entries(value.sessionArchives)) {
			if (isRecord(bankArchives)) {
				archives[bankId] = { ...bankArchives };
			}
		}
		base.sessionArchives = archives;
	}
	return base;
}

export function normalizeExamLocalState(raw: unknown): ExamLocalState {
	const empty = createEmptyExamLocalState();
	if (!isRecord(raw)) {
		return empty;
	}
	return {
		kv: normalizeStringMap(raw.kv),
		documentQuizStatsByKey: normalizeStatsMap(raw.documentQuizStatsByKey),
		examSessions: normalizeSessions(raw.examSessions),
	};
}

export class ExamPluginDataStore {
	private static instance: ExamPluginDataStore | null = null;
	private host: ExamDataHost | null = null;
	private writeChain: Promise<void> = Promise.resolve();
	private migrated = false;

	static getInstance(): ExamPluginDataStore {
		if (!this.instance) {
			this.instance = new ExamPluginDataStore();
		}
		return this.instance;
	}

	bind(host: ExamDataHost): void {
		this.host = host;
		host.settings.localState = normalizeExamLocalState(host.settings.localState);
	}

	getLocalState(): ExamLocalState {
		if (!this.host) {
			return createEmptyExamLocalState();
		}
		const normalized = normalizeExamLocalState(this.host.settings.localState);
		this.host.settings.localState = normalized;
		return normalized;
	}

	async updateLocalState(
		mutator: (state: ExamLocalState) => void | Promise<void>
	): Promise<ExamLocalState> {
		const run = this.writeChain.then(async () => {
			if (!this.host) {
				throw new Error("ExamPluginDataStore is not bound");
			}
			const next = normalizeExamLocalState(this.host.settings.localState);
			await mutator(next);
			this.host.settings.localState = next;
			await this.host.saveSettings();
			return next;
		});
		this.writeChain = run.then(
			() => undefined,
			() => undefined
		);
		return run;
	}

	getKv(): Record<string, string> {
		return { ...this.getLocalState().kv };
	}

	async replaceKv(entries: Record<string, string>): Promise<void> {
		await this.updateLocalState((state) => {
			state.kv = normalizeStringMap(entries);
		});
	}

	async updateKv(mutator: (entries: Record<string, string>) => void): Promise<void> {
		await this.updateLocalState((state) => {
			const entries = { ...state.kv };
			mutator(entries);
			state.kv = normalizeStringMap(entries);
		});
	}

	/**
	 * One-shot migrate from legacy plugin-dir state/ + cache/ into data.json, then delete those dirs.
	 */
	async migrateLegacyPluginDirFiles(): Promise<void> {
		if (this.migrated || !this.host) {
			return;
		}
		this.migrated = true;

		const app = this.host.app;
		const adapter = app.vault.adapter;
		const pluginRoot = getPluginDir(app);
		const paths = getPluginPaths(app);
		const localStoragePath = paths.state.localStorage;
		const statsPath = normalizePath(`${pluginRoot}/state/document-quiz/stats.json`);
		const sessionsDir = normalizePath(`${paths.cache.root}/exam-sessions`);

		let changed = false;
		const next = this.getLocalState();

		try {
			if (Object.keys(next.kv).length === 0 && (await adapter.exists(localStoragePath))) {
				const raw = await adapter.read(localStoragePath);
				const parsed = parseJsonUnknown(raw);
				const kv = normalizeStringMap(parsed);
				if (Object.keys(kv).length > 0) {
					next.kv = kv;
					changed = true;
				}
			}
		} catch (error) {
			logger.warn("[ExamDataStore] migrate local-storage.json failed:", error);
		}

		try {
			if (
				Object.keys(next.documentQuizStatsByKey).length === 0 &&
				(await adapter.exists(statsPath))
			) {
				const raw = await adapter.read(statsPath);
				const parsed = parseJsonUnknown(raw);
				if (isRecord(parsed) && isRecord(parsed.statsByKey)) {
					next.documentQuizStatsByKey = normalizeStatsMap(parsed.statsByKey);
					changed = true;
				}
			}
		} catch (error) {
			logger.warn("[ExamDataStore] migrate document-quiz stats failed:", error);
		}

		try {
			const sessions = next.examSessions;
			const loadMap = async <T>(name: string): Promise<Record<string, T>> => {
				const filePath = `${sessionsDir}/${name}`;
				if (!(await adapter.exists(filePath))) {
					return {};
				}
				const parsed = parseJsonUnknown(await adapter.read(filePath));
				return isRecord(parsed) ? (parsed as Record<string, T>) : {};
			};

			if (Object.keys(sessions.inProgress).length === 0) {
				const map = await loadMap<PersistedTestSession>("in-progress.json");
				if (Object.keys(map).length > 0) {
					sessions.inProgress = map;
					changed = true;
				}
			}
			if (Object.keys(sessions.testHistory).length === 0) {
				const map = await loadMap<TestHistoryEntry[]>("test-history.json");
				if (Object.keys(map).length > 0) {
					sessions.testHistory = map;
					changed = true;
				}
			}
			if (Object.keys(sessions.questionStats).length === 0) {
				const map = await loadMap<QuestionTestStats>("question-stats.json");
				if (Object.keys(map).length > 0) {
					sessions.questionStats = map;
					changed = true;
				}
			}
			if (Object.keys(sessions.sessionArchives).length === 0) {
				const map = await loadMap<Record<string, unknown>>("session-archives.json");
				if (Object.keys(map).length > 0) {
					sessions.sessionArchives = map;
					changed = true;
				}
			}
			next.examSessions = sessions;
		} catch (error) {
			logger.warn("[ExamDataStore] migrate exam-sessions failed:", error);
		}

		if (changed) {
			this.host.settings.localState = next;
			await this.host.saveSettings();
		}

		await this.removeLegacyDirs(app, pluginRoot);
	}

	private async removeLegacyDirs(app: App, pluginRoot: string): Promise<void> {
		const adapter = app.vault.adapter;
		const targets = [
			normalizePath(`${pluginRoot}/state`),
			normalizePath(`${pluginRoot}/cache`),
			normalizePath(`${pluginRoot}/backups`),
		];

		for (const target of targets) {
			try {
				if (await adapter.exists(target)) {
					await adapter.rmdir(target, true);
					logger.info(`[ExamDataStore] removed legacy plugin dir: ${target}`);
				}
			} catch (error) {
				logger.warn(`[ExamDataStore] failed to remove ${target}:`, error);
			}
		}
	}
}
