import { TFile, type App } from "obsidian";
import type { Card } from "../../data/types";
import type { DocumentQuizItem } from "../../types/document-quiz-types";
import { generateId } from "../../utils/helpers";
import { logger } from "../../utils/logger";
import {
	hasPotentialDocumentQuizContent,
	parseDocumentQuizContent,
} from "../document-quiz/DocumentQuizParser";
import { isDocumentQuizFrontmatterEnabled } from "../document-quiz/DocumentQuizDetector";
import { mergeStoredStatsIntoItems } from "../document-quiz/document-quiz-parse-summary";
import { DocumentQuizStatsStorage } from "../document-quiz/DocumentQuizStatsStorage";
import {
	buildDocumentQuizBankId,
	buildDocumentQuizCards,
	getDocumentQuizSessionService,
} from "../document-quiz/DocumentQuizSessionService";
import {
	canonicalizeExamSourceEntries,
	collectExamNotesFromSources,
	normalizeExamSourceEntries,
	type ExamSourceEntry,
} from "./exam-source-index";

export const EXAM_MD_MANAGEMENT_SESSION_ID = "exam-md-management";

export type ExamMdManagementEntry = {
	filePath: string;
	fileName: string;
	item: DocumentQuizItem;
};

export type ExamMdManagementBundle = {
	cards: Card[];
	entriesByUuid: Map<string, ExamMdManagementEntry>;
	sourceCount: number;
	noteCount: number;
	questionCount: number;
};

let liveBundle: ExamMdManagementBundle | null = null;

export function getLiveExamMdManagementBundle(): ExamMdManagementBundle | null {
	return liveBundle;
}

export function clearLiveExamMdManagementBundle(): void {
	liveBundle = null;
	getDocumentQuizSessionService().clearSession(EXAM_MD_MANAGEMENT_SESSION_ID);
}

/**
 * Parse all Markdown notes under examSources into management cards.
 * Keeps a live session so selected cards can open exam config later.
 */
export async function loadExamMdManagementCards(
	app: App,
	rawSources: ExamSourceEntry[]
): Promise<ExamMdManagementBundle> {
	const sources = canonicalizeExamSourceEntries(app, normalizeExamSourceEntries(rawSources));
	if (sources.length === 0) {
		const empty: ExamMdManagementBundle = {
			cards: [],
			entriesByUuid: new Map(),
			sourceCount: 0,
			noteCount: 0,
			questionCount: 0,
		};
		liveBundle = empty;
		getDocumentQuizSessionService().clearSession(EXAM_MD_MANAGEMENT_SESSION_ID);
		return empty;
	}

	const notes = await collectExamNotesFromSources(app, sources);
	const withQuestions = notes.filter((note) => note.questionHint);
	const statsStorage = new DocumentQuizStatsStorage(app);
	const storedStats = await statsStorage.loadAll();

	const allCards: Card[] = [];
	const allItems: DocumentQuizItem[] = [];
	const entriesByUuid = new Map<string, ExamMdManagementEntry>();
	let globalIndex = 0;

	for (const note of withQuestions) {
		const abstract = app.vault.getAbstractFileByPath(note.path);
		if (!(abstract instanceof TFile)) {
			continue;
		}

		let content: string;
		try {
			content = await app.vault.cachedRead(abstract);
		} catch (error) {
			logger.warn("[ExamMdManagement] read failed:", note.path, error);
			continue;
		}

		if (
			!isDocumentQuizFrontmatterEnabled(content) &&
			!hasPotentialDocumentQuizContent(content)
		) {
			continue;
		}

		const parsed = parseDocumentQuizContent(note.path, content);
		if (parsed.items.length === 0) {
			continue;
		}

		const rawBlocksByIndex = new Map(
			parsed.items.map((item, index) => [item.index, parsed.rawBlocks[index] ?? item.content])
		);
		const enriched = mergeStoredStatsIntoItems(
			parsed.items,
			note.path,
			storedStats,
			rawBlocksByIndex
		).filter((item) => item.status !== "error");

		if (enriched.length === 0) {
			continue;
		}

		// Remap item.index to a global stable index for management session uuids.
		const remapped = enriched.map((item) => {
			const next = { ...item, index: globalIndex };
			globalIndex += 1;
			return next;
		});

		const cards = await buildDocumentQuizCards({
			sessionId: EXAM_MD_MANAGEMENT_SESSION_ID,
			filePath: note.path,
			items: remapped,
			statsStorage,
		});

		for (let i = 0; i < remapped.length; i++) {
			const item = remapped[i];
			const card = cards[i];
			const enrichedItem = enriched[i];
			if (!item || !card || !enrichedItem) {
				continue;
			}
			// Preserve original per-file index in metadata for writeback.
			card.metadata = {
				...card.metadata,
				documentQuizItemIndex: item.index,
				documentQuizSourceFile: note.path,
				documentQuizOriginalIndex: enrichedItem.index,
			};
			allCards.push(card);
			allItems.push(item);
			entriesByUuid.set(card.uuid, {
				filePath: note.path,
				fileName: note.basename,
				item: {
					...item,
					// Keep original index for stats / writeback keyed by block.
					index: enrichedItem.index,
				},
			});
		}
	}

	getDocumentQuizSessionService().createSession(
		{
			filePath: sources[0]?.path ?? "exam-md",
			fileName: "md文件试题源",
			items: allItems,
			cards: allCards,
			mode: "exam",
		},
		EXAM_MD_MANAGEMENT_SESSION_ID
	);

	const bundle: ExamMdManagementBundle = {
		cards: allCards,
		entriesByUuid,
		sourceCount: sources.length,
		noteCount: withQuestions.length,
		questionCount: allCards.length,
	};
	liveBundle = bundle;
	return bundle;
}

export function resolveExamMdManagementEntries(
	uuids: string[]
): ExamMdManagementEntry[] {
	const bundle = liveBundle;
	if (!bundle) {
		return [];
	}
	const out: ExamMdManagementEntry[] = [];
	for (const uuid of uuids) {
		const entry = bundle.entriesByUuid.get(uuid);
		if (entry) {
			out.push(entry);
		}
	}
	return out;
}

/** Plain JSON-safe card payload for Review card management. */
export function serializeExamMdCards(cards: Card[]): Card[] {
	return cards.map((card) => ({
		...card,
		id: card.id || generateId(),
		tags: [...(card.tags ?? [])],
		stats: card.stats
			? {
					...card.stats,
					testStats: card.stats.testStats ? { ...card.stats.testStats } : undefined,
				}
			: card.stats,
		metadata: card.metadata ? { ...card.metadata } : undefined,
	}));
}

export function buildExamMdBankDeckId(): string {
	return buildDocumentQuizBankId(EXAM_MD_MANAGEMENT_SESSION_ID);
}
