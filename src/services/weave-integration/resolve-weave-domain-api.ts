/**
 * Resolve Weave Review Official Domain API for Exam.
 * Pattern mirrors weave-epub-reader's resolveEpubWeaveOfficialAPI.
 */
import type { App } from "obsidian";
import { getLegacyWeavePlugin } from "../../utils/plugin-access";
import { WEAVE_MAIN_PLUGIN_ID } from "../../utils/weave-reader-access";
import { isCallable, readUnknownProperty } from "../../utils/dynamic-access";
import { logger } from "../../utils/logger";

export type WeaveDomainCardApi = {
	getInfo?: () => { apiVersion?: string; pluginVersion?: string; capabilities?: Record<string, boolean> };
	listDecks?: () => Promise<unknown>;
	listCards?: (params: { deckId?: string; deckName?: string; limit?: number }) => Promise<{
		success?: boolean;
		cards?: Array<{ uuid?: string; content?: string; deckId?: string }>;
		error?: string;
	}>;
	getCard?: (params: { cardId: string }) => Promise<{
		success?: boolean;
		card?: { content?: string; uuid?: string };
		error?: string;
	}>;
	getCardContentByUuid?: (
		uuid: string
	) => Promise<string | null | { success?: boolean; content?: string; error?: string }>;
};

type OfficialApiHost = {
	getOfficialAPI?: () => WeaveDomainCardApi | null | undefined;
	weaveDomainService?: WeaveDomainCardApi | null;
};

function isWeaveDomainCardApi(value: unknown): value is WeaveDomainCardApi {
	return typeof value === "object" && value !== null;
}

function isOfficialApiHost(value: unknown): value is OfficialApiHost {
	return typeof value === "object" && value !== null;
}

function pickOfficialApiFromHost(host: OfficialApiHost | null): WeaveDomainCardApi | null {
	if (!host) {
		return null;
	}
	if (isCallable(host.getOfficialAPI)) {
		try {
			const api = host.getOfficialAPI();
			if (isWeaveDomainCardApi(api)) {
				return api;
			}
		} catch (error) {
			logger.warn("[Exam] getOfficialAPI failed:", error);
		}
	}
	const legacy = readUnknownProperty(host, "weaveDomainService");
	if (isWeaveDomainCardApi(legacy)) {
		return legacy;
	}
	return null;
}

export function resolveWeaveDomainAPI(app: App): WeaveDomainCardApi | null {
	const plugin = getLegacyWeavePlugin(app);
	const host = isOfficialApiHost(plugin) ? plugin : null;
	const api = pickOfficialApiFromHost(host);
	if (!api) {
		logger.debug(`[Exam] Weave Review (${WEAVE_MAIN_PLUGIN_ID}) Official API unavailable`);
	}
	return api;
}

/**
 * Resolve card Markdown body via Weave Review Official API.
 */
export async function resolveCardContentFromWeaveApi(
	api: WeaveDomainCardApi,
	cardUuid: string
): Promise<string | null> {
	try {
		if (typeof api.getCardContentByUuid === "function") {
			const result = await api.getCardContentByUuid(cardUuid);
			if (typeof result === "string" && result.trim()) {
				return result;
			}
			if (result && typeof result === "object") {
				const content = (result as { content?: string }).content;
				if (typeof content === "string" && content.trim()) {
					return content;
				}
			}
		}
		if (typeof api.getCard === "function") {
			const result = await api.getCard({ cardId: cardUuid });
			const content = result?.card?.content;
			if (typeof content === "string" && content.trim()) {
				return content;
			}
		}
	} catch (error) {
		logger.warn("[Exam] resolveCardContentFromWeaveApi failed:", error);
	}
	return null;
}
