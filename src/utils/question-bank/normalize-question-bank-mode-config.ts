import type { Deck } from "../../data/types";
import type { QuestionBankModeConfig } from "../../types/question-bank-types";
import { isRecord } from "../typed-json";

/**
 * 统一考试配置中的时长字段：
 * - UI / 存储以 `examTimeLimit.exam`（分钟）为准
 * - `timeLimit`（毫秒）始终由分钟同步生成，供会话倒计时使用
 * - 不限时时两者均清空
 */
export function normalizeQuestionBankModeConfig(
	config: QuestionBankModeConfig | Partial<QuestionBankModeConfig> | null | undefined
): QuestionBankModeConfig {
	const source = config ?? {};
	const next: QuestionBankModeConfig = {
		...source,
		examTimeLimit: { ...(source.examTimeLimit ?? {}) },
		options: source.options ? { ...source.options } : source.options,
		customQuestionCount: source.customQuestionCount
			? { ...source.customQuestionCount }
			: source.customQuestionCount,
	};

	let minutes: number | undefined;
	const fromExam = next.examTimeLimit?.exam;
	if (typeof fromExam === "number" && fromExam > 0) {
		minutes = fromExam;
	} else if (typeof next.timeLimit === "number" && next.timeLimit > 0) {
		minutes = Math.max(1, Math.round(next.timeLimit / 60_000));
	}

	if (minutes && minutes > 0) {
		next.examTimeLimit = { ...next.examTimeLimit, exam: minutes };
		next.timeLimit = minutes * 60_000;
	} else {
		if (next.examTimeLimit) {
			next.examTimeLimit = { ...next.examTimeLimit, exam: undefined };
		}
		delete next.timeLimit;
	}

	return next;
}

/** 从已归一配置读取分钟数；不限时返回 undefined */
export function getExamTimeLimitMinutes(
	config: QuestionBankModeConfig | null | undefined
): number | undefined {
	const normalized = normalizeQuestionBankModeConfig(config);
	const minutes = normalized.examTimeLimit?.exam;
	return typeof minutes === "number" && minutes > 0 ? minutes : undefined;
}

function asPartialModeConfig(value: object): Partial<QuestionBankModeConfig> {
	return value;
}

/** 读取题组已保存的考试模式配置（若有） */
export function readBankModeConfig(bank: Deck | null | undefined): QuestionBankModeConfig | null {
	if (!bank?.metadata || !isRecord(bank.metadata)) {
		return null;
	}
	const metadataConfig = bank.metadata.config;
	if (!isRecord(metadataConfig) || !isRecord(metadataConfig.modeConfig)) {
		return null;
	}
	return normalizeQuestionBankModeConfig(asPartialModeConfig(metadataConfig.modeConfig));
}

export function createDefaultQuestionBankModeConfig(): QuestionBankModeConfig {
	return normalizeQuestionBankModeConfig({
		questionTypeRatio: {
			single_choice: 40,
			multiple_choice: 30,
			cloze: 20,
			short_answer: 10,
		},
		difficultyDistribution: { easy: 20, medium: 50, hard: 30 },
		questionSource: "all",
		customQuestionCount: { exam: null },
		examTimeLimit: { exam: 60 },
		options: {
			shuffleQuestions: true,
			shuffleOptions: true,
			pureExamMode: false,
		},
	});
}
