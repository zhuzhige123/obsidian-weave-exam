import { describe, expect, it } from "vitest";
import {
	buildChoiceOrderSeedSource,
	isStudyFreeTextQuestion,
	isStudyInputClozeQuestion,
	parseChoiceQuestionFromContent,
	resolveStudyQuestionTypeLabelKey,
} from "../study-question-view-model";

describe("study-question-view-model", () => {
	it("parses choice questions and resolves label keys", () => {
		const content = [
			"题干？",
			"",
			"A. 甲",
			"B. 乙",
			"",
			"答案：A",
		].join("\n");

		const choice = parseChoiceQuestionFromContent(content);
		expect(choice).not.toBeNull();
		expect(resolveStudyQuestionTypeLabelKey({
			choice,
			isInputCloze: false,
			isFreeText: false,
		})).toBe("singleChoice");
	});

	it("classifies free-text and input-cloze questions", () => {
		const freeText = "简述网络分层。\n\n答案：OSI 七层";
		expect(isStudyFreeTextQuestion(freeText, null, false)).toBe(true);
		expect(
			resolveStudyQuestionTypeLabelKey({
				choice: null,
				isInputCloze: false,
				isFreeText: true,
			})
		).toBe("shortAnswer");

		const cloze = [
			"---",
			"we_cloze_mode: input",
			"---",
			"TCP 的全称是 {{c1::Transmission Control Protocol}}",
		].join("\n");
		expect(isStudyInputClozeQuestion(cloze, null)).toBe(true);
	});

	it("builds stable choice-order seed sources", () => {
		expect(
			buildChoiceOrderSeedSource(
				{ uuid: "u1", content: "body" },
				"题干"
			)
		).toBe("u1::题干");
	});
});
