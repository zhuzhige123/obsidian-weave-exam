/**
 * 考试会话题目筛选：题目来源、题量、智能抽题、打乱顺序
 * 供题库列表、考试视图与学习界面共用，避免配置在入口层丢失。
 */

import { Platform } from "obsidian";
import type { Card } from "../../data/types";
import type { QuestionBankModeConfig, TestMode } from "../../types/question-bank-types";
import { logger } from "../logger";
import { yieldToMainThread } from "../yield-to-main";
import {
	detectQuestionTypeFromCard,
	type DetectedQuestionType,
} from "../question-type-utils";
import { QUESTION_BANK_FAVORITE_TAG } from "./question-bank-study-content";

/** 智能抽题：每处理多少题让出主线程（移动端必须勤让，否则 setTimeout 超时也派不上） */
const QUESTION_FILTER_YIELD_EVERY = 4;

/** 开考首屏智能抽题时间预算；超时立刻退回「题量+打乱」快路径 */
const INTELLIGENT_FILTER_BUDGET_MS_MOBILE = 280;
const INTELLIGENT_FILTER_BUDGET_MS_DESKTOP = 2500;

export interface ApplyQuestionBankSessionFiltersOptions {
	/** 智能抽题最长占用主线程的毫秒数；超时用快路径。默认按平台估算。 */
	intelligentBudgetMs?: number;
	/** 为 true 时跳过题型/难度分层，只做题量截取与打乱（开考首屏专用） */
	fastOnly?: boolean;
}

export type SessionQuestionType = Extract<
	DetectedQuestionType,
	"single_choice" | "multiple_choice" | "cloze" | "short_answer"
>;

interface DynamicDifficulty {
	totalAttempts: number;
	correctAttempts: number;
	currentAccuracy: number;
	recentAccuracy: number;
	computedDifficulty: number;
	difficultyLevel: "easy" | "medium" | "hard";
	confidence: number;
}

export function shuffleQuestionBankArray<T>(array: T[]): T[] {
	const shuffled = [...array];
	for (let i = shuffled.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
	}
	return shuffled;
}

function isUntestedQuestion(card: Card): boolean {
	const testStats = card.stats?.testStats;
	return !testStats || testStats.totalAttempts === 0;
}

function isErrorBookQuestion(card: Card): boolean {
	return card.stats?.testStats?.isInErrorBook === true;
}

function isMarkedQuestion(card: Card): boolean {
	const tags = card.tags;
	if (!Array.isArray(tags) || tags.length === 0) {
		return false;
	}
	return tags.some((tag) => {
		const normalized = String(tag || "").trim();
		return (
			normalized === QUESTION_BANK_FAVORITE_TAG ||
			normalized === "收藏" ||
			normalized === "#favorite" ||
			normalized.toLowerCase() === "favorite"
		);
	});
}

/**
 * 按考试配置的「题目来源」筛选题池。
 * - all：全部
 * - untested：尚未练习（考试次数为 0）
 * - incorrect：错题本（答错自动进入，连续答对 3 次移出）
 * - marked：已收藏（考试侧栏星标 / #收藏）
 */
export function filterQuestionsByQuestionSource(
	questions: Card[],
	source: QuestionBankModeConfig["questionSource"] | undefined
): Card[] {
	if (!Array.isArray(questions) || questions.length === 0) {
		return [];
	}

	switch (source) {
		case "untested":
			return questions.filter(isUntestedQuestion);
		case "incorrect":
			return questions.filter(isErrorBookQuestion);
		case "marked":
			return questions.filter(isMarkedQuestion);
		case "all":
		case undefined:
		default:
			return [...questions];
	}
}

export function countQuestionsForQuestionSource(
	questions: Card[],
	source: QuestionBankModeConfig["questionSource"] | undefined
): number {
	return filterQuestionsByQuestionSource(questions, source).length;
}

