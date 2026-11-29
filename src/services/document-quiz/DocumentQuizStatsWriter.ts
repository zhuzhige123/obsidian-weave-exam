import type { App, TFile } from "obsidian";
import type {
	DocumentQuizItem,
	DocumentQuizStatsCommentV1,
	DocumentQuizWriteBackResult,
} from "../../types/document-quiz-types";
import type { QuestionTestStats, TestMode } from "../../types/question-bank-types";
import { extractBodyContent } from "../../utils/yaml-utils";
import {
	buildStatsCommentLine,
	ensureBlockIdInQuestionSlice,
	findQuestionSliceRangeInBody,
	patchQuestionSliceInBody,
	shiftDocumentQuizItemOffsets,
	upsertStatsCommentAfterBlockId,
} from "./DocumentQuizBlockIdWriter";
import { indexDocumentQuizStatsComments } from "./document-quiz-stats-index";
import { DocumentQuizStatsStorage } from "./DocumentQuizStatsStorage";

export class DocumentQuizStatsWriter {
	private readonly storage: DocumentQuizStatsStorage;

	constructor(private readonly app: App) {
		this.storage = new DocumentQuizStatsStorage(app);
	}

	async recordAttempt(options: {
		file: TFile;
		item: DocumentQuizItem;
		isCorrect: boolean;
		mode: TestMode;
		/** 同一会话中的全部题目，用于写回后平移后续题的偏移 */
		allItems?: DocumentQuizItem[];
	}): Promise<DocumentQuizWriteBackResult> {
		const { file, item, isCorrect, mode, allItems } = options;

		try {
			const fullContent = await this.app.vault.read(file);
			const bodyContent = extractBodyContent(fullContent);
			const frontmatterPrefix = fullContent.slice(0, fullContent.length - bodyContent.length);

			const blockId = item.blockId;
			const existingMeta = resolveAnnotationMeta(bodyContent, item);
			const storedStats = blockId
				? await this.storage.getStats(file.path, blockId)
				: undefined;
			// 注释与插件缓存取「作答次数更多」的一侧作基线，避免缓存落后导致次数回退
			const existingStats = pickRicherAttemptBaseline(existingMeta, storedStats);
			const nextStats = mergeAttempt(existingStats, isCorrect);
			const commentPayload = buildCommentPayload(nextStats, mode, existingMeta);
			item.created = commentPayload.created;
			const statsLine = buildStatsCommentLine(commentPayload);

			if (blockId && bodyContent.includes(`^${blockId}`)) {
				const patchedBody = upsertStatsCommentAfterBlockId(bodyContent, blockId, statsLine);
				if (patchedBody !== bodyContent) {
					await this.app.vault.modify(file, frontmatterPrefix + patchedBody);
					await this.storage.saveStats(file.path, blockId, nextStats);
					const bodyGrowth = patchedBody.length - bodyContent.length;
					if (bodyGrowth !== 0 && allItems && allItems.length > 0) {
						const anchor = bodyContent.indexOf(`^${blockId}`);
						const patchStart =
							anchor >= 0 ? anchor : (item.bodyOffsetStart ?? 0);
						const oldLength = Math.max(
							0,
							(item.bodyOffsetEnd ?? patchStart) - patchStart
						);
						shiftDocumentQuizItemOffsets(
							allItems,
							item.index,
							patchStart,
							oldLength,
							oldLength + bodyGrowth
						);
					}
					return { blockId, success: true };
				}
				// upsert 未命中块 ID 行（格式异常）时，落到下方 ensure 路径重建
			}

			const range = findQuestionSliceRangeInBody(bodyContent, {
				blockId: item.blockId,
				bodyOffsetStart: item.bodyOffsetStart,
				bodyOffsetEnd: item.bodyOffsetEnd,
			});
			if (!range) {
				return {
					blockId: item.blockId ?? "unknown",
					success: false,
					error: "question slice not found",
				};
			}

			const originalSlice = bodyContent.slice(range.start, range.end);
			const ensured = ensureBlockIdInQuestionSlice(originalSlice, item.blockId);
			const resolvedBlockId = ensured.blockId;
			const newSlice = `${ensured.updatedSlice.trimEnd()}\n`;
			const oldLength = range.end - range.start;

			let patchedBody = patchQuestionSliceInBody(
				bodyContent,
				range.start,
				range.end,
				newSlice
			);

			patchedBody = upsertStatsCommentAfterBlockId(
				patchedBody,
				resolvedBlockId,
				statsLine
			);
			if (!patchedBody.includes(statsLine)) {
				return {
					blockId: resolvedBlockId,
					success: false,
					error: "failed to upsert weave-test-stats comment",
				};
			}

			await this.app.vault.modify(file, frontmatterPrefix + patchedBody);
			await this.storage.saveStats(file.path, resolvedBlockId, nextStats);

			item.blockId = resolvedBlockId;
			// Stats comment is appended after the block-id line; include that growth so
			// later questions' body offsets stay aligned for multi-write sessions.
			const bodyGrowth = patchedBody.length - bodyContent.length;
			shiftDocumentQuizItemOffsets(
				allItems ?? [item],
				item.index,
				range.start,
				oldLength,
				oldLength + bodyGrowth
			);

			return { blockId: resolvedBlockId, success: true };
		} catch (error) {
			return {
				blockId: item.blockId ?? "unknown",
				success: false,
				error: error instanceof Error ? error.message : String(error),
			};
		}
	}

