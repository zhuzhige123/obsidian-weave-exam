import type { Card } from "../../data/types";
import type { QuestionBankModeConfig } from "../../types/question-bank-types";

/**
 * Stub type only — Exam no longer runs a local QuestionBankService / card DB.
 * Kept so optional constructor parameters and legacy type imports compile.
 */
export type QuestionBankService = {
	getBankById?: (bankId: string) => { id: string; name?: string } | null | undefined;
	getQuestionById?: (bankId: string, questionId: string) => Promise<Card | null>;
	getQuestionsByBank?: (
		bankId: string,
		_unused?: unknown,
		_qbankFilePath?: string
	) => Promise<Card[]>;
	updateQuestion?: (uuid: string, patch: Record<string, unknown>) => Promise<unknown>;
	removeQuestionsFromBank?: (bankId: string, uuids: string[]) => Promise<unknown>;
	cleanupDeletedMemoryCards?: (uuids: string[]) => Promise<unknown>;
	updateBankConfig?: (bankId: string, config: QuestionBankModeConfig) => Promise<unknown>;
};