export function resolveSessionQuestionCount(
	config: QuestionBankModeConfig | undefined,
	mode: TestMode,
	totalAvailable: number
): number | undefined {
	if (!config || totalAvailable <= 0) {
		return undefined;
	}

	const customCount = config.customQuestionCount?.[mode];
	if (customCount === null || customCount === undefined) {
		if (config.questionCount && config.questionCount > 0) {
			return Math.min(config.questionCount, totalAvailable);
		}
		return undefined;
	}

	if (customCount <= 0) {
		return undefined;
	}

	return Math.min(customCount, totalAvailable);
}

export function shouldShuffleSessionQuestions(
	config: QuestionBankModeConfig | undefined,
	questionOrder?: "sequential" | "random"
): boolean {
	if (questionOrder === "random") {
		return true;
	}
	return Boolean(config?.options?.shuffleQuestions ?? config?.shuffleQuestions);
}

export function shouldShuffleSessionOptions(
	config: QuestionBankModeConfig | undefined,
	choiceOptionOrder?: "sequential" | "random"
): boolean {
	if (choiceOptionOrder === "random") {
		return true;
	}
	return Boolean(config?.options?.shuffleOptions ?? config?.shuffleOptions);
}

function detectQuestionType(card: Card): SessionQuestionType {
	const detected = detectQuestionTypeFromCard(card);
	if (
		detected === "single_choice" ||
		detected === "multiple_choice" ||
		detected === "cloze" ||
		detected === "short_answer"
	) {
		return detected;
	}
	if (detected === "choice") {
		return "single_choice";
	}
	return "short_answer";
}

function redistributeRatio(
	originalRatio: Record<string, number>,
	availableTypes: string[]
): Record<string, number> {
	const adjustedRatio: Record<string, number> = {};
	let totalRatio = 0;

	for (const type of availableTypes) {
		totalRatio += originalRatio[type] || 0;
	}

	if (totalRatio === 0) {
		const averageRatio = 100 / availableTypes.length;
		for (const type of availableTypes) {
			adjustedRatio[type] = averageRatio;
		}
		return adjustedRatio;
	}

	for (const type of availableTypes) {
		adjustedRatio[type] = ((originalRatio[type] || 0) / totalRatio) * 100;
	}
	return adjustedRatio;
}

function computeDynamicDifficulty(card: Card): DynamicDifficulty {
	const stats = card.stats?.errorTracking;

	if (!stats) {
		return {
			totalAttempts: 0,
			correctAttempts: 0,
			currentAccuracy: 0.5,
			recentAccuracy: 0.5,
			computedDifficulty: 5,
			difficultyLevel: "medium",
			confidence: 0,
		};
	}

	const totalAttempts = stats.correctCount + stats.errorCount;
	const accuracy = stats.accuracy;
	const correctAttempts = stats.correctCount;

	let difficulty = 5;
	if (accuracy >= 0.9) difficulty = 2;
	else if (accuracy >= 0.7) difficulty = 3;
	else if (accuracy >= 0.5) difficulty = 5;
	else if (accuracy >= 0.3) difficulty = 7;
	else difficulty = 9;

	const confidence = Math.min(totalAttempts / 10, 1);
	const adjustedDifficulty = difficulty * confidence + 5 * (1 - confidence);
	const finalDifficulty = Math.max(1, Math.min(10, Math.round(adjustedDifficulty)));

	return {
		totalAttempts,
		correctAttempts,
		currentAccuracy: accuracy,
		recentAccuracy: accuracy,
		computedDifficulty: finalDifficulty,
		difficultyLevel: finalDifficulty <= 3 ? "easy" : finalDifficulty <= 7 ? "medium" : "hard",
		confidence,
	};
}

function getQuestionDifficulty(card: Card): "easy" | "medium" | "hard" {
	const dynamicDiff = computeDynamicDifficulty(card);
	if (dynamicDiff.confidence > 0.3) {
		return dynamicDiff.difficultyLevel;
	}
	return resolveStoredDifficulty(card);
}

