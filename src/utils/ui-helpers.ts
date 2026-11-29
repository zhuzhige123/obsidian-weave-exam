import type { WeaveTimerHandle } from "../types/timer-handle.js";
import { cloneSerializable } from "./clone-serializable";
/**
 * UI辅助工具函数
 * 包含各种UI相关的帮助函数
 */

/**
 * 获取Obsidian主题颜色变量
 * 从CSS变量中提取当前主题的颜色值
 * @returns 主题颜色对象
 */
export function getObsidianThemeColors() {
	const style = getComputedStyle(activeDocument.body);

	return {
		// 背景色
		backgroundPrimary: style.getPropertyValue("--background-primary").trim() || "#ffffff",
		backgroundSecondary: style.getPropertyValue("--background-secondary").trim() || "#f5f5f5",
		backgroundModifierBorder:
			style.getPropertyValue("--background-modifier-border").trim() || "#e0e0e0",
		backgroundModifierBorderHover:
			style.getPropertyValue("--background-modifier-border-hover").trim() || "#d0d0d0",
		backgroundModifierBorderFocus:
			style.getPropertyValue("--background-modifier-border-focus").trim() || "#4a9eff",
		backgroundModifierHover:
			style.getPropertyValue("--background-modifier-hover").trim() || "#f0f0f0",

		// 文本色
		textNormal: style.getPropertyValue("--text-normal").trim() || "#2e3338",
		textMuted: style.getPropertyValue("--text-muted").trim() || "#888888",
		textFaint: style.getPropertyValue("--text-faint").trim() || "#999999",

		// 交互色
		interactiveAccent: style.getPropertyValue("--interactive-accent").trim() || "#7c3aed",
		interactiveAccentHover:
			style.getPropertyValue("--interactive-accent-hover").trim() || "#6d28d9",

		// 状态色
		textSuccess: style.getPropertyValue("--text-success").trim() || "#22c55e",
		textWarning: style.getPropertyValue("--text-warning").trim() || "#f59e0b",
		textError: style.getPropertyValue("--text-error").trim() || "#ef4444",

		// 标签色
		tagBlueBg: style.getPropertyValue("--tag-blue-bg").trim() || "#dbeafe",
		tagBlueText: style.getPropertyValue("--tag-blue-text").trim() || "#1e3a8a",
		tagBlueBorder: style.getPropertyValue("--tag-blue-border").trim() || "#60a5fa",

		tagPurpleBg: style.getPropertyValue("--tag-purple-bg").trim() || "#f3e8ff",
		tagPurpleText: style.getPropertyValue("--tag-purple-text").trim() || "#581c87",
		tagPurpleBorder: style.getPropertyValue("--tag-purple-border").trim() || "#a78bfa",

		tagPinkBg: style.getPropertyValue("--tag-pink-bg").trim() || "#fce7f3",
		tagPinkText: style.getPropertyValue("--tag-pink-text").trim() || "#831843",
		tagPinkBorder: style.getPropertyValue("--tag-pink-border").trim() || "#f472b6",

		tagRedBg: style.getPropertyValue("--tag-red-bg").trim() || "#fee2e2",
		tagRedText: style.getPropertyValue("--tag-red-text").trim() || "#7f1d1d",
		tagRedBorder: style.getPropertyValue("--tag-red-border").trim() || "#f87171",

		tagOrangeBg: style.getPropertyValue("--tag-orange-bg").trim() || "#ffedd5",
		tagOrangeText: style.getPropertyValue("--tag-orange-text").trim() || "#7c2d12",
		tagOrangeBorder: style.getPropertyValue("--tag-orange-border").trim() || "#fb923c",

		tagGreenBg: style.getPropertyValue("--tag-green-bg").trim() || "#dcfce7",
		tagGreenText: style.getPropertyValue("--tag-green-text").trim() || "#14532d",
		tagGreenBorder: style.getPropertyValue("--tag-green-border").trim() || "#4ade80",

		tagCyanBg: style.getPropertyValue("--tag-cyan-bg").trim() || "#cffafe",
		tagCyanText: style.getPropertyValue("--tag-cyan-text").trim() || "#164e63",
		tagCyanBorder: style.getPropertyValue("--tag-cyan-border").trim() || "#22d3ee",

		tagGrayBg: style.getPropertyValue("--tag-gray-bg").trim() || "#f3f4f6",
		tagGrayText: style.getPropertyValue("--tag-gray-text").trim() || "#1f2937",
		tagGrayBorder: style.getPropertyValue("--tag-gray-border").trim() || "#9ca3af",
	};
}

