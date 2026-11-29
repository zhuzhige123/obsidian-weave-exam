/**
 * Yield the main thread so Obsidian and other plugins can process input/layout.
 */
export function yieldToMainThread(delayMs = 0): Promise<void> {
	return new Promise((resolve) => {
		window.setTimeout(resolve, delayMs);
	});
}

/**
 * Run work after startup settles. Uses requestIdleCallback when available.
 */
export function runWhenIdle(task: () => void | Promise<void>, timeoutMs = 5000): void {
	const run = (): void => {
		void Promise.resolve(task()).catch(() => {
			/* caller logs failures */
		});
	};

	const idle = window.requestIdleCallback;
	if (typeof idle === "function") {
		idle(() => run(), { timeout: timeoutMs });
		return;
	}

	window.setTimeout(run, Math.min(timeoutMs, 3000));
}
