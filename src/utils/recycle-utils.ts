import { logger } from "../utils/logger";
/**
 * 卡片回收工具函数
 * 提供回收卡片的检测、标签插入、移除和生命周期管理功能
 *
 * 设计理念：将记忆效率不佳的卡片"回收"而非"搁置"，
 * 强调需要再处理、改进，而非忽视遗忘。
 */

import {
	RECYCLE_TAGS,
	RecycleReason,
	RecycleStatus,
	SUSPEND_TAGS,
} from "../constants/app-constants";
import type { Card } from "../data/types";
import { TagExtractor } from "./tag-extractor";
import { removeHashPrefix } from "./tag-utils";

// 🆕 回收信息接口
export interface RecycleInfo {
	recycledAt: string; // 回收时间
	reasons: RecycleReason[]; // 回收原因
	severity: number; // 严重程度（0-10）
	status: RecycleStatus; // 当前状态
	manual: boolean; // 是否手动回收
	originalDue?: string; // 原始到期时间
	improvements?: string; // 改进说明
}

const RECYCLE_TAG_NAMES = [RECYCLE_TAGS.ZH, RECYCLE_TAGS.EN] as const;
const SUSPEND_TAG_NAMES = [SUSPEND_TAGS.ZH, SUSPEND_TAGS.EN] as const;
/** 标签后续边界：不能再接字母/数字/下划线/连字符（兼容中文，勿用 `\\b`） */
const HASH_TAG_BOUNDARY = "(?![\\p{L}\\p{N}_-])";

