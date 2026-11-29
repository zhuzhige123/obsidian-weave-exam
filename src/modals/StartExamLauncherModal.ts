import { Modal, Notice, Setting, TFile, normalizePath } from "obsidian";
import type WeaveExamPlugin from "../main";
import {
	canonicalizeExamSourceEntries,
	canonicalizeVaultPath,
	collectExamNotesFromSources,
	normalizeExamSourceEntries,
	type ExamSourceEntry,
} from "../services/exam/exam-source-index";
import { runDocumentQuizFlowForFile } from "../services/document-quiz/DocumentQuizFlow";
import { openMdExamCardManagement } from "../services/exam/open-md-exam-card-management";
import { ensureExamPremiumFeature, PREMIUM_FEATURES } from "../services/premium/exam-premium";
import { VaultFolderSuggestModal } from "./VaultFolderSuggestModal";
import { MarkdownFileSuggestModal } from "./MarkdownFileSuggestModal";
import {
	applyWeaveModalAccentTitle,
	clearWeaveModalAccentTitle,
} from "./weave-modal-chrome";
import { configureWeaveObsidianModalLayout } from "../utils/obsidian-modal-layout";
import { logger } from "../utils/logger";

const ACCENT = "green" as const;

/**
 * Secondary entry: pick folders & Markdown files → parse → configure → start exam.
 * Primary ribbon path opens card management (md 试题源) instead.
 */
export class StartExamLauncherModal extends Modal {
	private readonly plugin: WeaveExamPlugin;
	private sources: ExamSourceEntry[] = [];
	private listEl: HTMLElement | null = null;

	constructor(plugin: WeaveExamPlugin) {
		super(plugin.app);
		this.plugin = plugin;
		this.sources = canonicalizeExamSourceEntries(
			plugin.app,
			normalizeExamSourceEntries(plugin.settings.examSources)
		);
	}

	onOpen(): void {
		this.setTitle("解析并开始考试");
		applyWeaveModalAccentTitle(this.titleEl, ACCENT);
		configureWeaveObsidianModalLayout(this, {
			modalClass: "weave-exam-start-launcher-modal",
			contentClass: "weave-exam-start-launcher-content",
		});

		const { contentEl } = this;
		contentEl.empty();

		contentEl.createEl("p", {
			cls: "setting-item-description",
			text: "选择试卷文件夹或 Markdown 文件后可直接解析开考。日常浏览与选题请用「MD文件试题源」在卡片管理中操作。",
		});

		new Setting(contentEl)
			.setName("试卷范围")
			.setDesc("可多选；解析时会扫描其中含试题格式的笔记。")
			.addButton((btn) => {
				btn.setButtonText("添加文件夹").onClick(() => {
					void this.addFolder();
				});
			})
			.addButton((btn) => {
				btn.setButtonText("添加文件").onClick(() => {
					void this.addFile();
				});
			});

		this.listEl = contentEl.createDiv({ cls: "weave-exam-start-launcher-list" });
		this.renderSourceList();

		const actions = contentEl.createDiv({
			cls: "modal-button-container weave-exam-start-launcher-actions",
		});

		actions.createEl("button", { text: "取消" }).addEventListener("click", () => {
			this.close();
		});

		actions
			.createEl("button", { text: "在卡片管理中查看" })
			.addEventListener("click", () => {
				void this.openCardManagement();
			});

		const startBtn = actions.createEl("button", {
			cls: "mod-cta",
			text: "解析并开始",
		});
		startBtn.addEventListener("click", () => {
			void this.parseAndStart();
		});
	}

	onClose(): void {
		clearWeaveModalAccentTitle(this.titleEl, ACCENT);
		this.contentEl.empty();
		this.listEl = null;
	}

	private renderSourceList(): void {
		if (!this.listEl) {
			return;
		}
		this.listEl.empty();
		if (this.sources.length === 0) {
			this.listEl.createEl("p", {
				cls: "setting-item-description",
				text: "尚未选择范围。请添加文件夹或 Markdown 文件。",
			});
			return;
		}

		for (const source of this.sources) {
			const row = this.listEl.createDiv({ cls: "weave-exam-start-launcher-row" });
			row.createSpan({
				text: `${source.type === "folder" ? "文件夹" : "文件"}：${source.path}`,
			});
			row.createEl("button", { text: "移除", cls: "mod-warning" }).addEventListener(
				"click",
				() => {
					this.sources = this.sources.filter((entry) => entry.id !== source.id);
					this.renderSourceList();
				}
			);
		}
	}

