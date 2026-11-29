/**
 * 考试倒计时 UI：警告阈值与紧迫度判定（Header / 芯片 / View 顶栏共用）。
 */

/** 剩余不足此时长 → 警告态（黄） */
export const EXAM_COUNTDOWN_WARNING_MS = 5 * 60 * 1000;

/** 剩余不足此时长 → 危急态（红） */
export const EXAM_COUNTDOWN_CRITICAL_MS = 60 * 1000;

/** 倒计时 UI 刷新间隔 */
export const EXAM_COUNTDOWN_TICK_MS = 100;

export type ExamCountdownUrgency = "normal" | "warning" | "critical";

export function resolveExamCountdownUrgency(
	remainingMs: number,
	isPaused: boolean
): ExamCountdownUrgency {
	if (isPaused || remainingMs <= 0) {
		return "normal";
	}
	if (remainingMs < EXAM_COUNTDOWN_CRITICAL_MS) {
		return "critical";
	}
	if (remainingMs < EXAM_COUNTDOWN_WARNING_MS) {
		return "warning";
	}
	return "normal";
}
