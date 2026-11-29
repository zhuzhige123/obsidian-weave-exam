export interface StudyTimerServiceOptions {
	autoPauseSeconds?: number;
	onAutoPaused?: () => void;
}

/**
 * 单卡学习计时器：统一 UI 展示与评分 responseTime 的数据源。
 * 超时自动暂停会真实冻结耗时，而不只是停止 UI 刷新。
 * 支持多原因暂停（视图失活 / 编辑等），需全部解除后才继续计时。
 */
export class StudyTimerService {
	private startTime = Date.now();
	private frozenElapsedMs: number | null = null;
	private pauseReasons = new Set<string>();
	private autoPauseMs = 60_000;
	private autoPauseNotified = false;
	private onAutoPaused?: () => void;

	constructor(options?: StudyTimerServiceOptions) {
		this.setAutoPauseSeconds(options?.autoPauseSeconds ?? 60);
		this.onAutoPaused = options?.onAutoPaused;
	}

	setAutoPauseSeconds(seconds: number): void {
		const normalizedSeconds = Math.max(0, Math.floor(seconds));
		this.autoPauseMs = normalizedSeconds * 1000;

		if (this.frozenElapsedMs !== null && this.autoPauseMs > 0) {
			this.frozenElapsedMs = Math.min(this.frozenElapsedMs, this.autoPauseMs);
		}
	}

	setOnAutoPaused(callback?: () => void): void {
		this.onAutoPaused = callback;
	}

	reset(now = Date.now()): void {
		this.startTime = now;
		this.frozenElapsedMs = null;
		this.pauseReasons.clear();
		this.autoPauseNotified = false;
	}

	setStartTime(time: number): void {
		this.startTime = time;
		this.frozenElapsedMs = null;
		this.pauseReasons.clear();
		this.autoPauseNotified = false;
	}

	getStartTime(): number {
		return this.startTime;
	}

	isPaused(): boolean {
		if (this.pauseReasons.size > 0 || this.frozenElapsedMs !== null) {
			return true;
		}

		const cap = this.getAutoPauseCapMs();
		return cap !== null && this.getRawElapsedMs() >= cap;
	}

	/**
	 * @param reason 暂停原因；`setPaused(false)` 不传 reason 时解除全部暂停
	 */
	setPaused(paused: boolean, reason?: string, now = Date.now()): void {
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

	getElapsedMs(now = Date.now()): number {
		if (this.frozenElapsedMs !== null) {
			return this.frozenElapsedMs;
		}

		const elapsed = this.getRawElapsedMs(now);
		const cap = this.getAutoPauseCapMs();
		if (cap !== null && elapsed >= cap) {
			this.frozenElapsedMs = cap;
			this.pauseReasons.add("auto");
			this.notifyAutoPaused();
			return cap;
		}

		return elapsed;
	}

	getResponseTimeMs(now = Date.now()): number {
		return this.getElapsedMs(now);
	}

	private addPauseReason(reason: string, now: number): void {
		this.pauseReasons.add(reason);
		if (this.frozenElapsedMs === null) {
			this.frozenElapsedMs = Math.min(
				this.getRawElapsedMs(now),
				this.getAutoPauseCapMs() ?? Number.POSITIVE_INFINITY
			);
		}
	}

	private removePauseReason(reason: string, now: number): void {
		if (!this.pauseReasons.has(reason)) {
			return;
		}

		this.pauseReasons.delete(reason);
		if (this.pauseReasons.size === 0) {
			this.unfreeze(now);
		}
	}

	private clearAllPauseReasons(now: number): void {
		if (this.pauseReasons.size === 0 && this.frozenElapsedMs === null) {
			return;
		}

		this.pauseReasons.clear();
		this.unfreeze(now);
	}

	private unfreeze(now: number): void {
		if (this.frozenElapsedMs !== null) {
			this.startTime = now - this.frozenElapsedMs;
			this.frozenElapsedMs = null;
		}
		this.autoPauseNotified = false;
	}

	private getRawElapsedMs(now = Date.now()): number {
		return Math.max(0, now - this.startTime);
	}

	private getAutoPauseCapMs(): number | null {
		if (this.autoPauseMs <= 0) {
			return null;
		}

		return this.autoPauseMs;
	}

	private notifyAutoPaused(): void {
		if (this.autoPauseNotified) {
			return;
		}

		this.autoPauseNotified = true;
		this.onAutoPaused?.();
	}
}
