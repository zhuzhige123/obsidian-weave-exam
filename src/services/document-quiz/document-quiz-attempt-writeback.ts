import { TFile, type App } from "obsidian";
import type { Card } from "../../data/types";
import type { DocumentQuizWriteBackResult } from "../../types/document-quiz-types";
import { canonicalizeVaultPath, resolveVaultAbstractByPath } from "../exam/exam-source-index";
import {
	getDocumentQuizSessionService,
	parseDocumentQuizSessionIdFromBankId,
} from "./DocumentQuizSessionService";
import { DocumentQuizStatsWriter } from "./DocumentQuizStatsWriter";

/** 同一试卷文件串行写回，避免连答时 read-modify-write 互相覆盖。 */
const writeQueues = new Map<string, Promise<unknown>>();

function enqueueWrite<T>(filePath: string, task: () => Promise<T>): Promise<T> {
	const key = filePath;
	const previous = writeQueues.get(key) ?? Promise.resolve();
	const next = previous.catch(() => undefined).then(task);
	writeQueues.set(
		key,
		next.then(
			() => undefined,
			() => undefined
		)
	);
	return next;
}

/**
 * 文档测验答题写回：所有展示模式（标签页 / 浮层 / 模态）共用。
 * 根因：写回曾只挂在 DocumentQuizStudyShell，而默认 modal/overlay 不经过该外壳。
 */
export async function writeDocumentQuizAttemptForCard(
	app: App,
	bankId: string,
	card: Card,
	context: { isCorrect: boolean }
): Promise<DocumentQuizWriteBackResult | null> {
	const sessionId = parseDocumentQuizSessionIdFromBankId(bankId);
	if (!sessionId) {
		return null;
	}

	const sessionService = getDocumentQuizSessionService();
	const quizSession = sessionService.getSession(sessionId);
	const item = sessionService.findItemByCardUuid(sessionId, card.uuid);
	if (!quizSession || !item) {
		return {
			blockId: card.sourceBlock ?? "unknown",
			success: false,
			error: "document quiz item missing",
		};
	}

	const canonicalPath = canonicalizeVaultPath(app, quizSession.filePath);
	if (canonicalPath !== quizSession.filePath) {
		quizSession.filePath = canonicalPath;
	}

	return enqueueWrite(quizSession.filePath, async () => {
		const abstract = resolveVaultAbstractByPath(app, quizSession.filePath);
		if (!(abstract instanceof TFile)) {
			return {
				blockId: item.blockId ?? "unknown",
				success: false,
				error: `source file not found: ${quizSession.filePath}`,
			};
		}

		const writer = new DocumentQuizStatsWriter(app);
		const result = await writer.writeBackFromReviewedCard(
			abstract,
			item,
			context.isCorrect,
			quizSession.mode,
			quizSession.items
		);

		if (result.success && result.blockId) {
			item.blockId = result.blockId;
			card.sourceBlock = result.blockId;
		}

		return result;
	});
}
