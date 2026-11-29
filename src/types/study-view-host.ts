import type { Menu } from "obsidian";

/**
 * Study UI host contract shared by StudyView (tab) and StudySessionModalHost (floating).
 */
export interface StudyViewHost {
	close(options?: { force?: boolean }): void;
	updateDeckStats?(newCards: number, learningCards: number, reviewCards: number): void;
	setPopulatePaneMenuCallback?(callback: ((menu: Menu) => void) | null): void;
	setMobilePanelStateGetter?(
		getter: (() => { showProficiencyStats: boolean; statsExpanded: boolean }) | null
	): void;
	/** 传 `null` 表示卸载时清除回调 */
	setToggleStatsCallback?(callback: (() => void) | null): void;
	setToggleProficiencyStatsCallback?(callback: (() => void) | null): void;
	setSaveCallback?(callback: (() => Promise<void>) | null): void;
	updateEditMode?(isEdit: boolean): void;
}

export type StudySessionDisplayMode = "tab" | "overlay" | "modal";

/** 非标签页时的浮层形态：全屏浮层 vs 居中窗口模态 */
export type StudySessionFloatPresentation = "overlay" | "modal";

/** 产品默认：初次安装为模态窗；已保存的 tab/overlay/modal 原样保留。 */
export const DEFAULT_STUDY_SESSION_DISPLAY_MODE: StudySessionDisplayMode = "modal";

export function normalizeStudySessionDisplayMode(
	value: unknown
): StudySessionDisplayMode {
	if (value === "tab" || value === "overlay" || value === "modal") {
		return value;
	}
	return DEFAULT_STUDY_SESSION_DISPLAY_MODE;
}

export type ResolveStudySessionDisplayModeOptions = {
	/**
	 * 允许移动端使用浮层/模态。
	 * 默认 false：移动端始终走 Obsidian ItemView 标签页（由宿主负责状态栏/底栏安全区）。
	 * 仅桌面调试或显式实验可设 true；手机全屏 body 浮层无法可靠避开系统状态栏。
	 */
	allowFloatOnMobile?: boolean;
	/**
	 * 移动端启用浮层时的形态。手机屏不适配居中可缩放窗口，默认 overlay 全屏覆盖。
	 */
	mobileFloatPresentation?: StudySessionFloatPresentation;
};

/**
 * 实际生效的展示方式。
 * 默认：移动端始终标签页；桌面端尊重设置。
 */
export function resolveEffectiveStudySessionDisplayMode(
	value: unknown,
	isMobile: boolean,
	options?: ResolveStudySessionDisplayModeOptions
): StudySessionDisplayMode {
	if (isMobile) {
		if (options?.allowFloatOnMobile) {
			return options.mobileFloatPresentation ?? "overlay";
		}
		return "tab";
	}
	return normalizeStudySessionDisplayMode(value);
}

/**
 * 考试学习：与记忆学习一致——移动端强制独立标签页；桌面端尊重设置。
 * 不再在手机上强制 body 级全屏浮层（系统状态栏避让不可靠）。
 */
export function resolveEffectiveQuestionBankSessionDisplayMode(
	value: unknown,
	isMobile: boolean
): StudySessionDisplayMode {
	return resolveEffectiveStudySessionDisplayMode(value, isMobile);
}

export function resolveStudySessionFloatPresentation(
	mode: StudySessionDisplayMode
): StudySessionFloatPresentation | null {
	if (mode === "overlay" || mode === "modal") {
		return mode;
	}
	return null;
}

export function isDesktopStudySessionDisplayModeSwitchEnabled(isMobile: boolean): boolean {
	return !isMobile;
}

export type ActiveStudySessionDisplayModeInput = {
	hasTabHost: boolean;
	isFloatHostOpen: boolean;
	isMobile?: boolean;
	/** 与 resolveEffective 对齐：仅当移动端显式允许浮层时才如实反映浮层态 */
	allowFloatOnMobile?: boolean;
	/** 浮层宿主当前实际形态（overlay/modal）；有则优先用于选中态 */
	activeFloatPresentation?: StudySessionFloatPresentation | null;
};

/**
 * 当前界面实际所处的展示方式（标签页 / 浮层），用于菜单选中态与切换判断。
 * 与「设置里保存的默认值」不同：设置可能是模态窗，但当前会话仍可能是标签页打开。
 */
export function resolveActiveStudySessionDisplayMode(
	settingsMode: unknown,
	input: ActiveStudySessionDisplayModeInput
): StudySessionDisplayMode {
	const allowFloatOnMobile = input.allowFloatOnMobile === true;
	if (input.isMobile && !allowFloatOnMobile) {
		return "tab";
	}

	const settings = normalizeStudySessionDisplayMode(settingsMode);
	const { hasTabHost, isFloatHostOpen, activeFloatPresentation } = input;

	if (hasTabHost && !isFloatHostOpen) {
		return "tab";
	}

	if (isFloatHostOpen && !hasTabHost) {
		if (activeFloatPresentation === "overlay" || activeFloatPresentation === "modal") {
			return activeFloatPresentation;
		}
		return settings;
	}

	if (hasTabHost) {
		return "tab";
	}

	return settings;
}

