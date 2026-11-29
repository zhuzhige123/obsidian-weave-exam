export type WeaveModalAccentColor =
	| "blue"
	| "green"
	| "purple"
	| "orange"
	| "cyan"
	| "pink"
	| "red";

export function applyWeaveModalAccentTitle(
	titleEl: HTMLElement,
	accent: WeaveModalAccentColor
): void {
	titleEl.addClass("weave-with-accent-bar", `weave-accent-${accent}`);
}

export function clearWeaveModalAccentTitle(
	titleEl: HTMLElement,
	accent: WeaveModalAccentColor
): void {
	titleEl.removeClass("weave-with-accent-bar", `weave-accent-${accent}`);
}
