import { applyStyleProps } from "../utils/style-props";
export { markSuggestionContainer as markLatestSuggestionContainer } from "../utils/suggestion-container-scope";

export function ensureWeaveSuggestModalTheme(): void {
	// Suggest modal theme has been migrated to static CSS bundled in styles.css.
}

export interface WeaveSuggestModalLike {
	close: () => void;
	modalEl: HTMLElement;
	containerEl: HTMLElement;
}

function asHtmlElement(target: EventTarget | Element | null | undefined): HTMLElement | null {
	if (!target) return null;
	const candidate = target as HTMLElement;
	if (typeof candidate.instanceOf === "function") {
		return candidate.instanceOf(HTMLElement) ? candidate : null;
	}
	return target instanceof HTMLElement ? candidate : null;
}

function collectModalBackgrounds(containerEl?: HTMLElement | null): HTMLElement[] {
	const found = new Set<HTMLElement>();

	const childBg = asHtmlElement(containerEl?.querySelector(".modal-bg") ?? null);
	if (childBg) {
		found.add(childBg);
	}

	for (const candidate of [containerEl?.previousElementSibling, containerEl?.nextElementSibling]) {
		const element = asHtmlElement(candidate);
		if (element?.classList.contains("modal-bg")) {
			found.add(element);
		}
	}

	if (typeof activeDocument !== "undefined") {
		const scoped = containerEl
			? Array.from(containerEl.querySelectorAll(".modal-bg"))
			: Array.from(activeDocument.querySelectorAll(".modal-bg"));
		for (const node of scoped) {
			const element = asHtmlElement(node);
			if (element) {
				found.add(element);
			}
		}
	}

	return Array.from(found);
}

function neutralizeModalBackground(modalBg: HTMLElement): void {
	modalBg.classList.add("weave-suggest-modal-bg--hidden");
	applyStyleProps(modalBg, {
		display: "none",
		opacity: "0",
		visibility: "hidden",
		"pointer-events": "none",
		"backdrop-filter": "none",
		"-webkit-backdrop-filter": "none",
		background: "transparent",
	});
}

/**
 * Hide Obsidian SuggestModal / FuzzySuggestModal backdrop so nested pickers
 * can sit over an existing popover without dimming it.
 *
 * Obsidian 常见结构是 modal-bg 作为 modal-container 的子节点；
 * 也兼容兄弟节点，以及靠 mod-dim 在容器自身上做压暗的情况。
 */
export function hideWeaveSuggestModalOverlay(containerEl?: HTMLElement | null): void {
	if (typeof activeDocument === "undefined") {
		return;
	}

	const backgrounds = collectModalBackgrounds(containerEl);
	for (const modalBg of backgrounds) {
		neutralizeModalBackground(modalBg);
	}

	if (!containerEl) {
		return;
	}

	containerEl.classList.add("weave-suggest-modal-container--overlayless");
	containerEl.classList.remove("mod-dim");
	applyStyleProps(containerEl, {
		background: "transparent",
		"backdrop-filter": "none",
		"-webkit-backdrop-filter": "none",
		"pointer-events": "none",
	});
}

/**
 * Without modal-bg, Obsidian no longer closes on outside click.
 * Bind a capture listener that closes the picker and stops the click from
 * also dismissing the parent popover in the same gesture.
 */
export function bindWeaveSuggestModalOutsideClose(modal: WeaveSuggestModalLike): () => void {
	if (typeof activeDocument === "undefined") {
		return () => {};
	}

	const handlePointerDown = (event: MouseEvent) => {
		const element = asHtmlElement(event.target);
		if (!element) return;

		if (modal.modalEl?.contains(element)) return;
		if (
			element.closest(".suggestion-container") ||
			element.closest(".menu") ||
			element.closest(".modal-container:not(.weave-suggest-modal-container--overlayless)")
		) {
			return;
		}

		event.preventDefault();
		event.stopPropagation();
		modal.close();
	};

	activeDocument.addEventListener("mousedown", handlePointerDown, true);
	return () => {
		activeDocument.removeEventListener("mousedown", handlePointerDown, true);
	};
}
