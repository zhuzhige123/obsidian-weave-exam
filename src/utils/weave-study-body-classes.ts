/**
 * 移动端学习/编辑会话在 document.body 上挂的标记类。
 * 集中管理，避免 StudyInterface / QuestionBankStudyInterface 各自 toggle 不同步。
 *
 * `activeDocument` 是 Obsidian 运行时全局（popout 窗口安全），不是 `obsidian` 模块导出。
 *
 * 引用计数：标签页 remount 时旧实例 onDestroy 可能晚于新实例 onMount；
 * 若无计数，旧清理会清掉新会话的 `weave-study-active`，新建卡片悬浮钮
 *（z-index --weave-z-top≈10000）会重新盖住题干/选项并抢走触控。
 */

import { Platform } from "obsidian";

function getBody(): HTMLElement | null {
	try {
		if (typeof activeDocument !== "undefined" && activeDocument?.body) {
			return activeDocument.body;
		}
	} catch {
		/* no-op */
	}
	return null;
}

/**
 * 与 isWeaveMobileLayout 对齐：Platform.isMobile 或 body.is-mobile / is-phone。
 * 仅看 body 类会在部分机型/时序下漏判，导致 weave-study-active 从未挂上。
 */
export function isWeaveMobileDevice(): boolean {
	if (Platform.isMobile) {
		return true;
	}
	const body = getBody();
	if (!body) {
		return false;
	}
	return body.classList.contains("is-mobile") || body.classList.contains("is-phone");
}

let studyActiveCount = 0;
let editActiveCount = 0;

function syncStudyActiveClass(body: HTMLElement): void {
	body.classList.toggle("weave-study-active", studyActiveCount > 0);
}

function syncEditActiveClass(body: HTMLElement): void {
	body.classList.toggle("weave-edit-active", editActiveCount > 0);
}

/** 学习会话进行中（含预览与编辑） */
export function setWeaveStudyActive(active: boolean): void {
	const body = getBody();
	if (!body || !isWeaveMobileDevice()) {
		return;
	}
	if (active) {
		studyActiveCount += 1;
	} else {
		studyActiveCount = Math.max(0, studyActiveCount - 1);
	}
	syncStudyActiveClass(body);
}

/** 卡片编辑进行中：配合 study-view-layout 与 obsidian-mobile 隐藏插件内顶栏 */
export function setWeaveEditActive(active: boolean): void {
	const body = getBody();
	if (!body || !isWeaveMobileDevice()) {
		return;
	}
	if (active) {
		editActiveCount += 1;
	} else {
		editActiveCount = Math.max(0, editActiveCount - 1);
	}
	syncEditActiveClass(body);
}

/** 强制清空（测试 / 紧急恢复）；正常卸载请用 setWeaveStudyActive(false) */
export function clearWeaveStudyBodyClasses(): void {
	studyActiveCount = 0;
	editActiveCount = 0;
	const body = getBody();
	if (!body) {
		return;
	}
	body.classList.remove("weave-study-active", "weave-edit-active");
}
