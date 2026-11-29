import type { StudyInterfaceViewPreferences } from "../../components/settings/types/settings-types";
import type { Card } from "../../data/types";
import type { ChoiceOptionOrder } from "./choiceOptionOrder";
import { applyCardOrder } from "./cardOrder";

export function normalizeStudyInterfaceViewPreferences(
	preferences: Partial<StudyInterfaceViewPreferences> | null | undefined
): StudyInterfaceViewPreferences {
	return {
		showSidebar: preferences?.showSidebar ?? true,
		sidebarCompactModeSetting:
			preferences?.sidebarCompactModeSetting === "fixed" ? "fixed" : "auto",
		statsCollapsed: preferences?.statsCollapsed ?? true,
		cardOrder: preferences?.cardOrder === "random" ? "random" : "sequential",
		choiceOptionOrder: preferences?.choiceOptionOrder === "random" ? "random" : "sequential",
		sidebarPosition: preferences?.sidebarPosition === "bottom" ? "bottom" : "right",
		showImportanceIndicator: preferences?.showImportanceIndicator !== false,
	};
}

export interface StudyInterfaceViewPreferenceBindings {
	showSidebar: boolean;
	sidebarCompactModeSetting: "auto" | "fixed";
	statsCollapsed: boolean;
	cardOrder: "sequential" | "random";
	choiceOptionOrder: ChoiceOptionOrder;
	showImportanceIndicator?: boolean;
}

export function collectStudyInterfaceViewPreferencesFromBindings(
	bindings: StudyInterfaceViewPreferenceBindings,
	sidebarPosition: "right" | "bottom" = "right"
): StudyInterfaceViewPreferences {
	return {
		showSidebar: bindings.showSidebar,
		sidebarCompactModeSetting: bindings.sidebarCompactModeSetting,
		statsCollapsed: bindings.statsCollapsed,
		cardOrder: bindings.cardOrder,
		choiceOptionOrder: bindings.choiceOptionOrder,
		sidebarPosition,
		showImportanceIndicator: bindings.showImportanceIndicator !== false,
	};
}

export function applyStudyCardOrderToQueue(
	baseQueue: Card[],
	order: "sequential" | "random"
): Card[] {
	return applyCardOrder(baseQueue, order);
}

export function reorderStudyQueuePreservingCurrentCard(
	baseQueue: Card[],
	order: "sequential" | "random",
	currentCardId?: string
): { queue: Card[]; currentIndex: number } {
	const queue = applyCardOrder(baseQueue, order);
	if (!currentCardId) {
		return { queue, currentIndex: 0 };
	}

	const currentIndex = queue.findIndex((card) => card.uuid === currentCardId);
	return { queue, currentIndex: currentIndex >= 0 ? currentIndex : 0 };
}
