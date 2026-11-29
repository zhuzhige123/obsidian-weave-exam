/**
 * Lightweight exam session persistence for Markdown document quizzes.
 * Stored in data.json → localState.examSessions (no cache/ folder).
 */
import type { App } from "obsidian";
import type {
	PersistedTestSession,
	QuestionTestStats,
	TestHistoryEntry,
} from "../../types/question-bank-types";
import { ExamPluginDataStore } from "../plugin-state/exam-plugin-data-store";
import { isRecord } from "../../utils/typed-json";

export interface ExamSessionPersistStore {
	saveInProgressSession(bankId: string, session: PersistedTestSession): Promise<void>;
	loadInProgressSession(bankId: string): Promise<PersistedTestSession | null>;
	clearInProgressSession(bankId: string): Promise<void>;
	appendTestHistoryEntry(
		bankId: string,
		entry: TestHistoryEntry,
		maxEntries?: number
	): Promise<void>;
	loadGlobalQuestionStats(): Promise<Record<string, QuestionTestStats>>;
	saveGlobalQuestionStats(statsByUuid: Record<string, QuestionTestStats>): Promise<void>;
	saveSessionArchive(bankId: string, sessionId: string, archive: unknown): Promise<void>;
}

/**
 * data.json-backed session store for exam runtime.
 */
export class ExamSessionStorage implements ExamSessionPersistStore {
	constructor(private readonly app: App) {
		void this.app;
	}

	async initialize(): Promise<void> {
		// No plugin-dir folders to create; state lives in data.json.
	}

	async saveInProgressSession(bankId: string, session: PersistedTestSession): Promise<void> {
		await ExamPluginDataStore.getInstance().updateLocalState((state) => {
			state.examSessions.inProgress = {
				...state.examSessions.inProgress,
				[bankId]: session,
			};
		});
	}

	async loadInProgressSession(bankId: string): Promise<PersistedTestSession | null> {
		return (
			ExamPluginDataStore.getInstance().getLocalState().examSessions.inProgress[bankId] ?? null
		);
	}

	async clearInProgressSession(bankId: string): Promise<void> {
		await ExamPluginDataStore.getInstance().updateLocalState((state) => {
			if (!(bankId in state.examSessions.inProgress)) {
				return;
			}
			const next = { ...state.examSessions.inProgress };
			delete next[bankId];
			state.examSessions.inProgress = next;
		});
	}

	async loadTestHistory(bankId: string): Promise<TestHistoryEntry[]> {
		const list =
			ExamPluginDataStore.getInstance().getLocalState().examSessions.testHistory[bankId];
		return Array.isArray(list) ? list : [];
	}

	async appendTestHistoryEntry(
		bankId: string,
		entry: TestHistoryEntry,
		maxEntries = 200
	): Promise<void> {
		await ExamPluginDataStore.getInstance().updateLocalState((state) => {
			const current = state.examSessions.testHistory[bankId];
			const list = Array.isArray(current) ? [...current] : [];
			const byId = new Map(list.map((item) => [item.sessionId, item]));
			byId.set(entry.sessionId, entry);
			const merged = Array.from(byId.values()).sort(
				(a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
			);
			state.examSessions.testHistory = {
				...state.examSessions.testHistory,
				[bankId]: merged.length > maxEntries ? merged.slice(-maxEntries) : merged,
			};
		});
	}

	async loadGlobalQuestionStats(): Promise<Record<string, QuestionTestStats>> {
		return {
			...ExamPluginDataStore.getInstance().getLocalState().examSessions.questionStats,
		};
	}

	async saveGlobalQuestionStats(statsByUuid: Record<string, QuestionTestStats>): Promise<void> {
		await ExamPluginDataStore.getInstance().updateLocalState((state) => {
			state.examSessions.questionStats = { ...statsByUuid };
		});
	}

	async saveSessionArchive(bankId: string, sessionId: string, archive: unknown): Promise<void> {
		await ExamPluginDataStore.getInstance().updateLocalState((state) => {
			const existing = state.examSessions.sessionArchives[bankId];
			const bankArchives = isRecord(existing) ? { ...existing } : {};
			bankArchives[sessionId] = archive;
			state.examSessions.sessionArchives = {
				...state.examSessions.sessionArchives,
				[bankId]: bankArchives,
			};
		});
	}
}
