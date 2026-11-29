/**
 * 考试学习界面：当前题型判定 / 选择题解析（纯函数）
 */

import type { ChoiceQuestion } from "../../parsing/choice-question-parser";
import { parseCardContent } from "../../parsing/card-content-parser";
import type { ClozeMode } from "../cloze-mode";
import { detectClozeModeFromContent } from "../cloze-mode";
import { isInputClozeQuestionContent } from "./input-cloze-utils";
import { hasLegacyChoiceOptionLines } from "./question-bank-study-content";
import {
	extractShortAnswerKey,
	splitQuestionAnswerContent,
} from "./short-answer-utils";

export type StudyQuestionTypeLabelKey =
	| "multipleChoice"
	| "singleChoice"
	| "inputCloze"
	| "shortAnswer"
	| "question";

export function parseChoiceQuestionFromContent(
	content: string | null | undefined
): ChoiceQuestion | null {
	if (!content) {
		return null;
	}

	try {
		const parsed = parseCardContent(content);
		return parsed.kind === "choice" ? parsed.choice : null;
	} catch {
		return null;
	}
}

export function isStudyInputClozeQuestion(
	content: string | null | undefined,
	choice: ChoiceQuestion | null
): boolean {
	return (
		!choice &&
		!!content &&
		isInputClozeQuestionContent(content)
	);
}

export function isStudyFreeTextQuestion(
	content: string | null | undefined,
	choice: ChoiceQuestion | null,
	isInputCloze: boolean
): boolean {
	if (choice || isInputCloze || !content) {
		return false;
	}
	return !hasLegacyChoiceOptionLines(content);
}

export function resolveStudyQuestionTypeLabelKey(input: {
	choice: ChoiceQuestion | null;
	isInputCloze: boolean;
	isFreeText: boolean;
}): StudyQuestionTypeLabelKey {
	if (input.choice?.isMultipleChoice) {
		return "multipleChoice";
	}
	if (input.choice) {
		return "singleChoice";
	}
	if (input.isInputCloze) {
		return "inputCloze";
	}
	if (input.isFreeText) {
		return "shortAnswer";
	}
	return "question";
}

export function buildChoiceOrderSeedSource(
	card: { uuid?: string; sourceFile?: string; content?: string },
	choiceQuestionText: string
): string {
	return `${card.uuid || card.sourceFile || card.content || ""}::${choiceQuestionText}`;
}

export function resolveStudyShortAnswerParts(
	content: string | null | undefined,
	choice: ChoiceQuestion | null,
	isInputCloze: boolean
): { stem: string; answer: string } {
	if (!content || choice || isInputCloze) {
		return { stem: "", answer: "" };
	}
	return splitQuestionAnswerContent(content);
}

export function resolveStudyShortAnswerReference(
	content: string | null | undefined,
	isFreeText: boolean
): string | null {
	if (!isFreeText || !content) {
		return null;
	}
	return extractShortAnswerKey(content);
}

export function resolveStudyClozeMode(
	content: string | null | undefined
): ClozeMode {
	return content ? detectClozeModeFromContent(content) : "reveal";
}
