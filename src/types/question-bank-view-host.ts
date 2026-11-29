import type { Menu } from "obsidian";

/**
 * 官方 view-header 中的考试倒计时状态。
 * 仅标签页宿主（QuestionBankView）能真正挂载；浮层宿主应返回 false。
 */
export type ExamCountdownHeaderState = {
	remainingMs: number;
	isPaused: boolean;
	/** 是否显示（有时限且处于考试答题态） */
	visible: boolean;
	onTogglePause?: () => void;
};

/**
 * 考试学习 UI 宿主契约，由 QuestionBankView（标签页）与 QuestionBankSessionModalHost（浮层）共享。
 */
export interface QuestionBankViewHost {
	close(options?: { force?: boolean }): void;
	/**
	 * 领取本轮移动端宿主回调所有权。卸载时须带同一 token 清理，
	 * 避免标签页 remount 时旧实例 onDestroy 把新实例的菜单回调清成 null。
	 */
	claimMobileHostRegistration?(): number;
	setPopulatePaneMenuCallback?(callback: ((menu: Menu) => void) | null, ownerToken?: number): void;
	setMobilePanelStateGetter?(
		getter: (() => { showStatsBar: boolean; showNavigator: boolean }) | null,
		ownerToken?: number
	): void;
	setToggleStatsBarCallback?(callback: (() => void) | null, ownerToken?: number): void;
	setToggleNavigatorCallback?(callback: (() => void) | null, ownerToken?: number): void;
	setSaveCallback?(callback: (() => Promise<void>) | null, ownerToken?: number): void;
	/** 同步编辑态到宿主顶栏；ownerToken 用于 remount 时忽略旧实例清理 */
	updateEditMode?(isEdit: boolean, ownerToken?: number): void;
	setExamTimerControls?(
		controls: { pause: () => void; resume: () => void } | null,
		ownerToken?: number
	): void;
	/**
	 * 将倒计时挂到 Obsidian 官方顶部功能栏（view-actions）。
	 * 由学习界面命令式推送（勿经 Svelte $effect 驱动），ownerToken 防止旧实例 onDestroy 清掉新实例芯片。
	 * @returns true 表示已由官方顶栏托管，插件内 Header 应隐藏倒计时以免重复。
	 */
	setExamCountdownState?(state: ExamCountdownHeaderState | null, ownerToken?: number): boolean;
}
