/** Staging / document-quiz bank id helpers (no AI dependency). */

const STAGING_BANK_PREFIX = "staging-";
const DOCUMENT_QUIZ_BANK_ID_PREFIX = "staging-docquiz-";
const DOC_QUIZ_CARD_UUID_PREFIX = "weave-docquiz-";

export function buildStagingBankId(sessionId: string): string {
	return `${STAGING_BANK_PREFIX}${sessionId}`;
}

export function isStagingBankId(bankId: string | undefined | null): boolean {
	return typeof bankId === "string" && bankId.startsWith(STAGING_BANK_PREFIX);
}

export function buildDocumentQuizBankId(sessionId: string): string {
	return buildStagingBankId(`docquiz-${sessionId}`);
}

export function isDocumentQuizBankId(bankId: string | undefined | null): boolean {
	return typeof bankId === "string" && bankId.startsWith(DOCUMENT_QUIZ_BANK_ID_PREFIX);
}

export function parseDocumentQuizSessionIdFromBankId(
	bankId: string | undefined | null
): string | null {
	if (!isDocumentQuizBankId(bankId) || typeof bankId !== "string") {
		return null;
	}
	const sessionId = bankId.slice(DOCUMENT_QUIZ_BANK_ID_PREFIX.length).trim();
	return sessionId.length > 0 ? sessionId : null;
}

export function buildDocumentQuizCardUuid(sessionId: string, index: number): string {
	return `${DOC_QUIZ_CARD_UUID_PREFIX}${sessionId}-${index}`;
}

export function isDocumentQuizCardUuid(uuid: string | undefined | null): boolean {
	return typeof uuid === "string" && uuid.startsWith(DOC_QUIZ_CARD_UUID_PREFIX);
}
