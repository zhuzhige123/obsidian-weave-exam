import { Modal, Notice, normalizePath, Setting, ToggleComponent } from "obsidian";
import type WeaveExamPlugin from "../main";
import {
	deleteSelectedQBankFiles,
	discoverQBankMigrationCandidates,
	migrateSelectedQBanksToMarkdown,
	type QBankMigrationCandidateInfo,
} from "../services/migration/qbank-to-md-migration";
import { showObsidianConfirm } from "../utils/obsidian-confirm";
import { configureWeaveObsidianModalLayout } from "../utils/obsidian-modal-layout";
import {
	applyWeaveModalAccentTitle,
	clearWeaveModalAccentTitle,
} from "./weave-modal-chrome";

const ACCENT = "blue" as const;

/**
 * Manual .qbank → Markdown migration: scan vault, select banks, confirm.
 * Also supports trashing selected old .qbank / .qbank.bak after migration.
 * Never runs automatically. Migrate path does not delete old files.
 */
export class QBankToMdMigrationModal extends Modal {
	private readonly plugin: WeaveExamPlugin;
	private candidates: QBankMigrationCandidateInfo[] = [];
	private readonly selected = new Set<string>();
	private scanning = false;
	private migrating = false;
	private deleting = false;
	private statusEl: HTMLElement | null = null;
	private listEl: HTMLElement | null = null;
	private selectedCountEl: HTMLElement | null = null;
	private confirmBtn: HTMLButtonElement | null = null;
	private deleteBtn: HTMLButtonElement | null = null;

	constructor(plugin: WeaveExamPlugin) {
		super(plugin.app);
		this.plugin = plugin;
	}

	onOpen(): void {
		this.setTitle("迁移考试题组");
		applyWeaveModalAccentTitle(this.titleEl, ACCENT);
		configureWeaveObsidianModalLayout(this, {
			modalClass: "weave-exam-qbank-migrate-modal",
			contentClass: "weave-exam-qbank-migrate-content",
		});
		void this.scanAndRender();
	}

	onClose(): void {
		clearWeaveModalAccentTitle(this.titleEl, ACCENT);
		this.contentEl.empty();
		this.statusEl = null;
		this.listEl = null;
		this.selectedCountEl = null;
		this.confirmBtn = null;
		this.deleteBtn = null;
	}

	private isBusy(): boolean {
		return this.scanning || this.migrating || this.deleting;
	}

