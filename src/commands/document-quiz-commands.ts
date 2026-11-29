import { MarkdownView, Notice, TFile, type WorkspaceLeaf } from "obsidian";
import type { WeavePlugin } from "../main";
import { runDocumentQuizFlow } from "../services/document-quiz/DocumentQuizFlow";
import { shouldShowDocumentQuizEntry } from "../services/document-quiz/DocumentQuizDetector";
import { ensureExamPremiumFeature, PREMIUM_FEATURES } from "../services/premium/exam-premium";
import { i18n } from "../utils/i18n";

/** 笔记标签页标题栏「···」更多选项菜单（Obsidian 官方 file-menu 来源） */
const DOC_QUIZ_FILE_MENU_SOURCE_MORE_OPTIONS = "more-options";

function ensureDocumentQuizAccess(plugin: WeavePlugin): boolean {
	return ensureExamPremiumFeature(plugin.app, PREMIUM_FEATURES.DOCUMENT_QUIZ);
}

export function registerDocumentQuizCommands(plugin: WeavePlugin): void {
	plugin.addCommand({
		id: "document-quiz-parse-and-test",
		name: i18n.t("documentQuiz.commands.parseAndTest"),
		icon: "clipboard-check",
		editorCheckCallback: (_checking, editor, view) => {
			if (!(view instanceof MarkdownView) || !view.file) {
				return false;
			}
			if (_checking) {
				return true;
			}
			if (!ensureDocumentQuizAccess(plugin)) {
				return true;
			}
			void runDocumentQuizFlow(plugin);
			return true;
		},
	});

	plugin.addCommand({
		id: "document-quiz-parse-selection",
		name: i18n.t("documentQuiz.commands.parseSelection"),
		icon: "scan-text",
		editorCheckCallback: (_checking, editor, view) => {
			if (!(view instanceof MarkdownView) || !view.file) {
				return false;
			}
			const selection = editor.getSelection()?.trim();
			if (!selection) {
				if (!_checking) {
					new Notice(i18n.t("documentQuiz.noSelection"));
				}
				return false;
			}
			if (_checking) {
				return true;
			}
			if (!ensureDocumentQuizAccess(plugin)) {
				return true;
			}
			void runDocumentQuizFlow(plugin, { selectionText: selection });
			return true;
		},
	});
}

export function registerDocumentQuizEditorMenu(plugin: WeavePlugin): void {
	plugin.registerEvent(
		plugin.app.workspace.on("editor-menu", (menu, editor, view) => {
			if (!(view instanceof MarkdownView) || !view.file) {
				return;
			}

			const content = editor.getValue();
			if (!shouldShowDocumentQuizEntry(content)) {
				return;
			}

			menu.addItem((item) => {
				item
					.setTitle(i18n.t("documentQuiz.commands.parseAndTest"))
					.setIcon("clipboard-check")
					.onClick(() => {
						if (!ensureDocumentQuizAccess(plugin)) {
							return;
						}
						void runDocumentQuizFlow(plugin);
					});
			});
		})
	);
}

function resolveMarkdownContentForFileMenu(file: TFile, leaf?: WorkspaceLeaf): string | undefined {
	if (!(leaf?.view instanceof MarkdownView) || leaf.view.file?.path !== file.path) {
		return undefined;
	}
	return leaf.view.editor.getValue();
}

/**
 * 在 Obsidian 原生笔记「···」更多选项菜单中提供「解析本页测验」入口。
 */
export function registerDocumentQuizFileMenu(plugin: WeavePlugin): void {
	plugin.registerEvent(
		plugin.app.workspace.on("file-menu", (menu, file, source, leaf) => {
			if (source !== DOC_QUIZ_FILE_MENU_SOURCE_MORE_OPTIONS) {
				return;
			}
			if (!(file instanceof TFile) || file.extension !== "md") {
				return;
			}

			const content = resolveMarkdownContentForFileMenu(file, leaf);
			if (content !== undefined && !shouldShowDocumentQuizEntry(content)) {
				return;
			}

			menu.addItem((item) => {
				item
					.setTitle(i18n.t("documentQuiz.commands.parseAndTest"))
					.setIcon("clipboard-check")
					.onClick(() => {
						if (!ensureDocumentQuizAccess(plugin)) {
							return;
						}
						void runDocumentQuizFlow(plugin);
					});
			});
		})
	);
}
