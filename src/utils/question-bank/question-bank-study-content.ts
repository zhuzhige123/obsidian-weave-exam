/**
 * 考试学习界面：题干/选项解析与作答辅助（纯函数，供主界面与子组件复用）
 */

import type { Card } from "../../data/types";
import { extractBodyContent } from "../yaml-utils";

export interface LegacyChoiceOption {
	id: string;
	text: string;
}

/** 降级解析：从正文提取 A./B. 选项行 */
export function parseLegacyChoiceOptions(content: string): LegacyChoiceOption[] {
	const body = extractBodyContent(content ?? "");
	const options: LegacyChoiceOption[] = [];

	for (const line of body.split("\n")) {
		const match = line.match(/^([A-Z])[.、)]\s*(.+)$/);
		if (match) {
			options.push({
				id: match[1],
				text: match[2].trim(),
			});
		}
	}

	return options;
}

/** 提取题干（去掉 YAML 与选项行） */
export function extractQuestionStem(content: string): string {
	const bodyContent = extractBodyContent(content ?? "");
	const stemLines: string[] = [];

	for (const line of bodyContent.split("\n")) {
		if (/^[A-Z][.、)]/.test(line)) {
			break;
		}
		stemLines.push(line);
	}

	return stemLines.join("\n").trim();
}

export function hasLegacyChoiceOptionLines(content: string): boolean {
	return /^[A-Z][.、)]/m.test(extractBodyContent(content ?? ""));
}

export function mapChoiceAnswerWithLabelMap(
	answer: string | string[] | null,
	labelMap: Record<string, string> | null | undefined
): string | string[] | null {
	if (!answer || !labelMap) {
		return answer;
	}

	if (Array.isArray(answer)) {
		return answer.map((item) => labelMap[item] ?? item);
	}

	return labelMap[answer] ?? answer;
}

export function hasSubmissionAnswer(
	answer: string | string[] | null,
	treatAsInputCloze = false
): boolean {
	if (!answer) {
		return false;
	}

	if (Array.isArray(answer)) {
		return treatAsInputCloze
			? answer.some((value) => value.trim().length > 0)
			: answer.length > 0;
	}

	return answer.trim().length > 0;
}

export function collectInputClozeAnswersFromContainer(
	container: HTMLElement | null,
	fallback: string | string[] | null
): string[] {
	if (!container) {
		return Array.isArray(fallback) ? fallback : [];
	}

	return Array.from(
		container.querySelectorAll<HTMLInputElement>('input[data-cloze-input="true"]')
	).map((input) => input.value ?? "");
}

export function isMultipleChoiceQuestion(
	card: Card,
	parsedIsMultiple?: boolean
): boolean {
	if (parsedIsMultiple !== undefined) {
		return parsedIsMultiple;
	}
	return card.metadata?.questionMetadata?.type === "multiple_choice";
}

/** 收藏标签：中英文界面共用同一 vault 标签，避免筛选断裂 */
export const QUESTION_BANK_FAVORITE_TAG = "#收藏";
