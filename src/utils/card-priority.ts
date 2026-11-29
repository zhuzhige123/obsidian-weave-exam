import type { Card } from "../data/types";
import { setCardProperty } from "./yaml-utils";

const VALID_PRIORITIES = new Set([1, 2, 3, 4]);

export type CardPriorityLevel = 1 | 2 | 3 | 4;

export function normalizeCardPriority(value: unknown): CardPriorityLevel | undefined {
	if (typeof value !== "number" || !Number.isFinite(value)) {
		return undefined;
	}

	const rounded = Math.round(value);
	if (!VALID_PRIORITIES.has(rounded)) {
		return undefined;
	}

	return rounded as CardPriorityLevel;
}

export function isCardPriorityLevel(value: unknown): value is CardPriorityLevel {
	return normalizeCardPriority(value) !== undefined;
}

/** Persist priority onto card content YAML + in-memory field. */
export function applyPriorityUpdateToCard(
	card: Card,
	priority: number,
	modified?: string
): Card {
	const normalizedPriority = normalizeCardPriority(priority);
	const updatedCard: Card = {
		...card,
		content: setCardProperty(card.content || "", "we_priority", normalizedPriority),
	};

	if (normalizedPriority !== undefined) {
		updatedCard.priority = normalizedPriority;
	} else {
		delete updatedCard.priority;
	}

	if (modified) {
		updatedCard.modified = modified;
	}

	return updatedCard;
}
