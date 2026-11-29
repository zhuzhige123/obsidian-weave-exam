import { Notice, type App } from "obsidian";
import { getWeaveMainPlugin } from "../../utils/weave-reader-access";
import { isCallable, readUnknownProperty } from "../../utils/dynamic-access";
import { logger } from "../../utils/logger";
import { ensureExamPremiumFeature, PREMIUM_FEATURES } from "../premium/exam-premium";
import type { ExamSourceEntry } from "./exam-source-index";

/**
 * Open Weave Review card management on the md-file exam data source.
 */
export async function openMdExamCardManagement(
	app: App,
	options?: {
		sources?: ExamSourceEntry[];
	}
): Promise<boolean> {
	if (!ensureExamPremiumFeature(app, PREMIUM_FEATURES.DOCUMENT_QUIZ)) {
		return false;
	}

	const weave = getWeaveMainPlugin(app);
	if (!weave) {
		new Notice("请先启用 Weave Review，以在卡片管理中查看 md 试题源。");
		return false;
	}

	try {
		const activateView = readUnknownProperty(weave, "activateView");
		if (isCallable(activateView)) {
			await Reflect.apply(activateView, weave, ["weave-view"]);
		}

		window.dispatchEvent(
			new CustomEvent("Weave:navigate", {
				detail: "weave-card-management",
			})
		);

		window.setTimeout(() => {
			window.dispatchEvent(
				new CustomEvent("Weave:card-data-source-change", {
					detail: "examMd",
				})
			);
			if (options?.sources && options.sources.length > 0) {
				window.dispatchEvent(
					new CustomEvent("Weave:exam-md-sources-updated", {
						detail: { sources: options.sources },
					})
				);
			}
		}, 160);

		return true;
	} catch (error) {
		logger.warn("[Exam] open md exam card management failed:", error);
		new Notice("无法打开 Weave Review 卡片管理。");
		return false;
	}
}
