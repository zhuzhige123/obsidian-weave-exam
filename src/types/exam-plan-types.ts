/**
 * 考试安排（Exam Plan）类型
 * 题组侧创建多场排程，重要日程只读汇总。
 */

import type { QuestionBankModeConfig } from "./question-bank-types";

/** 间隔：每天 / 每隔 N 天（隔天 = N=2） */
export type ExamPlanIntervalKind = "every-day" | "every-n-days";

export type ExamPlanSessionStatus = "pending" | "completed" | "skipped";

export interface ExamPlanScheduleConfig {
	/** 共几场 */
	sessionCount: number;
	/** 首场日期 YYYY-MM-DD */
	startDateKey: string;
	intervalKind: ExamPlanIntervalKind;
	/** every-n-days 时使用；every-day 固定为 1 */
	intervalDays: number;
	/** "HH:mm"；null / 空 = 全天 */
	timeOfDay: string | null;
	/** 是否标重要（默认重要日程「仅重要」可见） */
	important: boolean;
}

export interface ExamPlanSession {
	id: string;
	/** 1-based 场次序号 */
	index: number;
	dateKey: string;
	timeOfDay: string | null;
	status: ExamPlanSessionStatus;
	completedAt?: string;
}

export interface ExamPlan {
	id: string;
	bankId: string;
	bankName: string;
	title: string;
	/** 开考时按此配置抽题（到点再抽） */
	modeConfig: QuestionBankModeConfig;
	schedule: ExamPlanScheduleConfig;
	sessions: ExamPlanSession[];
	createdAt: string;
	updatedAt: string;
}

export interface ExamPlanStoreFile {
	version: 1;
	plans: ExamPlan[];
}

export const EXAM_PLAN_STORE_VERSION = 1 as const;

export const DEFAULT_EXAM_PLAN_SESSION_COUNT = 6;
export const DEFAULT_EXAM_PLAN_INTERVAL_DAYS = 2;
export const DEFAULT_EXAM_PLAN_TIME_OF_DAY = "22:00";
