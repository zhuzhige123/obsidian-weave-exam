import type { App, MarkdownPostProcessorContext } from "obsidian";
import { MarkdownRenderChild, TFile } from "obsidian";
import { extractBodyContent } from "../../utils/yaml-utils";
import {
	buildDocumentQuizStatsPillDisplay,
	mergeInlineAndStoredStats,
} from "./document-quiz-stats-pill-display";
import { indexDocumentQuizStatsComments } from "./document-quiz-stats-index";
import { extractBlockIdFromHref } from "./document-quiz-stats-comment-locator";
import {
	createDocumentQuizStatsPillElement,
	DOC_QUIZ_STATS_PILL_CLASS,
} from "./document-quiz-stats-pill-dom";
import { buildDocumentQuizStatsKey, DocumentQuizStatsStorage } from "./DocumentQuizStatsStorage";
import {
	documentMayContainDocumentQuizStats,
	elementMayHaveDocumentQuizStatsAnchors,
} from "../../utils/weave-markdown-hot-path";

const BLOCK_ANCHOR_SELECTOR = "p, li, blockquote, h1, h2, h3, h4, h5, h6, pre, table, div";
/** 阅读/预览里偶发把 HTML 注释渲成可见文本时用于识别并替换 */
const VISIBLE_STATS_COMMENT_RE = /^\s*<!--\s*weave-test-stats:\s*[\s\S]*?\s*-->\s*$/;

export function createDocumentQuizStatsPostProcessor(app: App) {
	return (el: HTMLElement, ctx: MarkdownPostProcessorContext): void => {
		if (!elementMayHaveDocumentQuizStatsAnchors(el) && !hasVisibleStatsCommentText(el)) {
			return;
		}
		ctx.addChild(new DocumentQuizStatsRenderChild(app, el, ctx));
	};
}

class DocumentQuizStatsRenderChild extends MarkdownRenderChild {
	private readonly app: App;
	private readonly storage: DocumentQuizStatsStorage;
	private readonly sourcePath: string;
	private observer: MutationObserver | null = null;
	private scheduled = false;
	private lastAppliedSignature = "";

	constructor(app: App, containerEl: HTMLElement, ctx: MarkdownPostProcessorContext) {
		super(containerEl);
		this.app = app;
		this.storage = new DocumentQuizStatsStorage(app);
		this.sourcePath = String(ctx.sourcePath || "").trim();
	}

	onload(): void {
		if (!this.sourcePath) {
			return;
		}
		void this.bootstrap();
	}

	private async bootstrap(): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(this.sourcePath);
		if (!(file instanceof TFile) || file.extension !== "md") {
			return;
		}

		const fullContent = await this.app.vault.cachedRead(file);
		if (!documentMayContainDocumentQuizStats(extractBodyContent(fullContent))) {
			return;
		}

		this.observer = new MutationObserver(() => this.scheduleApply());
		this.observer.observe(this.containerEl, {
			childList: true,
			subtree: true,
		});

		this.scheduleApply();
	}

	onunload(): void {
		this.observer?.disconnect();
		this.observer = null;
		this.scheduled = false;
	}

	private scheduleApply(): void {
		if (this.scheduled) {
			return;
		}
		this.scheduled = true;
		window.requestAnimationFrame(() => {
			this.scheduled = false;
			void this.tryApplyOnce();
		});
	}

	private async tryApplyOnce(): Promise<void> {
		if (!this.containerEl?.isConnected) {
			return;
		}

		const file = this.app.vault.getAbstractFileByPath(this.sourcePath);
		if (!(file instanceof TFile) || file.extension !== "md") {
			return;
		}

		const stat = await this.app.vault.adapter.stat(this.sourcePath).catch(() => null);
		const anchorCount =
			this.containerEl.querySelectorAll("[data-block-id]").length +
			this.containerEl.querySelectorAll('a.internal-link[href*="^"]').length;
		const signature = `${stat?.mtime ?? 0}:${anchorCount}`;
		if (
			signature === this.lastAppliedSignature &&
			this.containerEl.querySelector(`.${DOC_QUIZ_STATS_PILL_CLASS}`)
		) {
			return;
		}

		const fullContent = await this.app.vault.cachedRead(file);
		const bodyContent = extractBodyContent(fullContent);
		const inlineByBlockId = indexDocumentQuizStatsComments(bodyContent);
		if (inlineByBlockId.size === 0) {
			this.removeInjectedPills();
			this.lastAppliedSignature = signature;
			return;
		}

		const storedAll = await this.storage.loadAll();
		const displays = new Map<string, ReturnType<typeof buildDocumentQuizStatsPillDisplay>>();

		for (const [blockId, inline] of inlineByBlockId.entries()) {
			const stored = storedAll[buildDocumentQuizStatsKey(this.sourcePath, blockId)];
			const merged = mergeInlineAndStoredStats(inline, stored);
			if (!merged) {
				continue;
			}
			displays.set(
				blockId,
				buildDocumentQuizStatsPillDisplay({
					blockId,
					stats: { ...merged, blockId },
				})
			);
		}

		this.removeInjectedPills();

		const placed = new Set<string>();
		for (const anchor of findBlockRefAnchors(this.containerEl)) {
			const display = displays.get(anchor.blockId);
			if (!display || placed.has(anchor.blockId)) {
				continue;
			}
			const pill = createDocumentQuizStatsPillElement(display);
			anchor.anchorEl.insertAdjacentElement("afterend", pill);
			placed.add(anchor.blockId);
		}

		// 若注释被渲成可见文本：用胶囊替换该节点（并尽量挂到题尾块）
		replaceVisibleStatsCommentNodes(this.containerEl, displays, placed);

		this.lastAppliedSignature = signature;
	}

	private removeInjectedPills(): void {
		this.containerEl.querySelectorAll(`.${DOC_QUIZ_STATS_PILL_CLASS}`).forEach((node) => node.remove());
	}
}

