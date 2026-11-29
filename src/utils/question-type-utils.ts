import type { Card } from "../data/types";
import { parseChoiceQuestion } from "../parsing/choice-question-parser";
import { isInputClozeQuestionContent } from "./question-bank/input-cloze-utils";

export type QuestionTypeLabelFormat = "short" | "long" | "emoji";

/** 考试题组 / 会话筛选使用的题型标识 */
export type DetectedQuestionType =
	| "single_choice"
	| "multiple_choice"
	| "cloze"
	| "short_answer"
	| "choice"
	| "judge";

const QUESTION_TYPE_ALIASES: Record<string, DetectedQuestionType> = {
	single_choice: "single_choice",
	single: "single_choice",
	"single-choice": "single_choice",
	multiple_choice: "multiple_choice",
	multiple: "multiple_choice",
	"multiple-choice": "multiple_choice",
	choice: "choice",
	cloze: "cloze",
	"cloze-deletion": "cloze",
	fill: "cloze",
	"fill-in-blank": "cloze",
	short_answer: "short_answer",
	qa: "short_answer",
	"basic-qa": "short_answer",
	basic: "short_answer",
	judge: "judge",
};

const QUESTION_TYPE_LABELS: Record<string, Record<QuestionTypeLabelFormat, string>> = {
	single_choice: {
		short: "单选",
		long: "单选题",
		emoji: "📝 单选",
	},
	multiple_choice: {
		short: "多选",
		long: "多选题",
		emoji: "☑️ 多选",
	},
	choice: {
		short: "选择",
		long: "选择题",
		emoji: "📝 选择",
	},
	cloze: {
		short: "填空",
		long: "填空题",
		emoji: "📋 填空",
	},
	short_answer: {
		short: "问答",
		long: "问答题",
		emoji: "✍️ 问答",
	},
	judge: {
		short: "判断",
		long: "判断题",
		emoji: "⚖️ 判断",
	},
};

export function normalizeQuestionType(type?: string | null): string | undefined {
	if (!type) return undefined;
	const normalized = String(type).trim().toLowerCase();
	return QUESTION_TYPE_ALIASES[normalized] || normalized;
}

/**
 * 从卡片正文识别考试题型（与能否加入考试题组的判定同源）。
 * 无明确结构时返回 undefined，由调用方决定是否降级为 short_answer。
 */
export function detectQuestionTypeFromContent(content?: string | null): DetectedQuestionType | undefined {
	if (!content || typeof content !== "string") {
		return undefined;
	}

	const parsed = parseChoiceQuestion(content);
	if (parsed) {
		const answerCount = parsed.correctAnswers?.length ?? 0;
		if (parsed.isMultipleChoice || answerCount > 1) {
			return "multiple_choice";
		}
		return "single_choice";
	}

	if (isInputClozeQuestionContent(content)) {
		return "cloze";
	}

	return undefined;
}

/**
 * 解析卡片题型：优先显式元数据，再回退到正文结构。
 * 考试题组卡片通常 type=basic 且不写 metadata.questionType，必须靠内容识别。
 */
export function detectQuestionTypeFromCard(
	card?: Pick<Card, "content" | "metadata"> | null
): DetectedQuestionType | undefined {
	if (!card) return undefined;

	const rawType = card.metadata?.questionType || card.metadata?.questionMetadata?.type;
	const fromMeta = normalizeQuestionType(typeof rawType === "string" ? rawType : undefined);
	if (
		fromMeta === "single_choice" ||
		fromMeta === "multiple_choice" ||
		fromMeta === "cloze" ||
		fromMeta === "short_answer" ||
		fromMeta === "choice" ||
		fromMeta === "judge"
	) {
		return fromMeta;
	}

	return detectQuestionTypeFromContent(card.content);
}

export function getQuestionTypeFromCard(card?: Card | null): string | undefined {
	return detectQuestionTypeFromCard(card);
}

export function getQuestionTypeLabel(
	type?: string | null,
	format: QuestionTypeLabelFormat = "short",
	fallback = "未知"
): string {
	const normalized = normalizeQuestionType(type);
	if (!normalized) return fallback;
	return QUESTION_TYPE_LABELS[normalized]?.[format] || normalized || fallback;
}

export function getQuestionTypeLabelFromCard(
	card?: Card | null,
	format: QuestionTypeLabelFormat = "short",
	fallback = "未知"
): string {
	return getQuestionTypeLabel(getQuestionTypeFromCard(card), format, fallback);
}
