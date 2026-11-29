/**
 * Minimal settings-related types used by weave-exam study UI.
 */

/** 学习 / 考试界面视图偏好 */
export interface StudyInterfaceViewPreferences {
	showSidebar: boolean;
	sidebarCompactModeSetting: "auto" | "fixed";
	statsCollapsed: boolean;
	cardOrder: "sequential" | "random";
	choiceOptionOrder: "sequential" | "random";
	sidebarPosition: "right" | "bottom";
	/** 考试界面是否显示重要程度贴纸；优先级 1 始终不显示贴纸 */
	showImportanceIndicator: boolean;
}