/**
 * 根据标签名称获取标签颜色类别
 * @param tag 标签名称
 * @returns 颜色类别
 */
export function getTagColor(tag: string): string {
	const hash = tag.split("").reduce((acc, char) => {
		return char.charCodeAt(0) + ((acc << 5) - acc);
	}, 0);

	const colors = ["blue", "purple", "pink", "red", "orange", "green", "cyan", "yellow"];
	return colors[Math.abs(hash) % colors.length];
}

type ComfortableTagTone = {
	bg: string;
	text: string;
	border: string;
};

/** 浅色主题：柔和粉彩色底 + 清晰字色（不依赖可能为空的 --color-*） */
const COMFORTABLE_TAG_TONES_LIGHT: ComfortableTagTone[] = [
	{ bg: "rgba(59, 130, 246, 0.16)", text: "#1d4ed8", border: "rgba(59, 130, 246, 0.34)" },
	{ bg: "rgba(168, 85, 247, 0.16)", text: "#7e22ce", border: "rgba(168, 85, 247, 0.34)" },
	{ bg: "rgba(236, 72, 153, 0.16)", text: "#be185d", border: "rgba(236, 72, 153, 0.34)" },
	{ bg: "rgba(239, 68, 68, 0.15)", text: "#b91c1c", border: "rgba(239, 68, 68, 0.34)" },
	{ bg: "rgba(245, 158, 11, 0.18)", text: "#b45309", border: "rgba(245, 158, 11, 0.36)" },
	{ bg: "rgba(34, 197, 94, 0.16)", text: "#15803d", border: "rgba(34, 197, 94, 0.34)" },
	{ bg: "rgba(6, 182, 212, 0.16)", text: "#0e7490", border: "rgba(6, 182, 212, 0.34)" },
	{ bg: "rgba(234, 179, 8, 0.2)", text: "#a16207", border: "rgba(234, 179, 8, 0.38)" },
];

/** 深色主题：半透明色底 + 浅色字 */
const COMFORTABLE_TAG_TONES_DARK: ComfortableTagTone[] = [
	{ bg: "rgba(59, 130, 246, 0.28)", text: "#93c5fd", border: "rgba(59, 130, 246, 0.48)" },
	{ bg: "rgba(168, 85, 247, 0.28)", text: "#d8b4fe", border: "rgba(168, 85, 247, 0.48)" },
	{ bg: "rgba(236, 72, 153, 0.28)", text: "#f9a8d4", border: "rgba(236, 72, 153, 0.48)" },
	{ bg: "rgba(239, 68, 68, 0.28)", text: "#fca5a5", border: "rgba(239, 68, 68, 0.48)" },
	{ bg: "rgba(245, 158, 11, 0.28)", text: "#fcd34d", border: "rgba(245, 158, 11, 0.48)" },
	{ bg: "rgba(34, 197, 94, 0.28)", text: "#86efac", border: "rgba(34, 197, 94, 0.48)" },
	{ bg: "rgba(6, 182, 212, 0.28)", text: "#67e8f9", border: "rgba(6, 182, 212, 0.48)" },
	{ bg: "rgba(234, 179, 8, 0.28)", text: "#fde68a", border: "rgba(234, 179, 8, 0.48)" },
];

function getComfortableTagTone(tag: string): ComfortableTagTone {
	const hash = tag.split("").reduce((acc, char) => {
		return char.charCodeAt(0) + ((acc << 5) - acc);
	}, 0);
	const isDark = activeDocument.body.classList.contains("theme-dark");
	const tones = isDark ? COMFORTABLE_TAG_TONES_DARK : COMFORTABLE_TAG_TONES_LIGHT;
	return tones[Math.abs(hash) % tones.length];
}

/**
 * 牌组编辑模态窗标签内联样式。
 * 直接写 background/color/border（与 TagsCell 同款），不用 CSS 变量、也不用 !important：
 * 可用标签用 span 而非 button，避免 Obsidian 主题的 button 规则盖掉颜色。
 */
