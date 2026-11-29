import { CardState, CardType, type Card, type Deck } from "../../data/types";
import { generateUUID } from "../../utils/helpers";
import { parseYAMLFromContent, setCardProperties } from "../../utils/yaml-utils";
import type { CardDraft } from "./types";

function resolveCardType(raw?: CardType | string): CardType {
	const value = String(raw || CardType.Basic).trim();
	const allowed = new Set<string>(Object.values(CardType));
	if (allowed.has(value)) {
		return value as CardType;
	}
	return CardType.Basic;
}

function pickPrimarySource(draft: CardDraft): string | undefined {
	const fromField = String(draft.sourceFile || "").trim();
	if (fromField) {
		return fromField;
	}
	const fromPaths = (draft.sourcePaths || [])
		.map((item) => String(item || "").trim())
		.filter(Boolean);
	return fromPaths[0];
}

/**
 * 将 importCards 的 sourceFile 规范为 YAML we_source。
 * - 已是 `[[...]]` 或 markdown 链接 → 原样写入（避免 EPUB sourceLink 被再包一层变成 [[[[...]]]]）
 * - 普通路径（可带 #定位|别名）→ 包成 `[[...]]`；仅路径段去掉尾部 `.md`
 */
export function toWeSourceValue(sourceFile: string): string {
	const raw = String(sourceFile || "").trim();
	if (!raw) {
		return raw;
	}

	if (raw.startsWith("[[") && raw.endsWith("]]")) {
		return raw;
	}
	if (/^\[[^\]]*\]\([^)]+\)$/.test(raw)) {
		return raw;
	}

	const hashIndex = raw.indexOf("#");
	const pathPart = hashIndex >= 0 ? raw.slice(0, hashIndex) : raw;
	const rest = hashIndex >= 0 ? raw.slice(hashIndex) : "";
	const normalizedPath = pathPart.replace(/\.md$/i, "");
	return `[[${normalizedPath}${rest}]]`;
}

function ensureDeckYaml(
	contentRaw: string,
	deckName: string,
	extras?: {
		type?: CardType;
		created?: string;
		/** 已规范好的 we_source 值（可含 [[...]]） */
		weSource?: string;
	}
): string {
	const existingMeta = parseYAMLFromContent(contentRaw) || {};
	const existingDecks = Array.isArray(existingMeta.we_decks)
		? existingMeta.we_decks.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
		: [];
	const existingType =
		typeof existingMeta.we_type === "string" ? existingMeta.we_type : undefined;
	const existingCreated =
		typeof existingMeta.created === "string" ? existingMeta.created : undefined;
	const existingSource = existingMeta.we_source;

	return setCardProperties(contentRaw, {
		we_decks: existingDecks.length > 0 ? existingDecks : [deckName],
		we_type: (existingType || extras?.type || CardType.Basic) as
			| "basic"
			| "cloze"
			| "choice"
			| "code"
			| "progressive-parent"
			| "progressive-child",
		created: existingCreated || extras?.created,
		...(extras?.weSource && !existingSource ? { we_source: extras.weSource } : {}),
	});
}

/**
 * 替换正文时保留原卡 YAML 中的牌组 / 类型 / 来源等元数据（复习进度在 Card 实体上，不在此处理）。
 */
export function preserveCardYamlOnContentReplace(
	existingContent: string,
	nextContentRaw: string,
	fallbackDeckName?: string
): string {
	const nextContent = String(nextContentRaw || "").trim();
	if (!nextContent) {
		throw new Error("卡片 content 不能为空");
	}

	const existingMeta = parseYAMLFromContent(existingContent || "") || {};
	const existingDecks = Array.isArray(existingMeta.we_decks)
		? existingMeta.we_decks.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
		: [];
	const deckName =
		existingDecks[0] ||
		String(fallbackDeckName || "").trim() ||
		"未分组";
	const existingType =
		typeof existingMeta.we_type === "string" ? existingMeta.we_type : undefined;
	const existingCreated =
		typeof existingMeta.created === "string" ? existingMeta.created : undefined;
	const existingSource =
		typeof existingMeta.we_source === "string"
			? existingMeta.we_source
			: Array.isArray(existingMeta.we_source)
				? existingMeta.we_source.filter(
						(item): item is string => typeof item === "string" && item.trim().length > 0
					)
				: undefined;

	return setCardProperties(nextContent, {
		we_decks: existingDecks.length > 0 ? existingDecks : [deckName],
		...(existingType
			? {
					we_type: existingType as
						| "basic"
						| "cloze"
						| "choice"
						| "code"
						| "progressive-parent"
						| "progressive-child",
				}
			: {}),
		...(existingCreated ? { created: existingCreated } : {}),
		...(existingSource !== undefined ? { we_source: existingSource } : {}),
	});
}

