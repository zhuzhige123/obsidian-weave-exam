import { Modal, Notice, Setting, normalizePath } from "obsidian";
import type WeaveExamPlugin from "../main";
import {
	canonicalizeExamSourceEntries,
	canonicalizeVaultPath,
	normalizeExamSourceEntries,
	type ExamSourceEntry,
} from "../services/exam/exam-source-index";
import { VaultFolderSuggestModal } from "./VaultFolderSuggestModal";
import { MarkdownFileSuggestModal } from "./MarkdownFileSuggestModal";
import {
	applyWeaveModalAccentTitle,
	clearWeaveModalAccentTitle,
} from "./weave-modal-chrome";
import { configureWeaveObsidianModalLayout } from "../utils/obsidian-modal-layout";

const ACCENT = "purple" as const;

export interface ExamSourcePickerModalOptions {
	initialSources?: ExamSourceEntry[];
	onConfirm: (sources: ExamSourceEntry[]) => void;
	onCancel?: () => void;
}

/**
 * Multi-select folders/files as md exam question sources (no start-exam).
 */
export class ExamSourcePickerModal extends Modal {
	private readonly plugin: WeaveExamPlugin;
	private readonly options: ExamSourcePickerModalOptions;
	private sources: ExamSourceEntry[] = [];
	private listEl: HTMLElement | null = null;
	private confirmed = false;

	constructor(plugin: WeaveExamPlugin, options: ExamSourcePickerModalOptions) {
		super(plugin.app);
		this.plugin = plugin;
		this.options = options;
		this.sources = canonicalizeExamSourceEntries(
			plugin.app,
			normalizeExamSourceEntries(options.initialSources ?? plugin.settings.examSources)
		);
	}

	onOpen(): void {
		this.setTitle("选择 md 试题源");
		applyWeaveModalAccentTitle(this.titleEl, ACCENT);
		configureWeaveObsidianModalLayout(this, {
			modalClass: "weave-exam-source-picker-modal",
			contentClass: "weave-exam-source-picker-content",
		});

		const { contentEl } = this;
		contentEl.empty();

		contentEl.createEl("p", {
			cls: "setting-item-description",
			text: "可多选文件夹或 Markdown 文件。确认后将解析其中的试题，并在卡片管理中展示。",
		});

		new Setting(contentEl)
			.setName("试题范围")
			.setDesc("解析时会扫描含试题格式的笔记。")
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

		this.listEl = contentEl.createDiv({ cls: "weave-exam-source-picker-list" });
		this.renderSourceList();

		const actions = contentEl.createDiv({
			cls: "modal-button-container weave-exam-source-picker-actions",
		});

		actions.createEl("button", { text: "取消" }).addEventListener("click", () => {
			this.close();
		});

		const confirmBtn = actions.createEl("button", {
			cls: "mod-cta",
			text: "确认并解析",
		});
		confirmBtn.addEventListener("click", () => {
			if (this.sources.length === 0) {
				new Notice("请先选择文件夹或文件");
				return;
			}
			this.confirmed = true;
			this.options.onConfirm(
				canonicalizeExamSourceEntries(this.app, this.sources)
			);
			this.close();
		});
	}

	onClose(): void {
		clearWeaveModalAccentTitle(this.titleEl, ACCENT);
		this.contentEl.empty();
		this.listEl = null;
		if (!this.confirmed) {
			this.options.onCancel?.();
		}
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
			const row = this.listEl.createDiv({ cls: "weave-exam-source-picker-row" });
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

	private async addFolder(): Promise<void> {
		const folderPath = await new VaultFolderSuggestModal(this.app, {
			placeholder: "选择试题文件夹…",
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
			placeholder: "选择试题 Markdown…",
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
}
