/**
 * Minimal Obsidian ambient helpers for this package.
 * Prefer official `obsidian` typings; avoid broad API re-declarations.
 */
import type { Menu, TFile } from "obsidian";

declare global {
	interface Window {
		/** Available in the Obsidian desktop/mobile host. */
		Notice: typeof import("obsidian").Notice;
	}
}

/** Keyboard event with Obsidian modifier metadata when present. */
export interface ObsidianKeyboardEvent extends KeyboardEvent {
	isModifier: boolean;
}

/** File context-menu event payload. */
export interface FileMenuEvent {
	file: TFile;
	menu: Menu;
}

export {};
