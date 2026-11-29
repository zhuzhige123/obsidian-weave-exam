import { Menu, Platform } from "obsidian";
import {
	addMenuRadioChoices,
	addMenuSubmenuGroup,
	addMenuToggle,
	showWeaveMenuAtPosition,
} from "../../utils/obsidian-menu";
import type { Card } from "../../data/types";
import type { ChoiceOptionOrder } from "../../utils/study/choiceOptionOrder";
import {
	isDesktopStudySessionDisplayModeSwitchEnabled,
	normalizeStudySessionDisplayMode,
	type StudySessionDisplayMode,
} from "../../types/study-view-host";
import { i18n } from "../../utils/i18n";
import { logger } from "../../utils/logger";
import { QUESTION_BANK_FAVORITE_TAG } from "../../utils/question-bank/question-bank-study-content";

export interface QuestionBankMenuConfig {
	card: Card;
	isEditing?: boolean;
	hasSourceFile: boolean;
	currentPriority: number;
	enableDirectDelete: boolean;
	showStatsBar?: boolean;
	questionOrder?: "sequential" | "random";
	choiceOptionOrder?: ChoiceOptionOrder;
	navColumnMode?: 1 | 3;
	showNavigator?: boolean;
	showStudyTimers?: boolean;
	showStudySectionLabels?: boolean;
	showImportanceIndicator?: boolean;
	studySessionDisplayMode?: StudySessionDisplayMode;
	disableCardEditing?: boolean;
}

export interface QuestionBankMenuCallbacks {
	onToggleEdit: () => void;
	onRemove: (skipConfirm?: boolean) => void;
	onDelete: (skipConfirm?: boolean) => void;
	onToggleFavorite: () => void;
	onChangePriority: (priority?: number) => void;
	onOpenDetailedView?: () => void;
	onOpenSourceBlock?: () => void;
	onToggleStatsBar?: () => void;
	onToggleNavigator?: () => void;
	onQuestionOrderChange?: (order: "sequential" | "random") => void;
	onChoiceOptionOrderChange?: (order: ChoiceOptionOrder) => void;
	onNavColumnModeChange?: (mode: 1 | 3) => void;
	onDirectDeleteToggle?: (enabled: boolean) => void;
	onStudyTimersToggle?: (enabled: boolean) => void;
	onStudySectionLabelsToggle?: (enabled: boolean) => void;
	onImportanceIndicatorToggle?: (enabled: boolean) => void;
	onStudySessionDisplayModeChange?: (mode: StudySessionDisplayMode) => void;
}

export class QuestionBankMenuBuilder {
	constructor(
		private config: QuestionBankMenuConfig,
		private callbacks: QuestionBankMenuCallbacks
	) {}

	populateMenu(menu: Menu): void {
		this.buildCardActionsSection(menu);
		menu.addSeparator();
		this.buildDisplaySection(menu);
		menu.addSeparator();
		this.buildMoreSection(menu);
	}

	showMenu(position: { x: number; y: number }): void {
		try {
			const menu = new Menu();
			this.populateMenu(menu);
			showWeaveMenuAtPosition(menu, position);
			logger.debug("[QuestionBankMenuBuilder] 菜单已显示");
		} catch (error) {
			logger.error("[QuestionBankMenuBuilder] 菜单构建失败:", error);
		}
	}

	private buildCardActionsSection(menu: Menu): void {
		menu.addItem((item) => {
			item.setTitle(i18n.t("study.menu.cardActions")).setDisabled(true);
		});

		// Markdown 考试：不提供编辑/移除/删除；收藏与优先级保留
		if (!this.config.disableCardEditing) {
			menu.addItem((item) => {
				item
					.setTitle(
						this.config.isEditing
							? i18n.t("toolbar.saveAndPreview")
							: i18n.t("study.menu.editCard")
					)
					.setIcon(this.config.isEditing ? "eye" : "edit")
					.onClick(() => {
						this.safeCallback(() => this.callbacks.onToggleEdit());
					});
			});

			menu.addItem((item) => {
				item
					.setTitle(i18n.t("study.questionBankUI.verticalToolbar.removeCard"))
					.setIcon("unlink")
					.onClick(() => {
						this.safeCallback(() => this.callbacks.onRemove(this.config.enableDirectDelete));
					});
			});

			menu.addItem((item) => {
				item
					.setTitle(i18n.t("toolbar.deleteCard"))
					.setIcon("trash")
					.onClick(() => {
						this.safeCallback(() => this.callbacks.onDelete(this.config.enableDirectDelete));
					});
			});
		}

		const isFavorited = this.config.card.tags?.includes(QUESTION_BANK_FAVORITE_TAG);
		menu.addItem((item) => {
			item
				.setTitle(
					isFavorited
						? i18n.t("study.questionBankUI.verticalToolbar.unfavorite")
						: i18n.t("study.questionBankUI.verticalToolbar.favoriteCard")
				)
				.setIcon(isFavorited ? "star-off" : "star")
				.onClick(() => {
					this.safeCallback(() => this.callbacks.onToggleFavorite());
				});
		});

		addMenuSubmenuGroup(
			menu,
			{ title: i18n.t("study.questionBankUI.verticalToolbar.setPriority"), icon: "flag" },
			(target) => {
				this.buildPrioritySubmenu(target);
			}
		);
	}