/** 轻量难度：优先卡片字段，其次用考试正确率粗分；不做正文解析。 */
function resolveStoredDifficulty(card: Card): "easy" | "medium" | "hard" {
	const stored = card.difficulty;
	if (stored === "easy" || stored === "medium" || stored === "hard") {
		return stored;
	}
	const testStats = card.stats?.testStats;
	if (testStats && testStats.totalAttempts > 0 && typeof testStats.accuracy === "number") {
		if (testStats.accuracy >= 0.8) return "easy";
		if (testStats.accuracy >= 0.5) return "medium";
		return "hard";
	}
	return "medium";
}

type QuestionWithMetadata = Card & {
	questionType: SessionQuestionType;
	evaluatedDifficulty: string;
	dynamicData: DynamicDifficulty;
};

function createDoubleGroups(questions: QuestionWithMetadata[]) {
	const groups: Record<string, Record<string, QuestionWithMetadata[]>> = {};

	for (const question of questions) {
		const type = question.questionType;
		const difficulty = question.evaluatedDifficulty;

		if (!groups[type]) {
			groups[type] = {};
		}
		if (!groups[type][difficulty]) {
			groups[type][difficulty] = [];
		}
		groups[type][difficulty].push(question);
	}

	return groups;
}

function summarizeGroups(groups: Record<string, Record<string, Card[]>>) {
	const summary: Record<string, Record<string, number>> = {};
	for (const type of Object.keys(groups)) {
		summary[type] = {};
		for (const difficulty of Object.keys(groups[type])) {
			summary[type][difficulty] = groups[type][difficulty].length;
		}
	}
	return summary;
}

function performLayeredSampling(
	groups: Record<string, Record<string, Card[]>>,
	config: {
		questionTypeRatio: Record<string, number>;
		difficultyDistribution: Record<string, number>;
	},
	targetCount: number
): Card[] {
	const sampledQuestions: Card[] = [];
	const { questionTypeRatio, difficultyDistribution } = config;

	const availableTypes = Object.keys(groups).filter((type) =>
		Object.values(groups[type]).some((arr) => arr.length > 0)
	);
	const availableDifficulties = ["easy", "medium", "hard"].filter((difficulty) =>
		availableTypes.some((type) => groups[type]?.[difficulty]?.length > 0)
	);

	const adjustedTypeRatio = redistributeRatio(questionTypeRatio, availableTypes);
	const adjustedDifficultyRatio = redistributeRatio(difficultyDistribution, availableDifficulties);

	for (const type of availableTypes) {
		const typeCount = Math.floor((targetCount * (adjustedTypeRatio[type] || 0)) / 100);
		if (typeCount <= 0) continue;

		for (const difficulty of availableDifficulties) {
			const difficultyCount = Math.floor((typeCount * (adjustedDifficultyRatio[difficulty] || 0)) / 100);
			const availableQuestions = groups[type]?.[difficulty] || [];
			if (difficultyCount <= 0 || availableQuestions.length === 0) continue;

			const actualCount = Math.min(difficultyCount, availableQuestions.length);
			const sampled = shuffleQuestionBankArray(availableQuestions).slice(0, actualCount);
			sampledQuestions.push(...sampled);
		}
	}

	const remaining = targetCount - sampledQuestions.length;
	if (remaining > 0) {
		const allAvailable = Object.values(groups)
			.flatMap((typeGroup) => Object.values(typeGroup))
			.flat();
		const unused = allAvailable.filter((q) => !sampledQuestions.some((s) => s.uuid === q.uuid));
		sampledQuestions.push(...shuffleQuestionBankArray(unused).slice(0, remaining));
	}

	return sampledQuestions;
}

/**
 * 同步轻量分层抽题：带时间预算；超时返回 null，由调用方退回「题量+打乱」。
 */