	/**
	 * 仅更新收藏 / 优先级元数据，保留已有作答统计。
	 * 无注释时会新建 attempts=0 的 weave-test-stats 注释。
	 */
	async upsertAnnotationMeta(options: {
		file: TFile;
		item: DocumentQuizItem;
		favorited?: boolean;
		priority?: number;
		allItems?: DocumentQuizItem[];
	}): Promise<DocumentQuizWriteBackResult> {
		const { file, item, favorited, priority, allItems } = options;

		try {
			const fullContent = await this.app.vault.read(file);
			const bodyContent = extractBodyContent(fullContent);
			const frontmatterPrefix = fullContent.slice(0, fullContent.length - bodyContent.length);
			const existingMeta = resolveAnnotationMeta(bodyContent, item);

			const nextFavorited =
				favorited !== undefined
					? favorited === true
					: existingMeta.favorited === true;
			const nextPriority =
				typeof priority === "number" && priority >= 1 && priority <= 4
					? priority
					: existingMeta.priority;

			item.favorited = nextFavorited;
			item.priority = nextPriority;
			item.created = existingMeta.created;

			const commentPayload: DocumentQuizStatsCommentV1 = {
				v: 1,
				attempts: existingMeta.attempts,
				correct: existingMeta.correct,
				accuracy: existingMeta.accuracy,
				lastAt: existingMeta.lastAt,
				lastMode: existingMeta.lastMode,
				favorited: nextFavorited ? true : undefined,
				priority:
					typeof nextPriority === "number" && nextPriority >= 2 && nextPriority <= 4
						? nextPriority
						: undefined,
				created: existingMeta.created,
			};
			const statsLine = buildStatsCommentLine(commentPayload);

			if (item.blockId && bodyContent.includes(`^${item.blockId}`)) {
				const patchedBody = upsertStatsCommentAfterBlockId(
					bodyContent,
					item.blockId,
					statsLine
				);
				await this.app.vault.modify(file, frontmatterPrefix + patchedBody);
				const bodyGrowth = patchedBody.length - bodyContent.length;
				if (bodyGrowth !== 0 && allItems && allItems.length > 0) {
					const anchor = bodyContent.indexOf(`^${item.blockId}`);
					const patchStart =
						anchor >= 0 ? anchor : (item.bodyOffsetStart ?? 0);
					const oldLength = Math.max(
						0,
						(item.bodyOffsetEnd ?? patchStart) - patchStart
					);
					shiftDocumentQuizItemOffsets(
						allItems,
						item.index,
						patchStart,
						oldLength,
						oldLength + bodyGrowth
					);
				}
				return { blockId: item.blockId, success: true };
			}

			const range = findQuestionSliceRangeInBody(bodyContent, {
				blockId: item.blockId,
				bodyOffsetStart: item.bodyOffsetStart,
				bodyOffsetEnd: item.bodyOffsetEnd,
			});
			if (!range) {
				return {
					blockId: item.blockId ?? "unknown",
					success: false,
					error: "question slice not found",
				};
			}

			const originalSlice = bodyContent.slice(range.start, range.end);
			const ensured = ensureBlockIdInQuestionSlice(originalSlice, item.blockId);
			const resolvedBlockId = ensured.blockId;
			const newSlice = `${ensured.updatedSlice.trimEnd()}\n`;
			const oldLength = range.end - range.start;

			let patchedBody = patchQuestionSliceInBody(
				bodyContent,
				range.start,
				range.end,
				newSlice
			);
			patchedBody = upsertStatsCommentAfterBlockId(
				patchedBody,
				resolvedBlockId,
				statsLine
			);

			await this.app.vault.modify(file, frontmatterPrefix + patchedBody);
			item.blockId = resolvedBlockId;
			const bodyGrowth = patchedBody.length - bodyContent.length;
			shiftDocumentQuizItemOffsets(
				allItems ?? [item],
				item.index,
				range.start,
				oldLength,
				oldLength + bodyGrowth
			);

			return { blockId: resolvedBlockId, success: true };
		} catch (error) {
			return {
				blockId: item.blockId ?? "unknown",
				success: false,
				error: error instanceof Error ? error.message : String(error),
			};
		}
	}

