import { App, FuzzySuggestModal, TFile, type FuzzyMatch } from "obsidian";
import {
	bindWeaveSuggestModalOutsideClose,
	ensureWeaveSuggestModalTheme,
	hideWeaveSuggestModalOverlay,
	markLatestSuggestionContainer,
} from "./weaveSuggestModalTheme";
import { applyStyleProps } from "../utils/style-props";
import { listVaultMarkdownFiles } from "../utils/vault-file-list";

interface AnchorRect {
	left: number;
	top: number;
	right: number;
	bottom: number;
	width: number;
	height: number;
}

interface MarkdownFileSuggestModalOptions {
	placeholder?: string;
	excludePath?: string;
	files?: TFile[];
	filter?: (file: TFile) => boolean;
	allowEmptySelection?: boolean;
	emptySelectionLabel?: string;
	emptySelectionDescription?: string | null;
	anchorRect?: AnchorRect;
	preferredWidth?: number;
	/** false 时只显示文件名；默认 true，整行显示 vault 相对路径（对齐文件夹选择器） */
	showPath?: boolean;
}

export type MarkdownFileSuggestItem =
	| {
			kind: "file";
			file: TFile;
	  }
	| {
			kind: "empty";
			label: string;
			description?: string;
	  };

export class MarkdownFileSuggestModal extends FuzzySuggestModal<MarkdownFileSuggestItem> {
	private readonly items: MarkdownFileSuggestItem[];
	private readonly anchorRect: AnchorRect | null;
	private readonly preferredWidth: number | null;
	private readonly showPath: boolean;
	private resolver: ((item: MarkdownFileSuggestItem | null) => void) | null = null;
	private selectedItem: MarkdownFileSuggestItem | null = null;
	private settled = false;
	private closeTimer: number | null = null;
	private unbindOutsideClose: (() => void) | null = null;

	constructor(app: App, options: MarkdownFileSuggestModalOptions = {}) {
		super(app);
		this.anchorRect = options.anchorRect ?? null;
		this.preferredWidth = options.preferredWidth ?? null;
		// 默认对齐「选择保存文件夹」：单行路径文字
		this.showPath = options.showPath ?? true;

		const files = (options.files ?? listVaultMarkdownFiles(app))
			.filter((file) => !options.excludePath || file.path !== options.excludePath)
			.filter((file) => (options.filter ? options.filter(file) : true));

		this.items = [
			...(options.allowEmptySelection
				? [
						{
							kind: "empty" as const,
							label: options.emptySelectionLabel ?? "不使用 Markdown 文件",
							description:
								options.emptySelectionDescription === undefined
									? "清空当前选择"
									: options.emptySelectionDescription ?? undefined,
						},
				  ]
				: []),
			...files.map((file) => ({ kind: "file" as const, file })),
		];

		this.setPlaceholder(options.placeholder ?? "选择 Markdown 笔记...");
	}

	onOpen(): void {
		void super.onOpen();
		ensureWeaveSuggestModalTheme();
		this.applyOverlaylessChrome();
		window.requestAnimationFrame(() => {
			this.applyOverlaylessChrome();
			this.positionNearAnchor();
			window.setTimeout(() => this.applyOverlaylessChrome(), 0);
		});
		this.unbindOutsideClose?.();
		this.unbindOutsideClose = bindWeaveSuggestModalOutsideClose(this);
		markLatestSuggestionContainer("weave-markdown-file-suggest-popover", {
			scopeEl: this.containerEl,
		});
		this.positionNearAnchor();

		if (!this.anchorRect && this.containerEl) {
			this.containerEl.classList.add("weave-suggest-modal-container--raised");
		}

		if (!this.anchorRect && this.modalEl) {
			this.modalEl.classList.add("weave-suggest-modal--raised");
		}
	}

	private applyOverlaylessChrome(): void {
		hideWeaveSuggestModalOverlay(this.containerEl);
		this.containerEl?.classList.add("weave-suggest-modal-container--overlayless");
		this.containerEl?.classList.remove("mod-dim");
	}

	getItems(): MarkdownFileSuggestItem[] {
		return this.items;
	}

	getItemText(item: MarkdownFileSuggestItem): string {
		if (item.kind !== "file") {
			return item.label;
		}
		// 与文件夹选择器相同：用完整路径做展示与搜索
		return this.getDisplayLabel(item.file);
	}

	/**
	 * 干净单行列表（对齐 VaultFolderSuggestModal）：
	 * 无图标、无副标题，只留一行路径文字 + 淡选中底。
	 */
	renderSuggestion(match: FuzzyMatch<MarkdownFileSuggestItem>, el: HTMLElement): void {
		const item = match.item;
		el.empty();
		el.addClass("weave-markdown-file-suggestion-host");

		if (item.kind === "empty") {
			el.createDiv({
				cls: "weave-markdown-file-suggestion__line",
				text: item.label,
			});
			return;
		}
		el.createDiv({
			cls: "weave-markdown-file-suggestion__line",
			text: this.getDisplayLabel(item.file),
		});
	}

