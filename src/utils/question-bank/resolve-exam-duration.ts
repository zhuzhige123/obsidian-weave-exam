/**
 * 解析考试倒计时时长（毫秒）。
 * 返回 0 表示不限时（不显示倒计时、不强制交卷）。
 */
export function resolveExamDurationMs(options: {
	sessionTimeLimit?: number | null;
	configTimeLimit?: number | null;
	examTimeLimitMinutes?: number | null;
}): number {
	const minutes = options.examTimeLimitMinutes;
	const fromMinutes =
		typeof minutes === "number" && minutes > 0 ? minutes * 60 * 1000 : undefined;

	const candidates = [options.sessionTimeLimit, options.configTimeLimit, fromMinutes];
	for (const value of candidates) {
		if (typeof value === "number" && value > 0) {
			return value;
		}
	}

	return 0;
}
