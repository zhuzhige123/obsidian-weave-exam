export const WEAVE_MARKDOWN_MARKERS = {
	cardReference: "@_",
	imageMask: "<!-- weave-mask:",
	documentQuizStats: "weave-test-stats:",
} as const;

export const WEAVE_DECKS_FENCE_OPEN = "```weave-decks";

export function documentMayContainCardReferences(text: string): boolean {
	return text.includes(WEAVE_MARKDOWN_MARKERS.cardReference);
}

export function documentMayContainImageMasks(text: string): boolean {
	return text.includes(WEAVE_MARKDOWN_MARKERS.imageMask);
}

export function documentMayContainDocumentQuizStats(text: string): boolean {
	return text.includes(WEAVE_MARKDOWN_MARKERS.documentQuizStats);
}

export function documentMayContainWeaveDecksFence(text: string): boolean {
	return text.includes(WEAVE_DECKS_FENCE_OPEN);
}

export function elementMayContainTextMarker(el: HTMLElement, marker: string): boolean {
	const text = el.textContent;
	return typeof text === "string" && text.includes(marker);
}

export function elementMayContainCardReferences(el: HTMLElement): boolean {
	return elementMayContainTextMarker(el, WEAVE_MARKDOWN_MARKERS.cardReference);
}

export function elementHasRenderedImages(el: HTMLElement): boolean {
	return el.querySelector("img") !== null;
}

/** 指向块的双链（[[note#^id]]） */
export function elementHasBlockReferenceLinks(el: HTMLElement): boolean {
	return el.querySelector('a.internal-link[href*="^"]') !== null;
}

/**
 * 文档测验统计胶囊的挂载锚点：
 * - 题尾块 ID 定义 → 阅读视图写成 [data-block-id]
 * - 或指向块的内部链接
 */
export function elementMayHaveDocumentQuizStatsAnchors(el: HTMLElement): boolean {
	return (
		el.querySelector("[data-block-id]") !== null || elementHasBlockReferenceLinks(el)
	);
}
