import type { Menu } from "obsidian";
import { applyStyleProps } from "./style-props";
import {
	elevateNativeFloatingUi,
	WEAVE_NATIVE_FLOATING_UI_Z_INDEX,
} from "./native-floating-ui-elevation";

export const WEAVE_OWNED_MENU_CLASS = "weave-owned-menu";
export const WEAVE_OWNED_MENU_COMPACT_CLASS = "weave-owned-menu--compact";

type MenuWithDom = Menu & { dom?: HTMLElement };

/**
 * compact 只控制字号/密度，层级必须与 default 相同。
 * 曾用 modal+10（~410）会低于 AI 制卡配置层（~420），菜单被盖住却像「点了没反应」。
 */
function resolveOwnedMenuZIndex(_variant: "default" | "compact"): string {
	return WEAVE_NATIVE_FLOATING_UI_Z_INDEX;
}

function applyOwnedMenuChrome(dom: HTMLElement, variant: "default" | "compact"): void {
	dom.classList.add(WEAVE_OWNED_MENU_CLASS);
	if (variant === "compact") {
		dom.classList.add(WEAVE_OWNED_MENU_COMPACT_CLASS);
	} else {
		dom.classList.remove(WEAVE_OWNED_MENU_COMPACT_CLASS);
	}
	// 内联 z-index：对抗宿主事后写入的 --layer-menu
	applyStyleProps(dom, { zIndex: resolveOwnedMenuZIndex(variant) });
}

/**
 * 菜单打开期间抬升后续出现的子菜单（Obsidian submenu 也是独立 `.menu`）。
 */
function watchOwnedMenuSubtree(menu: Menu, variant: "default" | "compact"): void {
	if (typeof window === "undefined" || typeof MutationObserver === "undefined") {
		return;
	}

	const doc = activeDocument;
	const rootDom = (menu as MenuWithDom).dom;

	const elevateNode = (node: HTMLElement) => {
		if (node.classList.contains("menu")) {
			applyOwnedMenuChrome(node, variant);
			return;
		}
		elevateNativeFloatingUi(node, resolveOwnedMenuZIndex(variant));
		node.querySelectorAll?.(".menu").forEach((el) => {
			if (el.instanceOf(HTMLElement)) {
				applyOwnedMenuChrome(el, variant);
			}
		});
	};

	const observer = new MutationObserver((mutations) => {
		for (const mutation of mutations) {
			for (const node of Array.from(mutation.addedNodes)) {
				if (!node.instanceOf(HTMLElement)) continue;
				elevateNode(node);
				window.requestAnimationFrame(() => {
					if (!node.isConnected) return;
					elevateNode(node);
				});
			}
		}
	});

	observer.observe(doc.body, { childList: true });

	const stop = () => {
		try {
			observer.disconnect();
		} catch {
			/* no-op */
		}
	};

	menu.onHide(stop);

	// 根菜单若稍后才挂上 dom，补一次标记
	if (!rootDom) {
		window.requestAnimationFrame(() => {
			const lateDom = (menu as MenuWithDom).dom;
			if (lateDom) {
				applyOwnedMenuChrome(lateDom, variant);
			}
		});
	}
}

export function markWeaveOwnedMenu(menu: Menu, variant: "default" | "compact" = "default"): void {
	if (typeof window === "undefined") {
		return;
	}

	const apply = (): boolean => {
		const dom = (menu as MenuWithDom).dom;
		if (!dom) {
			return false;
		}
		applyOwnedMenuChrome(dom, variant);
		return true;
	};

	if (!apply()) {
		window.requestAnimationFrame(() => {
			apply();
		});
	} else {
		// 宿主可能在 show 之后再写默认 z-index
		window.requestAnimationFrame(() => {
			apply();
		});
	}

	watchOwnedMenuSubtree(menu, variant);
}

export function showWeaveMenuAtMouseEvent(
	menu: Menu,
	event: MouseEvent,
	options: { variant?: "default" | "compact" } = {}
): void {
	menu.showAtMouseEvent(event);
	markWeaveOwnedMenu(menu, options.variant);
}

export function showWeaveMenuAtPosition(
	menu: Menu,
	position: { x: number; y: number },
	options: { variant?: "default" | "compact" } = {}
): void {
	menu.showAtPosition(position);
	markWeaveOwnedMenu(menu, options.variant);
}