	private async persistSourcesAsDefaults(): Promise<void> {
		this.sources = canonicalizeExamSourceEntries(this.app, this.sources);
		this.plugin.settings.examSources = this.sources;
		const primaryFolder = this.sources.find((entry) => entry.type === "folder");
		if (primaryFolder) {
			this.plugin.settings.examMdOutputFolder = primaryFolder.path;
		}
		await this.plugin.saveSettings();
	}

	private async addFolder(): Promise<void> {
		const folderPath = await new VaultFolderSuggestModal(this.app, {
			placeholder: "选择试卷文件夹…",
		}).openAndSelect();
		if (folderPath == null) {
			return;
		}
		const path =
			folderPath === "/" ? "/" : canonicalizeVaultPath(this.app, normalizePath(folderPath));
		const id = `folder:${path}`;
		if (this.sources.some((s) => s.id === id || s.path.toLowerCase() === path.toLowerCase())) {
			new Notice("该文件夹已在列表中");
			return;
		}
		this.sources = [
			...this.sources,
			{ id, type: "folder", path, includeSubfolders: true },
		];
		this.renderSourceList();
	}

	private async addFile(): Promise<void> {
		const file = await new MarkdownFileSuggestModal(this.app, {
			placeholder: "选择试卷 Markdown…",
		}).openAndSelect();
		if (!file) {
			return;
		}
		const path = canonicalizeVaultPath(this.app, normalizePath(file.path));
		const id = `file:${path}`;
		if (this.sources.some((s) => s.id === id || s.path.toLowerCase() === path.toLowerCase())) {
			new Notice("该文件已在列表中");
			return;
		}
		this.sources = [...this.sources, { id, type: "file", path }];
		this.renderSourceList();
	}

	private async openCardManagement(): Promise<void> {
		if (this.sources.length === 0) {
			new Notice("请先选择文件夹或文件");
			return;
		}
		await this.persistSourcesAsDefaults();
		this.close();
		await openMdExamCardManagement(this.app, { sources: this.sources });
	}

	private async parseAndStart(): Promise<void> {
		if (this.sources.length === 0) {
			new Notice("请先选择文件夹或文件");
			return;
		}

		await this.persistSourcesAsDefaults();

		const parsing = new Notice("正在解析试卷…", 0);
		let notes;
		try {
			notes = await collectExamNotesFromSources(this.app, this.sources);
		} catch (error) {
			parsing.hide();
			logger.error("[StartExam] collect notes failed:", error);
			new Notice("解析试卷失败");
			return;
		}
		parsing.hide();

		if (notes.length === 0) {
			new Notice(
				"所选范围在库中找不到对应文件夹/文件。请重新添加试卷范围（注意路径大小写，例如 Weave/Exam）。"
			);
			return;
		}

		const withQuestions = notes.filter((note) => note.questionHint);
		if (withQuestions.length === 0) {
			new Notice(
				"所选范围未解析到试题。请确认笔记含 weave-doc-quiz、`<->` 或选择题格式，或先迁移 .qbank。"
			);
			return;
		}

		let target: TFile | null = null;
		if (withQuestions.length === 1) {
			const only = withQuestions[0];
			if (!only) {
				return;
			}
			const abstract = this.app.vault.getAbstractFileByPath(only.path);
			target = abstract instanceof TFile ? abstract : null;
		} else {
			const files = withQuestions
				.map((note) => this.app.vault.getAbstractFileByPath(note.path))
				.filter((f): f is TFile => f instanceof TFile);
			target = await new MarkdownFileSuggestModal(this.app, {
				placeholder: "选择要开考的试卷笔记…",
				files,
				showPath: true,
			}).openAndSelect();
		}

		if (!target) {
			return;
		}

		this.close();
		await runDocumentQuizFlowForFile(this.plugin, target);
	}
}

export function openStartExamLauncher(plugin: WeaveExamPlugin): void {
	if (!ensureExamPremiumFeature(plugin.app, PREMIUM_FEATURES.DOCUMENT_QUIZ)) {
		return;
	}
	new StartExamLauncherModal(plugin).open();
}