	private async scanAndRender(): Promise<void> {
		if (this.scanning) return;
		this.scanning = true;
		this.contentEl.empty();
		this.statusEl = null;
		this.listEl = null;
		this.selectedCountEl = null;
		this.confirmBtn = null;
		this.deleteBtn = null;

		const body = this.contentEl.createDiv({ cls: "weave-exam-qbank-migrate-body" });

		body.createEl("p", {
			cls: "weave-exam-qbank-migrate-lead",
			text: "将库内 .qbank / .qbank.bak 转为 Markdown。勾选后二次确认才会写入；启动时不会自动迁移。",
		});

		const notice = body.createDiv({
			cls: "weave-exam-qbank-migrate-notice",
			attr: { role: "note" },
		});
		const noticeText = notice.createEl("p", { cls: "weave-exam-qbank-migrate-notice-text" });
		noticeText.createEl("strong", { text: "不会删除旧文件。" });
		noticeText.appendText(
			"迁移只写入新的 Markdown。请先核对内容，确认无误后再用下方「删除旧文件」清理，或自行删除。"
		);

		const outputFolder = normalizePath(
			this.plugin.settings.examMdOutputFolder || "weave/exam"
		);
		const field = body.createDiv({ cls: "weave-exam-qbank-migrate-field" });
		const fieldLabelRow = field.createDiv({ cls: "weave-exam-qbank-migrate-field-label-row" });
		fieldLabelRow.createEl("label", {
			cls: "weave-exam-qbank-migrate-field-label",
			text: "输出文件夹",
			attr: { for: "weave-exam-qbank-migrate-out" },
		});
		fieldLabelRow.createSpan({
			cls: "weave-exam-qbank-migrate-field-hint",
			text: "相对库根路径",
		});
		new Setting(field)
			.setClass("weave-exam-qbank-migrate-output-setting")
			.addText((text) => {
				text
					.setPlaceholder("Output folder path")
					.setValue(this.plugin.settings.examMdOutputFolder || "weave/exam")
					.inputEl.id = "weave-exam-qbank-migrate-out";
				text.inputEl.addClass("weave-exam-qbank-migrate-output-input");
				text.onChange((value) => {
					this.plugin.settings.examMdOutputFolder = value.trim() || "weave/exam";
					void this.plugin.saveSettings();
				});
			});
		field.createDiv({
			cls: "weave-exam-qbank-migrate-field-desc",
			text: `迁移结果写入：${outputFolder}`,
		});

		const listSection = body.createDiv({ cls: "weave-exam-qbank-migrate-list-section" });
		const toolbar = listSection.createDiv({ cls: "weave-exam-qbank-migrate-toolbar" });
		this.statusEl = toolbar.createDiv({
			cls: "weave-exam-qbank-migrate-status",
			text: "正在扫描…",
		});
		const tools = toolbar.createDiv({ cls: "weave-exam-qbank-migrate-tools" });
		const selectAllBtn = tools.createEl("button", {
			cls: "weave-exam-qbank-migrate-text-btn",
			text: "全选",
			attr: { type: "button" },
		});
		const clearBtn = tools.createEl("button", {
			cls: "weave-exam-qbank-migrate-text-btn is-muted",
			text: "全不选",
			attr: { type: "button" },
		});
		selectAllBtn.addEventListener("click", () => {
			if (this.isBusy()) return;
			for (const candidate of this.candidates) {
				this.selected.add(candidate.readPath);
			}
			this.renderList();
			this.syncActionState();
		});
		clearBtn.addEventListener("click", () => {
			if (this.isBusy()) return;
			this.selected.clear();
			this.renderList();
			this.syncActionState();
		});

		this.listEl = listSection.createDiv({
			cls: "weave-exam-qbank-migrate-list",
			attr: { role: "list" },
		});

		this.renderActions();

		try {
			this.candidates = await discoverQBankMigrationCandidates(this.plugin);
			this.selected.clear();
			for (const candidate of this.candidates) {
				this.selected.add(candidate.readPath);
			}
			this.renderList();
			if (this.statusEl) {
				if (this.candidates.length === 0) {
					this.statusEl.setText("未找到可迁移的 .qbank / .qbank.bak。");
				} else {
					this.statusEl.empty();
					this.statusEl.appendText("找到 ");
					this.statusEl.createEl("em", { text: String(this.candidates.length) });
					this.statusEl.appendText(" 个题组文件");
				}
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			if (this.statusEl) {
				this.statusEl.setText(`扫描失败：${message}`);
			}
			new Notice(`扫描失败：${message}`);
		} finally {
			this.scanning = false;
			this.syncActionState();
		}
	}

	private renderList(): void {
		if (!this.listEl) return;
		this.listEl.empty();

		if (this.candidates.length === 0) {
			this.listEl.createDiv({
				cls: "weave-exam-qbank-migrate-empty",
				text: "没有可操作的文件。",
			});
			return;
		}

		for (const candidate of this.candidates) {
			const checked = this.selected.has(candidate.readPath);
			const row = this.listEl.createDiv({
				cls: `weave-exam-qbank-migrate-row${checked ? "" : " is-off"}`,
				attr: { role: "listitem" },
			});

			const main = row.createDiv({ cls: "weave-exam-qbank-migrate-row-main" });
			main.createDiv({
				cls: "weave-exam-qbank-migrate-row-name",
				text: candidate.name,
			});
			const meta = main.createDiv({ cls: "weave-exam-qbank-migrate-row-meta" });
			meta.createSpan({
				cls: "weave-exam-qbank-migrate-chip",
				text: `${candidate.questionCount} 题`,
			});
			if (candidate.fromBackup) {
				meta.createSpan({
					cls: "weave-exam-qbank-migrate-chip is-bak",
					text: ".bak",
				});
			}
			meta.createSpan({
				cls: "weave-exam-qbank-migrate-row-path",
				text: candidate.readPath,
				attr: { title: candidate.readPath },
			});

			let toggle: ToggleComponent | null = null;
			const toggleHost = row.createDiv({ cls: "weave-exam-qbank-migrate-toggle-host" });
			new Setting(toggleHost)
				.setClass("weave-exam-qbank-migrate-toggle-setting")
				.addToggle((t) => {
					toggle = t;
					t.setValue(checked).onChange((value) => {
						if (value) {
							this.selected.add(candidate.readPath);
						} else {
							this.selected.delete(candidate.readPath);
						}
						row.toggleClass("is-off", !value);
						this.syncActionState();
					});
				});

			row.addEventListener("click", (event) => {
				if (this.isBusy()) return;
				const target = event.target as HTMLElement | null;
				if (target?.closest(".weave-exam-qbank-migrate-toggle-host")) return;
				const next = !this.selected.has(candidate.readPath);
				if (next) {
					this.selected.add(candidate.readPath);
				} else {
					this.selected.delete(candidate.readPath);
				}
				toggle?.setValue(next);
				row.toggleClass("is-off", !next);
				this.syncActionState();
			});
		}
	}

	private renderActions(): void {
		const footer = this.contentEl.createDiv({
			cls: "modal-button-container weave-exam-qbank-migrate-footer",
		});

		const left = footer.createDiv({ cls: "weave-exam-qbank-migrate-footer-left" });
		left.createEl("button", { text: "取消" }).addEventListener("click", () => {
			this.close();
		});
		const rescanBtn = left.createEl("button", { text: "重新扫描" });
		rescanBtn.addEventListener("click", () => {
			if (this.isBusy()) return;
			void this.scanAndRender();
		});

		const right = footer.createDiv({ cls: "weave-exam-qbank-migrate-footer-right" });
		this.selectedCountEl = right.createSpan({
			cls: "weave-exam-qbank-migrate-selected-hint",
			text: "已选 0",
		});

		this.deleteBtn = right.createEl("button", {
			cls: "mod-warning",
			text: "删除旧文件",
		});
		this.deleteBtn.addEventListener("click", () => {
			void this.confirmDelete(rescanBtn);
		});

		this.confirmBtn = right.createEl("button", {
			cls: "mod-cta",
			text: "确认迁移",
		});
		this.confirmBtn.addEventListener("click", () => {
			void this.confirmMigrate(rescanBtn);
		});
	}

	private syncActionState(): void {
		const count = this.selected.size;
		if (this.selectedCountEl) {
			this.selectedCountEl.setText(`已选 ${count}`);
		}
		const disabled = this.isBusy() || this.candidates.length === 0 || count === 0;
		if (this.confirmBtn) {
			this.confirmBtn.disabled = disabled || this.deleting;
		}
		if (this.deleteBtn) {
			this.deleteBtn.disabled = disabled || this.migrating;
		}
	}

	private getSelectedPaths(): string[] {
		return [...this.selected];
	}

	private async confirmMigrate(rescanBtn: HTMLButtonElement): Promise<void> {
		if (this.isBusy()) return;
		const selectedPaths = this.getSelectedPaths();
		if (selectedPaths.length === 0) {
			new Notice("请先勾选要迁移的题组");
			return;
		}

		const outputFolder = normalizePath(
			this.plugin.settings.examMdOutputFolder || "weave/exam"
		);
		const confirmed = await showObsidianConfirm(
			this.app,
			[
				`即将把 ${selectedPaths.length} 个题组文件迁移为 Markdown。`,
				`写入位置：${outputFolder}`,
				"",
				"本次不会删除或改名旧的 .qbank 文件。",
				"请在确认新文件内容无误后，再用「删除旧文件」或自行清理。",
			].join("\n"),
			{
				title: "确认迁移",
				confirmText: "开始迁移",
				cancelText: "取消",
				confirmClass: "mod-cta",
			}
		);
		if (!confirmed) {
			return;
		}

		this.migrating = true;
		this.syncActionState();
		if (this.confirmBtn) {
			this.confirmBtn.setText("迁移中…");
		}
		rescanBtn.disabled = true;

		try {
			const result = await migrateSelectedQBanksToMarkdown(this.plugin, selectedPaths);
			if (result.migrated > 0) {
				// Keep modal open so user can trash old files after verifying MD elsewhere.
				if (this.statusEl) {
					this.statusEl.setText(
						`已迁移 ${result.migrated} 个。可勾选旧文件后点「删除旧文件」。`
					);
				}
			} else if (this.statusEl) {
				this.statusEl.setText(
					result.errors[0] || "没有题组被迁移。可调整勾选后重试。"
				);
			}
		} finally {
			this.migrating = false;
			if (this.confirmBtn) {
				this.confirmBtn.setText("确认迁移");
			}
			rescanBtn.disabled = false;
			this.syncActionState();
		}
	}

	private async confirmDelete(rescanBtn: HTMLButtonElement): Promise<void> {
		if (this.isBusy()) return;
		const selectedPaths = this.getSelectedPaths();
		if (selectedPaths.length === 0) {
			new Notice("请先勾选要删除的旧题组文件");
			return;
		}

		const preview = selectedPaths
			.slice(0, 5)
			.map((path) => `· ${path}`)
			.join("\n");
		const more =
			selectedPaths.length > 5 ? `\n… 另有 ${selectedPaths.length - 5} 个文件` : "";

		const confirmed = await showObsidianConfirm(
			this.app,
			[
				`即将删除 ${selectedPaths.length} 个旧 .qbank / .qbank.bak 文件（移入回收站）。`,
				"不会删除已生成的 Markdown。",
				"",
				preview + more,
			].join("\n"),
			{
				title: "删除旧文件",
				confirmText: "删除",
				cancelText: "取消",
				confirmClass: "mod-warning",
			}
		);
		if (!confirmed) {
			return;
		}

		this.deleting = true;
		this.syncActionState();
		if (this.deleteBtn) {
			this.deleteBtn.setText("删除中…");
		}
		rescanBtn.disabled = true;

		try {
			const result = await deleteSelectedQBankFiles(this.plugin, selectedPaths);
			if (result.deleted > 0) {
				await this.scanAndRender();
				return;
			}
			if (this.statusEl) {
				this.statusEl.setText(result.errors[0] || "没有文件被删除。");
			}
		} finally {
			this.deleting = false;
			if (this.deleteBtn) {
				this.deleteBtn.setText("删除旧文件");
			}
			rescanBtn.disabled = false;
			this.syncActionState();
		}
	}
}

export function openQBankToMdMigrationModal(plugin: WeaveExamPlugin): void {
	new QBankToMdMigrationModal(plugin).open();
}