	private buildDisplaySection(menu: Menu): void {
		menu.addItem((item) => {
			item.setTitle(i18n.t("study.menu.displaySettings")).setDisabled(true);
		});

		if (
			this.callbacks.onStudySessionDisplayModeChange &&
			isDesktopStudySessionDisplayModeSwitchEnabled(Platform.isMobile)
		) {
			const currentMode = normalizeStudySessionDisplayMode(
				this.config.studySessionDisplayMode
			);
			addMenuSubmenuGroup(
				menu,
				{
					title: i18n.t("study.menu.settings.displayMode.label"),
					icon: "layout",
				},
				(target) => {
					addMenuRadioChoices(
						target,
						currentMode,
						[
							{ value: "tab", title: i18n.t("study.menu.settings.displayMode.tab") },
							{ value: "overlay", title: i18n.t("study.menu.settings.displayMode.overlay") },
							{ value: "modal", title: i18n.t("study.menu.settings.displayMode.modal") },
						],
						(value) => {
							this.safeCallback(() =>
								this.callbacks.onStudySessionDisplayModeChange?.(
									normalizeStudySessionDisplayMode(value)
								)
							);
						}
					);
				}
			);
		}

		if (this.callbacks.onToggleStatsBar) {
			addMenuToggle(menu, {
				title: i18n.t("study.questionBankUI.verticalToolbar.statsBar"),
				icon: "bar-chart-2",
				getChecked: () => Boolean(this.config.showStatsBar),
				onSetChecked: () => {
					this.safeCallback(() => this.callbacks.onToggleStatsBar?.());
				},
			});
		}

		if (this.callbacks.onToggleNavigator) {
			addMenuToggle(menu, {
				title: i18n.t("study.questionBankUI.verticalToolbar.navigatorBar"),
				icon: "list-ordered",
				getChecked: () => Boolean(this.config.showNavigator),
				onSetChecked: () => {
					this.safeCallback(() => this.callbacks.onToggleNavigator?.());
				},
			});
		}

		if (this.callbacks.onQuestionOrderChange) {
			addMenuSubmenuGroup(
				menu,
				{ title: i18n.t("study.questionBankUI.verticalToolbar.questionOrder"), icon: "shuffle" },
				(target) => {
					this.buildQuestionOrderSubmenu(target);
				}
			);
		}

		if (this.callbacks.onChoiceOptionOrderChange) {
			addMenuSubmenuGroup(
				menu,
				{ title: i18n.t("study.questionBankUI.verticalToolbar.optionOrder"), icon: "list-ordered" },
				(target) => {
					this.buildChoiceOptionOrderSubmenu(target);
				}
			);
		}

		if (this.callbacks.onNavColumnModeChange) {
			addMenuSubmenuGroup(
				menu,
				{ title: i18n.t("study.questionBankUI.verticalToolbar.navColumns"), icon: "layout-grid" },
				(target) => {
					this.buildNavColumnSubmenu(target);
				}
			);
		}

		if (this.callbacks.onStudyTimersToggle) {
			addMenuToggle(menu, {
				title: i18n.t("study.menu.settings.showStudyTimers"),
				icon: "timer",
				getChecked: () => this.config.showStudyTimers ?? true,
				onSetChecked: (enabled) => {
					this.safeCallback(() => this.callbacks.onStudyTimersToggle?.(enabled));
				},
			});
		}

		if (this.callbacks.onStudySectionLabelsToggle) {
			addMenuToggle(menu, {
				title: i18n.t("study.menu.settings.showStudySectionLabels"),
				icon: "tag",
				getChecked: () => this.config.showStudySectionLabels ?? true,
				onSetChecked: (enabled) => {
					this.safeCallback(() => this.callbacks.onStudySectionLabelsToggle?.(enabled));
				},
			});
		}

		if (this.callbacks.onImportanceIndicatorToggle) {
			addMenuToggle(menu, {
				title: i18n.t("study.menu.settings.showImportanceIndicator"),
				icon: "sticky-note",
				getChecked: () => this.config.showImportanceIndicator ?? true,
				onSetChecked: (enabled) => {
					this.safeCallback(() => this.callbacks.onImportanceIndicatorToggle?.(enabled));
				},
			});
		}
	}