function trySelectByTypeAndDifficultySync(
	questions: Card[],
	config: QuestionBankModeConfig,
	targetCount: number,
	budgetMs: number
): Card[] | null {
	if (targetCount <= 0 || questions.length === 0) {
		return [];
	}
	if (targetCount >= questions.length) {
		return shuffleQuestionBankArray(questions);
	}

	const startedAt = Date.now();
	const questionsWithMetadata: QuestionWithMetadata[] = [];
	for (let index = 0; index < questions.length; index++) {
		if (Date.now() - startedAt > budgetMs) {
			logger.warn("[question-bank-session-filters] 同步分层抽题超时，退回题量快路径", {
				processed: index,
				total: questions.length,
				budgetMs,
			});
			return null;
		}
		const question = questions[index];
		questionsWithMetadata.push({
			...question,
			questionType: detectQuestionType(question),
			evaluatedDifficulty: resolveStoredDifficulty(question),
			dynamicData: computeDynamicDifficulty(question),
		});
	}

	const groups = createDoubleGroups(questionsWithMetadata);
	return performLayeredSampling(
		groups,
		{
			questionTypeRatio:
				config.questionTypeRatio ||
				({ single_choice: 40, multiple_choice: 30, cloze: 20, short_answer: 10 }),
			difficultyDistribution:
				config.difficultyDistribution || ({ easy: 20, medium: 50, hard: 30 }),
		},
		targetCount
	);
}

export interface SelectSessionQuestionsFastOptions {
	/** 跳过题型/难度分层，只做来源 + 题量 + 打乱（fastOnly / 压测用） */
	skipRatioSampling?: boolean;
	/** 覆盖同步分层抽题时间预算 */
	ratioBudgetMs?: number;
}

/**
 * 开考首屏快路径：来源筛选 +（可选）题型/难度轻量分层 + 题量截取 + 打乱。
 * 分层抽题带同步时间预算，超时退回纯题量截取，避免移动端卡在「正在准备测试」。
 */
export function selectSessionQuestionsFast(
	allQuestions: Card[],
	config: QuestionBankModeConfig | undefined,
	mode: TestMode,
	options?: SelectSessionQuestionsFastOptions
): Card[] {
	if (allQuestions.length === 0) {
		return [];
	}

	const sourcePool = filterQuestionsByQuestionSource(allQuestions, config?.questionSource);
	if (sourcePool.length === 0) {
		return [];
	}

	const targetCount =
		resolveSessionQuestionCount(config, mode, sourcePool.length) ?? sourcePool.length;
	const shouldShuffle = shouldShuffleSessionQuestions(config);
	const wantsRatioSampling = Boolean(
		!options?.skipRatioSampling &&
			config &&
			targetCount < sourcePool.length &&
			(config.questionTypeRatio || config.difficultyDistribution)
	);

	if (wantsRatioSampling && config) {
		const sampled = trySelectByTypeAndDifficultySync(
			sourcePool,
			config,
			targetCount,
			resolveIntelligentBudgetMs(options?.ratioBudgetMs)
		);
		if (sampled && sampled.length > 0) {
			return shouldShuffle ? shuffleQuestionBankArray(sampled) : sampled;
		}
	}

	const pool = shouldShuffle ? shuffleQuestionBankArray(sourcePool) : [...sourcePool];
	if (targetCount > 0 && targetCount < pool.length) {
		return pool.slice(0, targetCount);
	}
	return pool;
}

function resolveIntelligentBudgetMs(explicit?: number): number {
	if (typeof explicit === "number" && explicit >= 0) {
		return explicit;
	}
	return Platform.isMobile
		? INTELLIGENT_FILTER_BUDGET_MS_MOBILE
		: INTELLIGENT_FILTER_BUDGET_MS_DESKTOP;
}

