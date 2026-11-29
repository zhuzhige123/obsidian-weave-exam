import { Notice } from "obsidian";

/**
 * 轻量提示：走 Obsidian 原生 Notice，不加 emoji/符号前缀。
 * `type` 保留以兼容现有调用方，暂不改变展示样式。
 */
export function showNotification(
	message: string,
	_type: "success" | "error" | "info" | "warning" = "info"
) {
	new Notice(String(message || "").trim(), 3000);
}
