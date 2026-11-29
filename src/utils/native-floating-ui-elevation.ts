import { applyStyleProps } from "./style-props";

/**
 * Obsidian 原生 `.menu` / `.suggestion-container` / `.popover` / `.modal-container` 默认约
 * `--layer-menu`(65) 或 `--layer-modal`(50)。
 * Weave 的 body/workspace 高层（编辑器 portal、AI 拆分预览、AI 制卡配置等）会把它们盖住，
 * 表现为「半透明、点不到」或确认框沉在配置层后面。
 *
 * 用内联 z-index 抬升：Obsidian 常在插入后再写默认 z-index，仅靠 CSS 类不够稳。
 *
 * 长远原则：配置类界面应回到官方 Modal（`--layer-modal` 50 < `--layer-menu` 65），
 * 本护栏只服务「不得不高于菜单」的例外表面；打开时 start、关闭时 stop。
 */
export const WEAVE_NATIVE_FLOATING_UI_SELECTORS = [
	".menu",
	".suggestion-container",
	".popover",
	".modal-container",
] as const;

/**
 * 抬升目标须盖过当前所有「例外高层」：
 * - 编辑器 portal ≈ float+20（~120）
 * - AI 拆分预览 ≈ modal-30（~370）
 * - 桌面 AI 制卡/解析配置 ≈ modal+20（~420）
 * - 学习遮罩 / dropdown token ≈ 1000–1600
 * - 手机 AI 配置壳 ≈ `--weave-z-modal` / `--weave-z-top`（~10000）
 *
 * 因此用 top+20，避免桌面 1600 盖不住手机配置层。
 */
export const WEAVE_NATIVE_FLOATING_UI_Z_INDEX = "calc(var(--weave-z-top, 10000) + 20)";

export function elevateNativeFloatingUi(
	root: ParentNode | Element,
	zIndex: string = WEAVE_NATIVE_FLOATING_UI_Z_INDEX
): void {
	for (const selector of WEAVE_NATIVE_FLOATING_UI_SELECTORS) {
		const matches: HTMLElement[] = [];
		if (
			"matches" in root
			&& typeof root.matches === "function"
			&& root.matches(selector)
			&& root.instanceOf(HTMLElement)
		) {
			matches.push(root);
		}
		root.querySelectorAll?.(selector).forEach((el) => {
			if (el.instanceOf(HTMLElement)) {
				matches.push(el);
			}
		});
		for (const el of matches) {
			applyStyleProps(el, { zIndex });
		}
	}
}

/**
 * 在高层 Weave 表面存活期间，监视 body 上新出现的原生浮层并抬升。
 * 调用方在表面打开时 start、关闭时 stop。
 */
export class NativeFloatingUiElevator {
	private observer: MutationObserver | null = null;
	private doc: Document | null = null;
	private readonly zIndex: string;

	constructor(zIndex: string = WEAVE_NATIVE_FLOATING_UI_Z_INDEX) {
		this.zIndex = zIndex;
	}

	get isActive(): boolean {
		return this.observer !== null;
	}

	start(doc: Document = activeDocument): void {
		this.stop();
		this.doc = doc;
		elevateNativeFloatingUi(doc.body, this.zIndex);

		this.observer = new MutationObserver((mutations) => {
			for (const mutation of mutations) {
				for (const node of Array.from(mutation.addedNodes)) {
					if (!node.instanceOf(HTMLElement)) continue;
					elevateNativeFloatingUi(node, this.zIndex);
					// Obsidian 可能在插入后再写默认 z-index，下一帧再抬一次
					window.requestAnimationFrame(() => {
						if (!this.observer || !this.doc) return;
						if (!node.isConnected) return;
						elevateNativeFloatingUi(node, this.zIndex);
					});
				}
			}
		});

		this.observer.observe(doc.body, { childList: true });
	}

	stop(): void {
		try {
			this.observer?.disconnect();
		} catch {
			/* no-op */
		}
		this.observer = null;
		this.doc = null;
	}
}