async function applyIntelligentFiltering(
	questions: Card[],
	config: {
		questionTypeRatio: Record<string, number>;
		difficultyDistribution: Record<string, number>;
	},
	targetCount: number,
	budgetMs: number
): Promise<Card[] | null> {
	if (targetCount <= 0 || questions.length === 0) {
		return [];
	}

	if (targetCount >= questions.length) {
		return config.questionTypeRatio ? shuffleQuestionBankArray(questions) : questions;
	}

	const startedAt = Date.now();
	const questionsWithMetadata: QuestionWithMetadata[] = [];
	for (let index = 0; index < questions.length; index++) {
		if (Date.now() - startedAt > budgetMs) {
			logger.warn(
				`[question-bank-session-filters] 智能抽题超过 ${budgetMs}ms，退回快路径`,
				{ processed: index, total: questions.length }
			);
			return null;
		}

		const question = questions[index];
		questionsWithMetadata.push({
			...question,
			questionType: detectQuestionType(question),
			evaluatedDifficulty: getQuestionDifficulty(question),
			dynamicData: computeDynamicDifficulty(question),
		});
		if ((index + 1) % QUESTION_FILTER_YIELD_EVERY === 0) {
			await yieldToMainThread(0);
			if (Date.now() - startedAt > budgetMs) {
				logger.warn(
					`[question-bank-session-filters] 智能抽题在让出后超时，退回快路径`,
					{ processed: index + 1, total: questions.length }
				);
				return null;
			}
		}
	}

	const groups = createDoubleGroups(questionsWithMetadata);
	logger.debug("[question-bank-session-filters] 双维度分组:", summarizeGroups(groups));

	const sampledQuestions = performLayeredSampling(groups, config, targetCount);
	return shuffleQuestionBankArray(sampledQuestions);
}

/**
 * 按考试配置筛选题库题目（题量、智能抽题、打乱）。
 * 智能抽题带时间预算：超时或 fastOnly 时使用快路径，保证开考首屏不被主线程解析拖死。
 */
export async function applyQuestionBankSessionFilters(
	allQuestions: Card[],
	config: QuestionBankModeConfig | undefined,
	mode: TestMode,
	options?: ApplyQuestionBankSessionFiltersOptions
): Promise<Card[]> {
	if (allQuestions.length === 0) {
		return [];
	}

	if (!config || options?.fastOnly) {
		return selectSessionQuestionsFast(allQuestions, config, mode, {
			skipRatioSampling: Boolean(options?.fastOnly),
		});
	}

	const sourcePool = filterQuestionsByQuestionSource(allQuestions, config.questionSource);
	if (sourcePool.length === 0) {
		return [];
	}

	const targetCount =
		resolveSessionQuestionCount(config, mode, sourcePool.length) ?? sourcePool.length;
	const wantsIntelligent = Boolean(config.questionTypeRatio || config.difficultyDistribution);

	if (wantsIntelligent) {
		const budgetMs = resolveIntelligentBudgetMs(options?.intelligentBudgetMs);
		const intelligent = await applyIntelligentFiltering(
			sourcePool,
			{
				questionTypeRatio:
					config.questionTypeRatio ||
					({ single_choice: 40, multiple_choice: 30, cloze: 20, short_answer: 10 }),
				difficultyDistribution:
					config.difficultyDistribution || ({ easy: 20, medium: 50, hard: 30 }),
			},
			targetCount,
			budgetMs
		);
		if (intelligent) {
			logger.debug("[question-bank-session-filters] 智能筛选完成", {
				original: allQuestions.length,
				sourcePool: sourcePool.length,
				final: intelligent.length,
				targetCount,
				questionSource: config.questionSource ?? "all",
			});
			return intelligent;
		}
	}

	const fast = selectSessionQuestionsFast(allQuestions, config, mode);
	logger.debug("[question-bank-session-filters] 快路径筛选完成", {
		original: allQuestions.length,
		sourcePool: sourcePool.length,
		final: fast.length,
		targetCount,
		questionSource: config.questionSource ?? "all",
	});
	return fast;
}
