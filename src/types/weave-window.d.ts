export {};

/**
 * Exam-plugin window globals only.
 * Do not reintroduce Weave-main singleton type imports — those modules are not in this package
 * and resolve to `any`, which trips no-redundant-type-constituents on review bots.
 */
declare global {
	interface Window {
		__weaveMobileBoundsInjected?: boolean;
		__weaveMobileBoundsCleanup?: (() => void) | null;
		__weaveMobileModalAdaptationCleanup?: (() => void) | null;
		__weaveTabletDebugCleanup?: (() => void) | null;
		__weaveGlobalErrorReporterCleanup?: (() => void) | null;
		weaveDeviceInfo?: unknown;
		__weave_detectDevice?: () => unknown;
	}

	interface WindowEventMap {
		"Weave:open-activation": CustomEvent;
	}
}