	private buildMoreSection(menu: Menu): void {
		menu.addItem((item) => {
			item.setTitle(i18n.t("study.menu.more")).setDisabled(true);
		});

		if (!this.config.disableCardEditing && this.callbacks.onOpenDetailedView) {
			menu.addItem((item) => {
				item
					.setTitle(i18n.t("study.menu.cardDetails"))
					.setIcon("info")
					.onClick(() => {
						this.safeCallback(() => this.callbacks.onOpenDetailedView?.());
					});
			});
		}

		if (this.callbacks.onOpenSourceBlock) {
			menu.addItem((item) => {
				item
					.setTitle(i18n.t("study.menu.viewSourceText"))
					.setIcon("file-text")
					.setDisabled(!this.config.hasSourceFile)
					.onClick(() => {
						if (this.config.hasSourceFile) {
							this.safeCallback(() => this.callbacks.onOpenSourceBlock?.());
						}
					});
			});
		}
	}

	private buildPrioritySubmenu(menu: Menu): void {
		const levels: Array<{ value: number; title: string }> = [
			{ value: 1, title: i18n.t("study.questionBankUI.verticalToolbar.priorityLow") },
			{ value: 2, title: i18n.t("study.questionBankUI.verticalToolbar.priorityMedium") },
			{ value: 3, title: i18n.t("study.questionBankUI.verticalToolbar.priorityHigh") },
			{ value: 4, title: i18n.t("study.questionBankUI.verticalToolbar.priorityCritical") },
		];
		addMenuRadioChoices(menu, this.config.currentPriority, levels, (value) => {
			this.safeCallback(() => this.callbacks.onChangePriority(value));
		});
	}

	private buildQuestionOrderSubmenu(menu: Menu): void {
		addMenuRadioChoices(
			menu,
			this.config.questionOrder ?? "sequential",
			[
				{
					value: "sequential",
					title: i18n.t("study.questionBankUI.verticalToolbar.orderSequential"),
				},
				{ value: "random", title: i18n.t("study.questionBankUI.verticalToolbar.orderRandom") },
			],
			(value) => {
				this.safeCallback(() =>
					this.callbacks.onQuestionOrderChange?.(value as "sequential" | "random")
				);
			}
		);
	}

	private buildChoiceOptionOrderSubmenu(menu: Menu): void {
		addMenuRadioChoices(
			menu,
			this.config.choiceOptionOrder ?? "sequential",
			[
				{
					value: "sequential",
					title: i18n.t("study.questionBankUI.verticalToolbar.optionOrderSequential"),
				},
				{
					value: "random",
					title: i18n.t("study.questionBankUI.verticalToolbar.optionOrderRandom"),
				},
			],
			(value) => {
				this.safeCallback(() =>
					this.callbacks.onChoiceOptionOrderChange?.(value as ChoiceOptionOrder)
				);
			}
		);
	}

	private buildNavColumnSubmenu(menu: Menu): void {
		addMenuRadioChoices(
			menu,
			this.config.navColumnMode ?? 1,
			[
				{ value: 1, title: i18n.t("study.questionBankUI.verticalToolbar.navColumnsOne") },
				{ value: 3, title: i18n.t("study.questionBankUI.verticalToolbar.navColumnsThree") },
			],
			(value) => {
				this.safeCallback(() => this.callbacks.onNavColumnModeChange?.(value as 1 | 3));
			}
		);
	}

	private safeCallback(fn: () => void): void {
		try {
			fn();
		} catch (error) {
			logger.error("[QuestionBankMenuBuilder] callback failed:", error);
		}
	}
}
