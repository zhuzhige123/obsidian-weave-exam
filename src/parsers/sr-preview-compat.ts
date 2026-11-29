/**
 * Obsidian Spaced Repetition 预览格式兼容。
 *
 * 仅用于动态解析预览（读懂题面正反面），不读取、不迁移 <!--SR:--> 复习进度。
 * Weave 默认格式 ---div--- 始终优先。
 */

import { MAIN_SEPARATOR } from "../constants/markdown-delimiters";

/** SR 卡片调度注释（旧 SM-2 / 新 FSRS 均忽略，不当作学习数据） */
const SR_SCHEDULING_COMMENT_RE = /<!--\s*SR:[\s\S]*?-->/gi;

const ANKI_CLOZE_RE = /\{\{c\d+::(?:[\s\S]*?)\}\}/g;
const FENCED_CODE_RE = /```[\s\S]*?```/g;
const INLINE_CODE_RE = /`[^`\n]+`/g;

export type FrontBackSplitSource =
	| "weave"
	| "sr-single-basic"
	| "sr-single-reversed"
	| "sr-multi-basic"
	| "sr-multi-reversed"
	| "none";

export interface FrontBackSplitResult {
	front: string;
	back: string;
	source: FrontBackSplitSource;
}

/** 剥离 SR 调度注释；不解析其中的 due/interval/ease/FSRS 字段 */
export function stripSrSchedulingComments(content: string): string {
	return String(content ?? "")
		.replace(SR_SCHEDULING_COMMENT_RE, "")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

/**
 * 预览用正反面拆分：Weave ---div--- 优先，否则兼容 SR 默认分隔符。
 * - 单行：`:::`（双向）、`::`（单向）
 * - 多行：单独一行的 `??` / `?`
 */
export function splitPreviewFrontBack(content: string): FrontBackSplitResult {
	const normalized = String(content ?? "").replace(/\r\n/g, "\n");
	const cleaned = stripSrSchedulingComments(normalized);

	if (!cleaned) {
		return { front: "", back: "", source: "none" };
	}

	const weave = trySplitWeaveMainSeparator(cleaned);
	if (weave) {
		return { ...weave, source: "weave" };
	}

	const multiReversed = trySplitOnLoneLineSeparator(cleaned, "??");
	if (multiReversed) {
		return { ...multiReversed, source: "sr-multi-reversed" };
	}

	const multiBasic = trySplitOnLoneLineSeparator(cleaned, "?");
	if (multiBasic) {
		return { ...multiBasic, source: "sr-multi-basic" };
	}

	const singleReversed = trySplitOnInlineSeparator(cleaned, ":::");
	if (singleReversed) {
		return { ...singleReversed, source: "sr-single-reversed" };
	}

	const singleBasic = trySplitOnInlineSeparator(cleaned, "::");
	if (singleBasic) {
		return { ...singleBasic, source: "sr-single-basic" };
	}

	return { front: cleaned, back: "", source: "none" };
}

/** 与历史 `splitCardFrontBack` 同签名；预览与字段解析统一走此入口 */
export function splitCardFrontBack(content: string): { front: string; back: string } {
	const { front, back } = splitPreviewFrontBack(content);
	return { front, back };
}

function trySplitWeaveMainSeparator(content: string): { front: string; back: string } | null {
	const dividerIndex = content.indexOf(MAIN_SEPARATOR);
	if (dividerIndex < 0) {
		return null;
	}

	const front = content.substring(0, dividerIndex).trim();
	const back = content.substring(dividerIndex + MAIN_SEPARATOR.length).trim();
	if (!front) {
		return null;
	}

	return { front, back };
}

function trySplitOnLoneLineSeparator(
	content: string,
	separator: "?" | "??"
): { front: string; back: string } | null {
	const pattern = separator === "??" ? /^\?\?\s*$/m : /^\?\s*$/m;
	const match = content.match(pattern);
	if (!match || typeof match.index !== "number") {
		return null;
	}

	const front = content.substring(0, match.index).trim();
	const back = content.substring(match.index + match[0].length).trim();
	if (!front || !back) {
		return null;
	}

	return { front, back };
}

function trySplitOnInlineSeparator(
	content: string,
	separator: "::" | ":::"
): { front: string; back: string } | null {
	const masked = maskProtectedRegions(content);
	const index = findUnmaskedSeparatorIndex(masked, separator);
	if (index < 0) {
		return null;
	}

	const front = content.substring(0, index).trim();
	const back = content.substring(index + separator.length).trim();
	if (!front || !back) {
		return null;
	}

	return { front, back };
}

/** 屏蔽代码块与 Anki 挖空内的 ::，避免误拆 */
function maskProtectedRegions(content: string): string {
	let masked = content;
	masked = masked.replace(FENCED_CODE_RE, (chunk) => " ".repeat(chunk.length));
	masked = masked.replace(INLINE_CODE_RE, (chunk) => " ".repeat(chunk.length));
	masked = masked.replace(ANKI_CLOZE_RE, (chunk) => " ".repeat(chunk.length));
	return masked;
}

function findUnmaskedSeparatorIndex(masked: string, separator: "::" | ":::"): number {
	let from = 0;
	while (from < masked.length) {
		const index = masked.indexOf(separator, from);
		if (index < 0) {
			return -1;
		}

		if (separator === "::") {
			// 跳过 ::: 的前两格，留给 ::: 规则处理
			const prev = index > 0 ? masked[index - 1] : "";
			const next = masked[index + 2] ?? "";
			if (prev === ":" || next === ":") {
				from = index + 1;
				continue;
			}
		}

		return index;
	}

	return -1;
}