export function getComfortableTagChipStyle(tag: string): string {
	const tone = getComfortableTagTone(tag);
	return `background:${tone.bg};color:${tone.text};border-color:${tone.border};`;
}

/**
 * 截断文本
 * @param text 文本
 * @param maxLength 最大长度
 * @returns 截断后的文本
 */
export function truncateText(text: string, maxLength: number): string {
	if (text.length <= maxLength) return text;
	return `${text.substring(0, maxLength)}...`;
}

/**
 * 获取文件名（不含路径）
 * @param filePath 文件路径
 * @returns 文件名
 */
export function getFileName(filePath: string): string {
	const parts = filePath.split(/[/\\]/);
	return parts[parts.length - 1];
}

/**
 * 格式化文件大小
 * @param bytes 字节数
 * @returns 格式化的文件大小
 */
export function formatFileSize(bytes: number): string {
	if (bytes === 0) return "0 B";
	const k = 1024;
	const sizes = ["B", "KB", "MB", "GB"];
	const i = Math.floor(Math.log(bytes) / Math.log(k));
	return `${(bytes / k ** i).toFixed(2)} ${sizes[i]}`;
}

/**
 * 防抖函数
 * @param func 要执行的函数
 * @param wait 等待时间（毫秒）
 * @returns 防抖后的函数
 */
export function debounce<T extends (...args: unknown[]) => unknown>(
	func: T,
	wait: number
): (...args: Parameters<T>) => void {
	let timeout: WeaveTimerHandle | null = null;

	return function (this: unknown, ...args: Parameters<T>) {
		if (timeout) window.clearTimeout(timeout);

		timeout = window.setTimeout(() => {
			func.apply(this, args);
		}, wait);
	};
}

/**
 * 节流函数
 * @param func 要执行的函数
 * @param limit 时间限制（毫秒）
 * @returns 节流后的函数
 */
export function throttle<T extends (...args: unknown[]) => unknown>(
	func: T,
	limit: number
): (...args: Parameters<T>) => void {
	let inThrottle = false;

	return function (this: unknown, ...args: Parameters<T>) {
		if (!inThrottle) {
			func.apply(this, args);
			inThrottle = true;

			window.setTimeout(() => {
				inThrottle = false;
			}, limit);
		}
	};
}

/**
 * 生成唯一ID
 * @param prefix 前缀
 * @returns 唯一ID
 */
export function generateUniqueId(prefix = "id"): string {
	return `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * 深度克隆对象（兼容 Svelte $state Proxy 等不可 structuredClone 的值）
 * @param obj 要克隆的对象
 * @returns 克隆后的对象
 */
export function deepClone<T>(obj: T): T {
	return cloneSerializable(obj);
}

/**
 * 检查是否为暗色主题
 * @returns 是否为暗色主题
 */
export function isDarkTheme(): boolean {
	return activeDocument.body.classList.contains("theme-dark");
}

/**
 * 获取对比色
 * @param hexColor 十六进制颜色值
 * @returns 对比色（黑色或白色）
 */
export function getContrastColor(hexColor: string): string {
	// 移除 # 符号
	const hex = hexColor.replace("#", "");

	// 转换为RGB
	const r = parseInt(hex.substring(0, 2), 16);
	const g = parseInt(hex.substring(2, 4), 16);
	const b = parseInt(hex.substring(4, 6), 16);

	// 计算亮度
	const brightness = (r * 299 + g * 587 + b * 114) / 1000;

	// 返回黑色或白色
	return brightness > 128 ? "#000000" : "#ffffff";
}

/**
 * 将RGB颜色转换为十六进制
 * @param r 红色值
 * @param g 绿色值
 * @param b 蓝色值
 * @returns 十六进制颜色值
 */
export function rgbToHex(r: number, g: number, b: number): string {
	return `#${[r, g, b]
		.map((_x) => {
			const hex = _x.toString(16);
			return hex.length === 1 ? `0${hex}` : hex;
		})
		.join("")}`;
}

/**
 * 解析RGB字符串
 * @param rgb RGB字符串，如 "rgb(255, 255, 255)"
 * @returns RGB值数组
 */
export function parseRgbString(rgb: string): [number, number, number] | null {
	const match = rgb.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
	if (!match) return null;
	return [parseInt(match[1]), parseInt(match[2]), parseInt(match[3])];
}