/**
 * 将第三方草稿规范化为可交给 saveCard 的 Card。
 * we_decks 写入牌组名称（与现有 .wdeck 惯例一致）。
 */
export function normalizeCardDraft(
	draft: CardDraft,
	resolvedDeck: Pick<Deck, "id" | "name">
): Card {
	const contentRaw = String(draft.content || "").trim();
	if (!contentRaw) {
		throw new Error("卡片 content 不能为空");
	}

	const now = new Date().toISOString();
	const uuid = String(draft.uuid || "").trim() || generateUUID();
	const type = resolveCardType(draft.type);
	const sourceFile = pickPrimarySource(draft);
	const weSource = sourceFile ? toWeSourceValue(sourceFile) : undefined;

	const content = ensureDeckYaml(contentRaw, resolvedDeck.name, {
		type,
		created: now,
		weSource,
	});

	const tags = Array.from(
		new Set([...(draft.tags || []), ...(draft.externalRef ? [`ext:${draft.externalRef}`] : [])])
	);

	const card: Card = {
		uuid,
		deckId: resolvedDeck.id,
		content,
		type,
		created: now,
		modified: now,
		tags,
		sourceFile,
		fsrs: {
			due: now,
			stability: 0,
			difficulty: 0,
			elapsedDays: 0,
			scheduledDays: 0,
			reps: 0,
			lapses: 0,
			state: CardState.New,
			retrievability: 1,
		},
		reviewHistory: [],
		stats: {
			totalReviews: 0,
			totalTime: 0,
			averageTime: 0,
			memoryRate: 0,
		},
	};

	if (draft.externalRef || (draft.sourcePaths && draft.sourcePaths.length > 0)) {
		card.customFields = {
			...(card.customFields || {}),
			...(draft.externalRef ? { externalRef: draft.externalRef } : {}),
			...(draft.sourcePaths?.length ? { sourcePaths: draft.sourcePaths } : {}),
		};
	}

	return card;
}

/**
 * importCards 入参可能是完整 Card 或草稿。
 * 完整 Card：通常已有 uuid/content，且带 fsrs 或 stats。
 */
export function coerceImportItemToCard(
	item: Card | CardDraft,
	resolvedDeck: Pick<Deck, "id" | "name">
): Card {
	const asAny = item as Card & CardDraft;
	const looksComplete =
		typeof asAny.uuid === "string" &&
		asAny.uuid.trim().length > 0 &&
		typeof asAny.content === "string" &&
		(asAny.fsrs !== undefined || asAny.stats !== undefined);

	if (looksComplete) {
		const now = new Date().toISOString();
		const content = ensureDeckYaml(String(asAny.content || "").trim(), resolvedDeck.name);
		return {
			...asAny,
			uuid: asAny.uuid,
			deckId: asAny.deckId || resolvedDeck.id,
			content,
			type: resolveCardType(asAny.type),
			created: asAny.created || now,
			modified: asAny.modified || now,
			stats: asAny.stats || {
				totalReviews: 0,
				totalTime: 0,
				averageTime: 0,
				memoryRate: 0,
			},
		};
	}

	return normalizeCardDraft(
		{
			content: String(asAny.content || ""),
			uuid: asAny.uuid,
			deckId: asAny.deckId,
			deckName: asAny.deckName,
			type: asAny.type,
			tags: asAny.tags,
			sourceFile: asAny.sourceFile,
			sourcePaths: asAny.sourcePaths,
			externalRef: asAny.externalRef,
		},
		resolvedDeck
	);
}
