/**
 * 考试会话倒计时：墙钟差 + 多原因暂停，支持恢复时还原暂停累计。
 */

import type { ExamTimerPersistedState } from "../../types/question-bank-types";

export type { ExamTimerPersistedState };

export class ExamSessionTimer {
	private durationMs = 0;
	private startTime = 0;
	private totalPausedMs = 0;
	private pauseStartedAt = 0;
	private pauseReasons = new Set<string>();

	/** 配置新考试（不限时传 durationMs <= 0） */
	configure(durationMs: number, startTime = Date.now()): void {
		this.durationMs = Math.max(0, durationMs);
		this.startTime = startTime;
		this.totalPausedMs = 0;
		this.pauseStartedAt = 0;
		this.pauseReasons.clear();
	}

	/** 从已保存会话恢复 */
	restore(options: {
		durationMs: number;
		startTime: number;
		totalPausedMs?: number;
		pausedAt?: string | null;
		now?: number;
	}): void {
		const now = options.now ?? Date.now();
		this.durationMs = Math.max(0, options.durationMs);
		this.startTime = options.startTime;
		this.totalPausedMs = Math.max(0, options.totalPausedMs ?? 0);
		this.pauseReasons.clear();
		this.pauseStartedAt = 0;

		if (options.pausedAt) {
			const pausedAtMs = new Date(options.pausedAt).getTime();
			if (Number.isFinite(pausedAtMs) && pausedAtMs > 0) {
				this.pauseStartedAt = pausedAtMs;
				this.pauseReasons.add("restored");
			}
		}

		// 避免损坏数据：暂停累计不应超过已流逝墙钟
		const wallElapsed = Math.max(0, now - this.startTime);
		this.totalPausedMs = Math.min(this.totalPausedMs, wallElapsed);
		if (this.pauseStartedAt > 0) {
			this.pauseStartedAt = Math.min(this.pauseStartedAt, now);
			this.pauseStartedAt = Math.max(this.pauseStartedAt, this.startTime);
		}
	}

	isEnabled(): boolean {
		return this.durationMs > 0 && this.startTime > 0;
	}

	isPaused(): boolean {
		return this.pauseReasons.size > 0;
	}

	getDurationMs(): number {
		return this.durationMs;
	}

	getStartTime(): number {
		return this.startTime;
	}

	getTotalPausedMs(now = Date.now()): number {
		let paused = this.totalPausedMs;
		if (this.pauseStartedAt > 0) {
			paused += Math.max(0, now - this.pauseStartedAt);
		}
		return paused;
	}

	/**
	 * @param reason 暂停原因；`setPaused(false)` 不传 reason 时解除全部暂停
	 */
	setPaused(paused: boolean, reason?: string, now = Date.now()): void {
		if (!this.isEnabled()) {
			return;
		}

		if (paused) {
			this.addPauseReason(reason ?? "manual", now);
			return;
		}

		if (reason) {
			this.removePauseReason(reason, now);
			return;
		}

		this.clearAllPauseReasons(now);
	}

	/** 手动暂停按钮：未暂停则暂停；已暂停则全部解除 */
	toggleManual(now = Date.now()): boolean {
		if (!this.isEnabled()) {
			return false;
		}

		if (this.isPaused()) {
			this.clearAllPauseReasons(now);
			return false;
		}

		this.addPauseReason("manual", now);
		return true;
	}

	getRemainingMs(now = Date.now()): number {
		if (!this.isEnabled()) {
			return 0;
		}

		const elapsed = this.getActiveElapsedMs(now);
		return Math.max(0, this.durationMs - elapsed);
	}

	isExpired(now = Date.now()): boolean {
		return this.isEnabled() && this.getRemainingMs(now) === 0;
	}

	getPersistedState(now = Date.now()): ExamTimerPersistedState {
		if (!this.isEnabled()) {
			return { totalPausedMs: 0, pausedAt: null };
		}

		if (this.pauseStartedAt > 0) {
			return {
				totalPausedMs: this.totalPausedMs,
				pausedAt: new Date(this.pauseStartedAt).toISOString(),
			};
		}

		return {
			totalPausedMs: this.getTotalPausedMs(now),
			pausedAt: null,
		};
	}

	private getActiveElapsedMs(now: number): number {
		const pauseAnchor = this.pauseStartedAt > 0 ? this.pauseStartedAt : now;
		return Math.max(0, pauseAnchor - this.startTime - this.totalPausedMs);
	}

	private addPauseReason(reason: string, now: number): void {
		const wasPaused = this.pauseReasons.size > 0;
		this.pauseReasons.add(reason);
		if (!wasPaused) {
			this.pauseStartedAt = now;
		}
	}

	private removePauseReason(reason: string, now: number): void {
		if (!this.pauseReasons.has(reason)) {
			return;
		}

		this.pauseReasons.delete(reason);
		if (this.pauseReasons.size === 0) {
			this.finishPauseSegment(now);
		}
	}

	private clearAllPauseReasons(now: number): void {
		if (this.pauseReasons.size === 0 && this.pauseStartedAt === 0) {
			return;
		}

		this.pauseReasons.clear();
		this.finishPauseSegment(now);
	}

	private finishPauseSegment(now: number): void {
		if (this.pauseStartedAt > 0) {
			this.totalPausedMs += Math.max(0, now - this.pauseStartedAt);
			this.pauseStartedAt = 0;
		}
	}
}