	private settle(item: MarkdownFileSuggestItem | null): void {
		if (this.settled) {
			return;
		}

		this.settled = true;
		if (this.closeTimer !== null) {
			window.clearTimeout(this.closeTimer);
			this.closeTimer = null;
		}

		const resolver = this.resolver;
		this.resolver = null;
		resolver?.(item);
	}

	onChooseItem(item: MarkdownFileSuggestItem): void {
		this.selectedItem = item;
		this.settle(item);
	}

	onClose(): void {
		this.unbindOutsideClose?.();
		this.unbindOutsideClose = null;
		super.onClose();
		if (this.settled) {
			this.selectedItem = null;
			return;
		}

		if (this.closeTimer !== null) {
			window.clearTimeout(this.closeTimer);
		}

		this.closeTimer = window.setTimeout(() => {
			this.closeTimer = null;
			const selectedItem = this.selectedItem;
			this.selectedItem = null;
			this.settle(selectedItem);
		}, 0);
	}

	openAndSelectItem(): Promise<MarkdownFileSuggestItem | null> {
		return new Promise((resolve) => {
			if (this.closeTimer !== null) {
				window.clearTimeout(this.closeTimer);
				this.closeTimer = null;
			}
			this.resolver = resolve;
			this.selectedItem = null;
			this.settled = false;
			this.open();
		});
	}

	openAndSelect(): Promise<TFile | null> {
		return this.openAndSelectItem().then((item) => (item?.kind === "file" ? item.file : null));
	}

	private getDisplayLabel(file: TFile): string {
		const normalized = file.path.replace(/\\/g, "/");
		if (!this.showPath) {
			return String(
				(file as Partial<TFile> & { name?: string }).name ||
					normalized.split("/").pop() ||
					normalized
			);
		}
		// 与文件夹选择器相同：整行一条 vault 相对路径
		return normalized;
	}

	private positionNearAnchor(): void {
		if (!this.anchorRect || typeof window === "undefined") {
			return;
		}

		const anchorRect = this.anchorRect;
		const place = () => {
			const modalEl = this.modalEl;
			const containerEl = this.containerEl;
			if (!modalEl || !containerEl) {
				return;
			}

			const viewportWidth = window.innerWidth;
			const viewportHeight = window.innerHeight;
			const spacing = 8;
			const preferredWidth = Math.min(
				this.preferredWidth ?? Math.max(anchorRect.width, 420),
				viewportWidth - 24
			);
			const spaceBelow = Math.max(0, viewportHeight - anchorRect.bottom - spacing - 12);
			const spaceAbove = Math.max(0, anchorRect.top - spacing - 12);
			const placeAbove = spaceBelow < 240 && spaceAbove > spaceBelow;
			const maxHeight = Math.max(220, Math.min(420, placeAbove ? spaceAbove : spaceBelow));

			containerEl.classList.add(
				"weave-suggest-modal-container--anchored",
				"weave-suggest-modal-container--overlayless"
			);
			modalEl.classList.add("weave-suggest-modal--anchored");
			applyStyleProps(containerEl, {
				"--weave-suggest-popover-z": "calc(var(--z-index-modal, 400) + 10)",
				"--weave-suggest-popover-max-height": `${Math.round(maxHeight)}px`,
			});
			applyStyleProps(modalEl, {
				"--weave-suggest-popover-width": `${preferredWidth}px`,
				"--weave-suggest-popover-z": "calc(var(--z-index-modal, 400) + 10)",
				"--weave-suggest-popover-max-height": `${Math.round(maxHeight)}px`,
			});

			const modalRect = modalEl.getBoundingClientRect();
			let left = anchorRect.left;
			if (left + modalRect.width > viewportWidth - 12) {
				left = anchorRect.right - modalRect.width;
			}
			left = Math.max(12, Math.min(left, viewportWidth - modalRect.width - 12));

			let top = placeAbove
				? anchorRect.top - modalRect.height - spacing
				: anchorRect.bottom + spacing;
			if (top + modalRect.height > viewportHeight - 12) {
				top = viewportHeight - modalRect.height - 12;
			}
			top = Math.max(12, top);

			applyStyleProps(modalEl, {
				"--weave-suggest-popover-left": `${Math.round(left)}px`,
				"--weave-suggest-popover-top": `${Math.round(top)}px`,
			});
		};

		window.requestAnimationFrame(place);
	}
}