interface BlockRefAnchor {
	blockId: string;
	anchorEl: HTMLElement;
}

function findBlockRefAnchors(containerEl: HTMLElement): BlockRefAnchor[] {
	const anchors: BlockRefAnchor[] = [];
	const seen = new Set<string>();

	// 题尾 ^blockId 定义：阅读视图挂在元素的 data-block-id 上（主路径）
	for (const el of containerEl.querySelectorAll("[data-block-id]")) {
		if (!el.instanceOf(HTMLElement)) {
			continue;
		}
		const blockId = (el.getAttribute("data-block-id") || "").trim();
		if (!blockId || seen.has(blockId)) {
			continue;
		}
		seen.add(blockId);
		anchors.push({ blockId, anchorEl: el });
	}

	// 兼容：文中指向块的双链
	for (const link of containerEl.querySelectorAll('a.internal-link[href*="^"]')) {
		const href = link.getAttribute("href") || link.getAttribute("data-href") || "";
		const blockId = extractBlockIdFromHref(href);
		if (!blockId || seen.has(blockId)) {
			continue;
		}

		const anchorEl = link.closest(BLOCK_ANCHOR_SELECTOR);
		if (!anchorEl?.instanceOf(HTMLElement) || !containerEl.contains(anchorEl)) {
			continue;
		}

		seen.add(blockId);
		anchors.push({ blockId, anchorEl });
	}

	return anchors;
}

function hasVisibleStatsCommentText(el: HTMLElement): boolean {
	const text = el.textContent;
	return typeof text === "string" && text.includes("weave-test-stats:");
}

function replaceVisibleStatsCommentNodes(
	containerEl: HTMLElement,
	displays: Map<string, ReturnType<typeof buildDocumentQuizStatsPillDisplay>>,
	placed: Set<string>
): void {
	const candidates = containerEl.querySelectorAll(BLOCK_ANCHOR_SELECTOR);
	for (const node of candidates) {
		if (!node.instanceOf(HTMLElement)) {
			continue;
		}
		if (node.classList.contains(DOC_QUIZ_STATS_PILL_CLASS)) {
			continue;
		}
		const text = (node.textContent || "").trim();
		if (!VISIBLE_STATS_COMMENT_RE.test(text)) {
			continue;
		}

		const prevBlockId = findNearestPrecedingBlockId(node);
		const display = prevBlockId ? displays.get(prevBlockId) : undefined;
		if (display && prevBlockId && !placed.has(prevBlockId)) {
			const pill = createDocumentQuizStatsPillElement(display);
			node.replaceWith(pill);
			placed.add(prevBlockId);
			continue;
		}

		// 已在题尾挂过胶囊，或无法关联块：隐藏裸注释文本
		node.remove();
	}
}

function findNearestPrecedingBlockId(el: HTMLElement): string | undefined {
	let current: Element | null = el.previousElementSibling;
	while (current) {
		if (current.instanceOf(HTMLElement)) {
			if (current.classList.contains(DOC_QUIZ_STATS_PILL_CLASS)) {
				const fromPill = current.getAttribute("data-weave-doc-quiz-block-id");
				if (fromPill) {
					return fromPill;
				}
			}
			const direct = (current.getAttribute("data-block-id") || "").trim();
			if (direct) {
				return direct;
			}
			const nested = current.querySelector("[data-block-id]");
			if (nested?.instanceOf(HTMLElement)) {
				const nestedId = (nested.getAttribute("data-block-id") || "").trim();
				if (nestedId) {
					return nestedId;
				}
			}
		}
		current = current.previousElementSibling;
	}
	return undefined;
}