	async writeBackFromReviewedCard(
		file: TFile,
		item: DocumentQuizItem,
		isCorrect: boolean,
		mode: TestMode,
		allItems?: DocumentQuizItem[]
	): Promise<DocumentQuizWriteBackResult> {
		return this.recordAttempt({ file, item, isCorrect, mode, allItems });
	}
}

interface AnnotationMeta {
	attempts: number;
	correct: number;
	accuracy: number;
	lastAt?: string;
	lastMode?: TestMode;
	favorited?: boolean;
	priority?: number;
	created?: string;
}

function resolveCreatedTimestamp(
	item: DocumentQuizItem,
	indexedCreated?: string
): string {
	if (typeof indexedCreated === "string" && indexedCreated.trim()) {
		return indexedCreated.trim();
	}
	if (typeof item.created === "string" && item.created.trim()) {
		return item.created.trim();
	}
	return new Date().toISOString();
}

function resolveAnnotationMeta(
	bodyContent: string,
	item: DocumentQuizItem
): AnnotationMeta {
	const indexed = item.blockId
		? indexDocumentQuizStatsComments(bodyContent).get(item.blockId)
		: undefined;

	return {
		attempts: indexed?.attempts ?? 0,
		correct: indexed?.correct ?? 0,
		accuracy: indexed?.accuracy ?? 0,
		lastAt: indexed?.lastAt,
		lastMode: indexed?.lastMode,
		favorited: item.favorited === true || indexed?.favorited === true,
		priority:
			typeof item.priority === "number" && item.priority >= 1 && item.priority <= 4
				? item.priority
				: indexed?.priority,
		created: resolveCreatedTimestamp(item, indexed?.created),
	};
}

/** 以注释与缓存中作答次数更多的一侧为基线，防止回写把次数写小。 */
function pickRicherAttemptBaseline(
	commentMeta: AnnotationMeta,
	stored: QuestionTestStats | undefined
): QuestionTestStats {
	const fromComment = createEmptyTestStats();
	fromComment.totalAttempts = commentMeta.attempts;
	fromComment.correctAttempts = commentMeta.correct;
	fromComment.incorrectAttempts = Math.max(
		0,
		commentMeta.attempts - commentMeta.correct
	);
	fromComment.accuracy = commentMeta.accuracy;
	fromComment.lastTestDate = commentMeta.lastAt ?? fromComment.lastTestDate;

	if (!stored || stored.totalAttempts <= 0) {
		return fromComment;
	}
	if (commentMeta.attempts <= 0) {
		return stored;
	}
	return stored.totalAttempts >= commentMeta.attempts ? stored : fromComment;
}

function mergeAttempt(stats: QuestionTestStats, isCorrect: boolean): QuestionTestStats {
	const totalAttempts = stats.totalAttempts + 1;
	const correctAttempts = stats.correctAttempts + (isCorrect ? 1 : 0);
	const incorrectAttempts = totalAttempts - correctAttempts;
	const accuracy = totalAttempts > 0 ? correctAttempts / totalAttempts : 0;
	const consecutiveCorrect = isCorrect ? (stats.consecutiveCorrect ?? 0) + 1 : 0;

	return {
		...stats,
		totalAttempts,
		correctAttempts,
		incorrectAttempts,
		accuracy,
		lastScore: isCorrect ? 100 : 0,
		bestScore: Math.max(stats.bestScore ?? 0, isCorrect ? 100 : 0),
		lastTestDate: new Date().toISOString(),
		consecutiveCorrect,
		isInErrorBook: !isCorrect ? true : stats.isInErrorBook ?? false,
	};
}

function createEmptyTestStats(): QuestionTestStats {
	const now = new Date().toISOString();
	return {
		totalAttempts: 0,
		correctAttempts: 0,
		incorrectAttempts: 0,
		accuracy: 0,
		bestScore: 0,
		averageScore: 0,
		lastScore: 0,
		averageResponseTime: 0,
		fastestTime: 0,
		lastTestDate: now,
		isInErrorBook: false,
		consecutiveCorrect: 0,
	};
}

function buildCommentPayload(
	stats: QuestionTestStats,
	mode: TestMode,
	meta?: Pick<AnnotationMeta, "favorited" | "priority" | "created">
): DocumentQuizStatsCommentV1 {
	return {
		v: 1,
		attempts: stats.totalAttempts,
		correct: stats.correctAttempts,
		accuracy: stats.accuracy,
		lastAt: stats.lastTestDate,
		lastMode: mode,
		favorited: meta?.favorited === true ? true : undefined,
		// 1 为默认态，不写入注释，避免阅读视图误显示「P1」
		priority:
			typeof meta?.priority === "number" && meta.priority >= 2 && meta.priority <= 4
				? meta.priority
				: undefined,
		created:
			typeof meta?.created === "string" && meta.created.trim()
				? meta.created.trim()
				: new Date().toISOString(),
	};
}
