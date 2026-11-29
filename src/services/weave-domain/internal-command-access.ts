import type { ApiResponse, Card, Deck } from "../../data/types";
import type { WeavePlugin } from "../../main";

export type MemoryCardSaveMode = "auto" | "create" | "update";
export type MemoryDeckSaveMode = "auto" | "create" | "update";

/**
 * Exam plugin does not own a memory-card DB.
 * Keep call-site-compatible helpers that report unsupported operations.
 */
function unsupportedCard(message: string): ApiResponse<Card> {
	return {
		success: false,
		error: message,
		timestamp: new Date().toISOString(),
	};
}

function unsupportedDeck(message: string): ApiResponse<Deck> {
	return {
		success: false,
		error: message,
		timestamp: new Date().toISOString(),
	};
}

export async function saveMemoryCard(
	_plugin: WeavePlugin,
	_card: Card,
	_mode: MemoryCardSaveMode = "auto"
): Promise<ApiResponse<Card>> {
	return unsupportedCard("考试插件不保存记忆卡片；请直接编辑源 Markdown 试卷。");
}

export async function saveMemoryDeck(
	_plugin: WeavePlugin,
	_deck: Deck,
	_mode: MemoryDeckSaveMode = "auto"
): Promise<ApiResponse<Deck>> {
	return unsupportedDeck("考试插件不保存记忆牌组。");
}

export async function deleteMemoryCard(
	_plugin: WeavePlugin,
	_cardId: string
): Promise<ApiResponse<void>> {
	return {
		success: false,
		error: "考试插件不删除记忆卡片；请直接编辑源 Markdown 试卷。",
		timestamp: new Date().toISOString(),
	};
}

export async function deleteMemoryCards(
	_plugin: WeavePlugin,
	_cardIds: string[]
): Promise<ApiResponse<void>> {
	return {
		success: false,
		error: "考试插件不批量删除记忆卡片。",
		timestamp: new Date().toISOString(),
	};
}

export async function deleteMemoryDeck(
	_plugin: WeavePlugin,
	_deckId: string
): Promise<ApiResponse<void>> {
	return {
		success: false,
		error: "考试插件不删除记忆牌组。",
		timestamp: new Date().toISOString(),
	};
}
