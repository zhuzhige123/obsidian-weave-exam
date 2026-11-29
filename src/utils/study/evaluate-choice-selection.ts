import type { ChoiceQuestion } from "../../parsing/choice-question-parser";

/**
 * 根据当前展示题面的 isCorrect 标记，判断用户选项是否完全正确。
 * 与选择题预览 UI 使用同一套判定，避免「界面显示选对了但统计记成错」。
 */
export function evaluateChoiceSelection(
	question: Pick<ChoiceQuestion, "options" | "isMultipleChoice">,
	selectedOptions: readonly string[]
): boolean {
	if (!Array.isArray(selectedOptions) || selectedOptions.length === 0) {
		return false;
	}

	const correctLabels = question.options
		.filter((option) => option.isCorrect)
		.map((option) => option.label);

	if (correctLabels.length === 0) {
		return false;
	}

	if (question.isMultipleChoice) {
		if (selectedOptions.length !== correctLabels.length) {
			return false;
		}
		return correctLabels.every((label) => selectedOptions.includes(label));
	}

	if (selectedOptions.length !== 1) {
		return false;
	}

	const selectedOption = question.options.find((option) => option.label === selectedOptions[0]);
	return selectedOption?.isCorrect === true;
}
