import type { App } from "obsidian";
import { normalizePath } from "obsidian";
import type { QuestionTestStats } from "../../types/question-bank-types";
import { ExamPluginDataStore } from "../plugin-state/exam-plugin-data-store";
import { isRecord, parseJsonUnknown } from "../../utils/typed-json";

export function buildDocumentQuizStatsKey(filePath: string, blockId: string): string {
	const normalizedPath = normalizePath(filePath);
	return `${normalizedPath}#^${blockId}`;
}

export class DocumentQuizStatsStorage {
	constructor(private readonly app: App) {
		void this.app;
	}

	async loadAll(): Promise<Record<string, QuestionTestStats>> {
		return { ...ExamPluginDataStore.getInstance().getLocalState().documentQuizStatsByKey };
	}

	async getStats(filePath: string, blockId: string): Promise<QuestionTestStats | undefined> {
		const all = await this.loadAll();
		return all[buildDocumentQuizStatsKey(filePath, blockId)];
	}

	async saveStats(filePath: string, blockId: string, stats: QuestionTestStats): Promise<void> {
		const key = buildDocumentQuizStatsKey(filePath, blockId);
		await ExamPluginDataStore.getInstance().updateLocalState((state) => {
			state.documentQuizStatsByKey = {
				...state.documentQuizStatsByKey,
				[key]: stats,
			};
		});
	}

	async writeAll(statsByKey: Record<string, QuestionTestStats>): Promise<void> {
		await ExamPluginDataStore.getInstance().updateLocalState((state) => {
			state.documentQuizStatsByKey = { ...statsByKey };
		});
	}
}

export function parseStatsCommentJson(raw: string): Record<string, unknown> | null {
	const trimmed = raw.trim();
	const start = trimmed.indexOf("{");
	const end = trimmed.lastIndexOf("}");
	if (start < 0 || end <= start) {
		return null;
	}
	try {
		const parsed = parseJsonUnknown(trimmed.slice(start, end + 1));
		return isRecord(parsed) ? parsed : null;
	} catch {
		return null;
	}
}
