/**
 * 简答 / 问答题：从 ---div--- 背面提取参考答案，并做宽松文本比对。
 */

import { extractBodyContent } from "../yaml-utils";

const DIVIDER_REGEX = /---div---/i;

export function splitQuestionAnswerContent(content: string): {
	stem: string;
	answer: string;
} {
	const raw = extractBodyContent(String(content ?? ""));
	const parts = raw.split(DIVIDER_REGEX);
	const stem = (parts[0] ?? "").trim();
	const answer = (parts[1] ?? "").trim();
	return { stem, answer };
}

export function extractShortAnswerKey(content: string): string | null {
	const { answer } = splitQuestionAnswerContent(content);
	return answer ? answer : null;
}

export function normalizeFreeTextAnswer(value: string): string {
	return value
		.trim()
		.replace(/\s+/g, " ")
		.toLowerCase();
}

export function checkShortAnswerMatch(
	userAnswer: string,
	correctAnswer: string
): boolean {
	const left = normalizeFreeTextAnswer(userAnswer);
	const right = normalizeFreeTextAnswer(correctAnswer);
	if (!left || !right) {
		return false;
	}
	return left === right;
}
