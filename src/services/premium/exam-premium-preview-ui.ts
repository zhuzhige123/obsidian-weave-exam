import type { App } from "obsidian";
import { mount, unmount } from "svelte";
import ActivationPrompt from "../../components/premium/ActivationPrompt.svelte";
import { PremiumFeatureGuard } from "./PremiumFeatureGuard";
import { EXAM_PREMIUM_EVENTS } from "./exam-premium";

type MountedPrompt = Parameters<typeof unmount>[0];

let hostEl: HTMLElement | null = null;
let promptComponent: MountedPrompt | null = null;

export function openExamPremiumActivationPrompt(
	app: App,
	featureId: string,
	_openSettings?: () => void
): void {
	const normalizedFeatureId = String(featureId || "").trim();
	if (!normalizedFeatureId) {
		return;
	}

	if (PremiumFeatureGuard.getInstance().canUseFeature(normalizedFeatureId)) {
		return;
	}

	closeExamPremiumActivationPrompt();

	hostEl = activeDocument.body.createDiv("weave-exam-premium-activation-host");
	promptComponent = mount(ActivationPrompt, {
		target: hostEl,
		props: {
			app,
			featureId: normalizedFeatureId,
			visible: true,
			onClose: () => {
				closeExamPremiumActivationPrompt();
			},
		},
	});
}

export function closeExamPremiumActivationPrompt(): boolean {
	let closed = false;

	if (promptComponent) {
		try {
			void unmount(promptComponent);
		} catch {
			/* ignore */
		}
		promptComponent = null;
		closed = true;
	}

	if (hostEl) {
		try {
			hostEl.remove();
		} catch {
			/* ignore */
		}
		hostEl = null;
		closed = true;
	}

	return closed;
}

export function registerExamPremiumFeaturePreviewHost(
	app: App,
	openSettings: () => void
): () => void {
	const handlePreviewRequest = (event: Event) => {
		const featureId = String(
			(event as CustomEvent<{ featureId?: string }>).detail?.featureId || ""
		).trim();
		if (!featureId) {
			return;
		}
		openExamPremiumActivationPrompt(app, featureId, openSettings);
	};

	const handlePremiumUiStateChanged = () => {
		closeExamPremiumActivationPrompt();
	};

	if (typeof window !== "undefined") {
		window.addEventListener(EXAM_PREMIUM_EVENTS.previewRequest, handlePreviewRequest);
		window.addEventListener(EXAM_PREMIUM_EVENTS.uiStateChanged, handlePremiumUiStateChanged);
	}

	return () => {
		closeExamPremiumActivationPrompt();
		if (typeof window !== "undefined") {
			window.removeEventListener(EXAM_PREMIUM_EVENTS.previewRequest, handlePreviewRequest);
			window.removeEventListener(
				EXAM_PREMIUM_EVENTS.uiStateChanged,
				handlePremiumUiStateChanged
			);
		}
	};
}