function tagNameEquals(tag: string, expected: string): boolean {
	return removeHashPrefix(tag) === expected;
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function contentHasHashTag(content: string, tagName: string, ignoreCase = false): boolean {
	const flags = ignoreCase ? "iu" : "u";
	return new RegExp(`#${escapeRegExp(tagName)}${HASH_TAG_BOUNDARY}`, flags).test(content);
}

function replaceHashTag(content: string, from: string, to: string, ignoreCase = false): string {
	const pattern = new RegExp(
		`#${escapeRegExp(from)}${HASH_TAG_BOUNDARY}`,
		ignoreCase ? "giu" : "gu"
	);
	return content.replace(pattern, to === "" ? "" : `#${to}`);
}

/** 是否仍带有旧搁置标签（启动迁移会改写为回收） */
export function cardHasLegacySuspendTag(card: Card): boolean {
	if (!card) return false;

	if (card.tags?.some((tag) => SUSPEND_TAG_NAMES.some((name) => tagNameEquals(tag, name)))) {
		return true;
	}

	const content = card.content || "";
	if (!content) return false;
	return (
		content.includes(`#${SUSPEND_TAGS.ZH}`) || content.includes(`#${SUSPEND_TAGS.EN}`)
	);
}

/**
 * 检查卡片是否被回收
 * 正式标签：#回收 / #recycle
 * 未迁移的旧搁置标签仍视为回收（启动迁移会改写）
 */
export function isRecycled(card: Card): boolean {
	if (!card) return false;

	// 方法1：检查元数据（优先，最准确）
	if (card.metadata?.recycleInfo) {
		return card.metadata.recycleInfo.status !== RecycleStatus.REACTIVATED;
	}

	if (cardHasLegacySuspendTag(card)) {
		return true;
	}

	// 方法2：检查 card.tags 数组
	if (card.tags && Array.isArray(card.tags)) {
		const hasRecycleTag = card.tags.some((tag: string) =>
			RECYCLE_TAG_NAMES.some((name) => tagNameEquals(tag, name))
		);
		if (hasRecycleTag) return true;
	}

	// 方法3：检查 card.content（双重保障）
	if (card.content && typeof card.content === "string") {
		const contentTags = TagExtractor.extractTags(card.content);
		const hasRecycleTag = contentTags.some((tag: string) =>
			RECYCLE_TAG_NAMES.some((name) => name === tag)
		);
		if (hasRecycleTag) return true;
	}

	return false;
}

/**
 * 智能插入回收标签到卡片内容
 * 插入策略：
 * 1. 如果有YAML front matter，插入到YAML后
 * 2. 如果第一行是标题（# ## ###），插入到第二行
 * 3. 默认插入到内容开头
 *
 * @param content - 原始内容
 * @param useChinese - 使用中文标签（默认true）
 * @returns 插入标签后的内容
 */
export function insertRecycleTag(content: string, useChinese = true): string {
	if (!content) content = "";

	const recycleTag = useChinese ? RECYCLE_TAGS.ZH : RECYCLE_TAGS.EN;

	// 检查是否已存在回收标签
	const existingTags = TagExtractor.extractTags(content);
	if (
		existingTags.includes(recycleTag) ||
		existingTags.includes(RECYCLE_TAGS.ZH) ||
		existingTags.includes(RECYCLE_TAGS.EN)
	) {
		// 已存在，不重复添加
		return content;
	}

	const lines = content.split("\n");
	let insertIndex = 0;

	// 策略1：跳过YAML front matter
	if (lines[0]?.trim() === "---") {
		const yamlEndIndex = lines.findIndex((line, i) => i > 0 && line.trim() === "---");
		if (yamlEndIndex > 0) {
			insertIndex = yamlEndIndex + 1;
			lines.splice(insertIndex, 0, "", `#${recycleTag}`, "");
			return lines.join("\n");
		}
	}

	// 策略2：如果第一行是标题，插入到第二行
	if (lines[0]?.match(/^#{1,6}\s/)) {
		lines.splice(1, 0, "", `#${recycleTag}`, "");
		return lines.join("\n");
	}

	// 策略3：插入到开头
	return `#${recycleTag}\n\n${content}`;
}

/**
 * 从卡片内容中移除回收标签
 * 支持移除中文和英文标签，以及旧版搁置标签
 *
 * @param content - 原始内容
 * @returns 移除标签后的内容
 */
export function removeRecycleTag(content: string): string {
	if (!content || typeof content !== "string") {
		return "";
	}

	let updatedContent = content;
	updatedContent = replaceHashTag(updatedContent, RECYCLE_TAGS.ZH, "");
	updatedContent = replaceHashTag(updatedContent, RECYCLE_TAGS.EN, "", true);
	updatedContent = replaceHashTag(updatedContent, SUSPEND_TAGS.ZH, "");
	updatedContent = replaceHashTag(updatedContent, SUSPEND_TAGS.EN, "", true);

	// 清理多余的空行（最多保留一个空行）
	updatedContent = updatedContent
		.replace(/\n{3,}/g, "\n\n") // 将3个及以上换行替换为2个
		.trim();

	return updatedContent;
}

/**
 * 回收卡片
 * @param card - 卡片对象
 * @param reason - 回收原因
 * @param severity - 严重程度（0-10）
 * @param useChinese - 写入中文 `#回收` 或英文 `#recycle`（识别仍兼容两者）
 */
export async function recycleCard(
	card: Card,
	reason: RecycleReason = RecycleReason.MANUAL,
	severity = 5,
	useChinese = true
): Promise<void> {
	if (!card) return;

	// 1. 添加回收标签到内容
	card.content = insertRecycleTag(card.content || "", useChinese);

	// 2. 更新tags数组（若已有任一语言的回收标签则不再追加）
	if (!card.tags) card.tags = [];
	const hasRecycleTag = card.tags.some((tag) => {
		const clean = removeHashPrefix(tag);
		return clean === RECYCLE_TAGS.ZH || clean === RECYCLE_TAGS.EN;
	});
	if (!hasRecycleTag) {
		card.tags.push(useChinese ? RECYCLE_TAGS.ZH : RECYCLE_TAGS.EN);
	}

	// 3. 记录回收信息到元数据
	if (!card.metadata) card.metadata = {};

	card.metadata.recycleInfo = {
		recycledAt: new Date().toISOString(),
		reasons: [reason],
		severity,
		status: RecycleStatus.PENDING,
		manual: reason === RecycleReason.MANUAL,
		originalDue: card.fsrs?.due,
	};

	// 4. 更新FSRS due（设为远期，10年后）
	if (card.fsrs) {
		const farFuture = new Date();
		farFuture.setFullYear(farFuture.getFullYear() + 10);
		card.fsrs.due = farFuture.toISOString();
	}

	// 5. 更新修改时间
	card.modified = new Date().toISOString();
}

/**
 * 重新激活回收的卡片
 * @param card - 卡片对象
 * @param improvements - 改进说明（可选）
 */
export function reactivateCard(card: Card, improvements?: string): void {
	if (!card) return;

	// 1. 移除回收标签
	card.content = removeRecycleTag(card.content || "");

	// 2. 从tags数组中移除
	if (card.tags && Array.isArray(card.tags)) {
		card.tags = card.tags.filter((_tag) => {
			const cleanTag = removeHashPrefix(_tag);
			return (
				cleanTag !== RECYCLE_TAGS.ZH &&
				cleanTag !== RECYCLE_TAGS.EN &&
				cleanTag !== SUSPEND_TAGS.ZH &&
				cleanTag !== SUSPEND_TAGS.EN
			);
		});
	}

	// 3. 更新回收信息
	if (card.metadata?.recycleInfo) {
		card.metadata.recycleInfo.status = RecycleStatus.REACTIVATED;
		if (improvements) {
			card.metadata.recycleInfo.improvements = improvements;
		}

		// 4. 恢复FSRS due
		if (card.fsrs && card.metadata.recycleInfo.originalDue) {
			card.fsrs.due = card.metadata.recycleInfo.originalDue;
		}
	}

	// 5. 更新修改时间
	card.modified = new Date().toISOString();
}

/**
 * 获取回收标签的显示文本
 * @param useChinese - 使用中文
 * @returns 标签文本（带#前缀）
 */
export function getRecycleTagText(useChinese = true): string {
	return `#${useChinese ? RECYCLE_TAGS.ZH : RECYCLE_TAGS.EN}`;
}

/**
 * 批量过滤回收卡片
 * @param cards - 卡片数组
 * @returns 过滤后的卡片数组（不包含回收的卡片）
 */
export function filterRecycledCards(cards: Card[]): Card[] {
	if (!cards || !Array.isArray(cards)) {
		return [];
	}

	return cards.filter((card) => !isRecycled(card));
}

/**
 * 将旧搁置标签按语言改写为对应回收标签（内容 + tags），并补齐 recycleInfo。
 * `#搁置` → `#回收`，`#postpone` → `#recycle`，不跨语言强改。
 * @returns 是否发生了改写
 */
export function migrateFromSuspendToRecycle(card: Card): boolean {
	if (!card || !cardHasLegacySuspendTag(card)) {
		return false;
	}

	try {
		const content = card.content || "";
		const tags = Array.isArray(card.tags) ? card.tags : [];
		const hasZhSuspend =
			contentHasHashTag(content, SUSPEND_TAGS.ZH) ||
			tags.some((tag) => removeHashPrefix(tag) === SUSPEND_TAGS.ZH);
		const hasEnSuspend =
			contentHasHashTag(content, SUSPEND_TAGS.EN, true) ||
			tags.some(
				(tag) => removeHashPrefix(tag).toLowerCase() === SUSPEND_TAGS.EN
			);
		// 仅有英文搁置时写英文回收；中文或中英并存时，元数据侧优先中文（内容仍按原语言一一映射）
		const useChineseForMetadata = hasZhSuspend || !hasEnSuspend;

		let updatedContent = content;
		updatedContent = replaceHashTag(updatedContent, SUSPEND_TAGS.ZH, RECYCLE_TAGS.ZH);
		updatedContent = replaceHashTag(
			updatedContent,
			SUSPEND_TAGS.EN,
			RECYCLE_TAGS.EN,
			true
		);
		updatedContent = updatedContent.replace(/\n{3,}/g, "\n\n").trim();
		card.content = updatedContent;

		if (Array.isArray(card.tags)) {
			card.tags = card.tags.map((tag) => {
				const clean = removeHashPrefix(tag);
				if (clean === SUSPEND_TAGS.ZH) return RECYCLE_TAGS.ZH;
				if (clean.toLowerCase() === SUSPEND_TAGS.EN) return RECYCLE_TAGS.EN;
				return tag;
			});
		}

		const alreadyRecycled =
			card.metadata?.recycleInfo &&
			card.metadata.recycleInfo.status !== RecycleStatus.REACTIVATED;
		if (!alreadyRecycled) {
			void recycleCard(card, RecycleReason.MANUAL, 3, useChineseForMetadata);
		} else {
			card.modified = new Date().toISOString();
		}

		return true;
	} catch (error) {
		logger.error("[Migration] 搁置→回收迁移失败:", error);
		return false;
	}
}
