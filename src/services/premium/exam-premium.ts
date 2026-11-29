import type { App } from "obsidian";
import { PremiumFeatureGuard, PREMIUM_FEATURES } from "./PremiumFeatureGuard";

export { PREMIUM_FEATURES };

const EXAM_PREMIUM_FEATURE_PREVIEW_REQUEST = "weave-exam:premium-feature-preview-request";
const EXAM_PREMIUM_UI_STATE_CHANGED = "weave-exam:premium-ui-state-changed";

export function requestExamPremiumFeaturePreview(app: App, featureId: string): void {
	const normalizedFeatureId = String(featureId || "").trim();
	if (!normalizedFeatureId || typeof window === "undefined") {
		return;
	}

	window.dispatchEvent(
		new CustomEvent(EXAM_PREMIUM_FEATURE_PREVIEW_REQUEST, {
			detail: { featureId: normalizedFeatureId, app },
		})
	);
}

/**
 * 未解锁时弹出与主插件同款授权闸门；已解锁返回 true。
 */
export function ensureExamPremiumFeature(app: App, featureId: string): boolean {
	const normalizedFeatureId = String(featureId || "").trim() || PREMIUM_FEATURES.DOCUMENT_QUIZ;
	if (PremiumFeatureGuard.getInstance().canUseFeature(normalizedFeatureId)) {
		return true;
	}
	requestExamPremiumFeaturePreview(app, normalizedFeatureId);
	return false;
}

export function emitExamPremiumUiStateChanged(): void {
	if (typeof window === "undefined") {
		return;
	}
	window.dispatchEvent(new CustomEvent(EXAM_PREMIUM_UI_STATE_CHANGED));
}

export const EXAM_PREMIUM_EVENTS = {
	previewRequest: EXAM_PREMIUM_FEATURE_PREVIEW_REQUEST,
	uiStateChanged: EXAM_PREMIUM_UI_STATE_CHANGED,
} as const;
