import { App, Modal } from "obsidian";
import type {
	DocumentQuizDifficultyLabel,
	DocumentQuizItem,
	DocumentQuizItemStatus,
	DocumentQuizMasteryLabel,
	DocumentQuizParseSummary,
	DocumentQuizQuestionKind,
} from "../../types/document-quiz-types";
import { i18n } from "../../utils/i18n";
import {
	applyWeaveModalAccentTitle,
	clearWeaveModalAccentTitle,
} from "../weave-modal-chrome";
import type { DocumentQuizStructureIssue } from "../../services/document-quiz/document-quiz-structure-health";

export interface DocumentQuizPreviewModalOptions {
	items: DocumentQuizItem[];
	summary: DocumentQuizParseSummary;
	structureIssues?: DocumentQuizStructureIssue[];
	onConfirm: (selected: DocumentQuizItem[]) => void;
	onCancel?: () => void;
}

interface ResultFilters {
	kind: "all" | DocumentQuizQuestionKind;
	difficulty: "all" | DocumentQuizDifficultyLabel;
	mastery: "all" | DocumentQuizMasteryLabel;
	status: "all" | DocumentQuizItemStatus;
}

const PREVIEW_MODAL_ACCENT = "purple" as const;
const ROW_INDEX_ATTR = "data-quiz-index";

export class DocumentQuizPreviewModal extends Modal {
	private selectedIndices = new Set<number>();
	private filters: ResultFilters = {
		kind: "all",
		difficulty: "all",
		mastery: "all",
		status: "all",
	};
	private confirmBtn: HTMLButtonElement | null = null;
	private listEl: HTMLElement | null = null;
	private kpiSelectedEl: HTMLElement | null = null;
	private readonly options: DocumentQuizPreviewModalOptions;

	constructor(app: App, options: DocumentQuizPreviewModalOptions) {
		super(app);
		this.options = options;
		for (const item of options.items) {
			if (item.status !== "error") {
				this.selectedIndices.add(item.index);
			}
		}
	}

	onOpen(): void {
		const { contentEl, modalEl } = this;
		contentEl.empty();
		contentEl.addClass("weave-document-quiz-result-modal");
		modalEl.addClass("weave-document-quiz-result-modal-shell");

		this.setTitle(i18n.t("documentQuiz.result.title"));
		applyWeaveModalAccentTitle(this.titleEl, PREVIEW_MODAL_ACCENT);

		this.renderStructureNotice(contentEl);
		this.renderKpiStrip(contentEl);
		this.renderFilterToolbar(contentEl);

		this.listEl = contentEl.createDiv({ cls: "weave-document-quiz-result-list" });
		this.renderList();

		const actions = contentEl.createDiv({
			cls: "modal-button-container weave-document-quiz-result-actions",
		});
		const cancelBtn = actions.createEl("button", {
			cls: "weave-document-quiz-result-cancel",
			text: i18n.t("common.cancel"),
		});
		cancelBtn.addEventListener("click", () => {
			this.options.onCancel?.();
			this.close();
		});

		this.confirmBtn = actions.createEl("button", {
			cls: "mod-cta weave-document-quiz-result-confirm",
		});
		this.confirmBtn.addEventListener("click", () => {
			const selected = this.options.items.filter((item) =>
				this.selectedIndices.has(item.index)
			);
			if (selected.length === 0) {
				return;
			}
			this.options.onConfirm(selected);
			this.close();
		});
		this.updateSelectionUi();
	}

	onClose(): void {
		this.contentEl.empty();
		this.contentEl.removeClass("weave-document-quiz-result-modal");
		this.modalEl.removeClass("weave-document-quiz-result-modal-shell");
		clearWeaveModalAccentTitle(this.titleEl, PREVIEW_MODAL_ACCENT);
		this.confirmBtn = null;
		this.listEl = null;
		this.kpiSelectedEl = null;
	}

	private renderKpiStrip(container: HTMLElement): void {
		const { summary } = this.options;
		const strip = container.createDiv({ cls: "weave-document-quiz-result-kpis" });

		this.renderKpiCard(
			strip,
			i18n.t("documentQuiz.result.kpi.total"),
			String(summary.typeCounts.total),
			"is-total"
		);
		this.kpiSelectedEl = this.renderKpiCard(
			strip,
			i18n.t("documentQuiz.result.kpi.selected"),
			"0",
			"is-selected"
		);
		this.renderKpiCard(
			strip,
			i18n.t("documentQuiz.result.kpi.ready"),
			String(summary.typeCounts.ready),
			"is-ready"
		);
	}

	private renderKpiCard(
		container: HTMLElement,
		label: string,
		value: string,
		extraCls?: string
	): HTMLElement {
		const card = container.createDiv({
			cls: ["weave-document-quiz-result-kpi", extraCls].filter(Boolean).join(" "),
		});
		card.createDiv({ cls: "weave-document-quiz-result-kpi-value", text: value });
		card.createDiv({ cls: "weave-document-quiz-result-kpi-label", text: label });
		return card;
	}

	private renderStructureNotice(container: HTMLElement): void {
		const issues = this.options.structureIssues ?? [];
		if (issues.length === 0) {
			return;
		}

		const notice = container.createDiv({ cls: "weave-document-quiz-structure-notice" });
		notice.createDiv({
			cls: "weave-document-quiz-structure-notice-title",
			text: i18n.t("documentQuiz.result.structureNotice.title", {
				count: String(issues.length),
			}),
		});
		notice.createDiv({
			cls: "weave-document-quiz-structure-notice-body",
			text: i18n.t("documentQuiz.result.structureNotice.body"),
		});

		const list = notice.createEl("ul", { cls: "weave-document-quiz-structure-notice-list" });
		const preview = issues.slice(0, 5);
		for (const issue of preview) {
			const item = list.createEl("li");
			item.createSpan({
				cls: "weave-document-quiz-structure-notice-line",
				text: i18n.t("documentQuiz.result.structureNotice.line", {
					line: String(issue.line),
				}),
			});
			item.createSpan({
				cls: "weave-document-quiz-structure-notice-snippet",
				text: describeStructureIssue(issue),
			});
		}

		if (issues.length > preview.length) {
			notice.createDiv({
				cls: "weave-document-quiz-structure-notice-more",
				text: i18n.t("documentQuiz.result.structureNotice.more", {
					count: String(issues.length - preview.length),
				}),
			});
		}
	}

	private renderFilterToolbar(container: HTMLElement): void {
		const toolbar = container.createDiv({ cls: "weave-document-quiz-result-toolbar" });
		const filters = toolbar.createDiv({ cls: "weave-document-quiz-result-filters" });

		this.renderFilterSelect(
			filters,
			"kind",
			i18n.t("documentQuiz.result.sections.types"),
			[
				{ value: "all", label: i18n.t("documentQuiz.result.sections.types") },
				{ value: "single_choice", label: i18n.t("documentQuiz.result.types.single_choice") },
				{
					value: "multiple_choice",
					label: i18n.t("documentQuiz.result.types.multiple_choice"),
				},
				{ value: "cloze", label: i18n.t("documentQuiz.result.types.cloze") },
				{ value: "qa", label: i18n.t("documentQuiz.result.types.qa") },
				{ value: "other", label: i18n.t("documentQuiz.result.types.other") },
			]
		);

		this.renderFilterSelect(
			filters,
			"difficulty",
			i18n.t("documentQuiz.result.sections.difficulty"),
			[
				{ value: "all", label: i18n.t("documentQuiz.result.sections.difficulty") },
				{ value: "easy", label: i18n.t("documentQuiz.result.difficulty.easy") },
				{ value: "medium", label: i18n.t("documentQuiz.result.difficulty.medium") },
				{ value: "hard", label: i18n.t("documentQuiz.result.difficulty.hard") },
				{ value: "unset", label: i18n.t("documentQuiz.result.difficulty.unset") },
			]
		);

		this.renderFilterSelect(
			filters,
			"mastery",
			i18n.t("documentQuiz.result.sections.mastery"),
			[
				{ value: "all", label: i18n.t("documentQuiz.result.sections.mastery") },
				{ value: "new", label: i18n.t("documentQuiz.result.mastery.new") },
				{ value: "weak", label: i18n.t("documentQuiz.result.mastery.weak") },
				{ value: "fair", label: i18n.t("documentQuiz.result.mastery.fair") },
				{ value: "strong", label: i18n.t("documentQuiz.result.mastery.strong") },
			]
		);

		this.renderFilterSelect(
			filters,
			"status",
			i18n.t("documentQuiz.result.sections.status"),
			[
				{ value: "all", label: i18n.t("documentQuiz.result.sections.status") },
				{ value: "ok", label: i18n.t("documentQuiz.result.status.ready") },
				{ value: "warn", label: i18n.t("documentQuiz.result.status.warn") },
				{ value: "error", label: i18n.t("documentQuiz.result.status.error") },
			]
		);

		const bulk = toolbar.createDiv({ cls: "weave-document-quiz-result-bulk" });
		this.renderFlatButton(bulk, i18n.t("documentQuiz.result.selectAll"), () => {
			for (const item of this.visibleItems()) {
				if (item.status !== "error") {
					this.selectedIndices.add(item.index);
				}
			}
			this.syncListSelectionDom();
			this.updateSelectionUi();
		});
		this.renderFlatButton(bulk, i18n.t("documentQuiz.result.selectNone"), () => {
			for (const item of this.visibleItems()) {
				this.selectedIndices.delete(item.index);
			}
			this.syncListSelectionDom();
			this.updateSelectionUi();
		});
	}

	private renderFilterSelect(
		container: HTMLElement,
		key: keyof ResultFilters,
		ariaLabel: string,
		options: Array<{ value: string; label: string }>
	): void {
		const wrap = container.createDiv({
			cls: [
				"weave-document-quiz-result-filter-chip",
				this.filters[key] !== "all" ? "is-active" : "",
			]
				.filter(Boolean)
				.join(" "),
		});

		const select = wrap.createEl("select", {
			cls: "dropdown weave-document-quiz-result-filter-select",
			attr: { "aria-label": ariaLabel },
		});

		for (const option of options) {
			select.createEl("option", {
				value: option.value,
				text: option.label,
			});
		}

		select.value = this.filters[key];
		select.addEventListener("change", () => {
			this.applyFilterValue(key, select.value);
			wrap.toggleClass("is-active", this.filters[key] !== "all");
			this.renderList();
			this.updateSelectionUi();
		});
	}

	private applyFilterValue(key: keyof ResultFilters, value: string): void {
		switch (key) {
			case "kind":
				this.filters.kind = value as ResultFilters["kind"];
				return;
			case "difficulty":
				this.filters.difficulty = value as ResultFilters["difficulty"];
				return;
			case "mastery":
				this.filters.mastery = value as ResultFilters["mastery"];
				return;
			case "status":
				this.filters.status = value as ResultFilters["status"];
				return;
		}
	}

	private renderFlatButton(container: HTMLElement, label: string, onClick: () => void): void {
		const button = container.createEl("button", {
			cls: "clickable-icon weave-document-quiz-result-flat-btn",
			text: label,
		});
		button.addEventListener("click", (event) => {
			event.stopPropagation();
			onClick();
		});
	}

	private visibleItems(): DocumentQuizItem[] {
		return this.options.items.filter((item) => {
			if (this.filters.kind !== "all" && item.questionKind !== this.filters.kind) {
				return false;
			}
			if (
				this.filters.difficulty !== "all" &&
				item.difficulty !== this.filters.difficulty
			) {
				return false;
			}
			if (this.filters.mastery !== "all" && item.mastery !== this.filters.mastery) {
				return false;
			}
			if (this.filters.status !== "all" && item.status !== this.filters.status) {
				return false;
			}
			return true;
		});
	}

	private renderList(): void {
		if (!this.listEl) {
			return;
		}
		this.listEl.empty();

		const items = this.visibleItems();
		if (items.length === 0) {
			this.listEl.createEl("p", {
				cls: "weave-document-quiz-result-empty",
				text: i18n.t("documentQuiz.result.emptyFilter"),
			});
			return;
		}

		for (const item of items) {
			this.renderListRow(item);
		}
	}

	private renderListRow(item: DocumentQuizItem): void {
		if (!this.listEl) {
			return;
		}

		const isSelected = this.selectedIndices.has(item.index);
		const row = this.listEl.createDiv({
			cls: [
				"weave-document-quiz-result-row",
				isSelected ? "is-selected" : "",
				item.status === "warn" ? "is-warn" : "",
				item.status === "error" ? "is-error" : "",
			]
				.filter(Boolean)
				.join(" "),
		});
		row.setAttr(ROW_INDEX_ATTR, String(item.index));

		const indexEl = row.createDiv({
			cls: "weave-document-quiz-result-row-index",
			text: String(item.index + 1),
		});
		indexEl.setAttr("aria-hidden", "true");

		const main = row.createDiv({ cls: "weave-document-quiz-result-row-main" });
		main.createDiv({
			cls: "weave-document-quiz-result-row-title",
			text: item.stemPreview,
		});

		if (item.parseWarnings.length > 0) {
			main.createDiv({
				cls: "weave-document-quiz-result-row-warn",
				text: item.parseWarnings.join(" · "),
			});
		}

		// 标签与方形勾选框同一行最右侧（禁止用 Obsidian checkbox-container 开关）
		const meta = row.createDiv({ cls: "weave-document-quiz-result-row-meta" });
		const tags = meta.createDiv({ cls: "weave-document-quiz-result-tags" });
		this.renderTag(tags, this.questionKindLabel(item.questionKind), "kind");
		this.renderTag(tags, this.masteryLabel(item.mastery), "mastery");
		if (item.status === "warn") {
			this.renderTag(tags, i18n.t("documentQuiz.result.status.warn"), "warn");
		} else if (item.status === "error") {
			this.renderTag(tags, i18n.t("documentQuiz.result.status.error"), "error");
		}

		const checkLabel = meta.createEl("label", {
			cls: [
				"weave-document-quiz-result-check",
				isSelected ? "is-checked" : "",
				item.status === "error" ? "is-disabled" : "",
			]
				.filter(Boolean)
				.join(" "),
		});
		const toggle = checkLabel.createEl("input", {
			type: "checkbox",
			cls: "weave-document-quiz-result-check-input",
		});
		toggle.checked = isSelected;
		toggle.disabled = item.status === "error";
		toggle.setAttr(
			"aria-label",
			i18n.t("documentQuiz.result.selectRow", { index: String(item.index + 1) })
		);
		checkLabel.createSpan({
			cls: "weave-document-quiz-result-check-box",
			attr: { "aria-hidden": "true" },
		});
		// 阻止冒泡到 row，避免与 change 双重翻转
		checkLabel.addEventListener("click", (event) => {
			event.stopPropagation();
		});
		toggle.addEventListener("change", () => {
			checkLabel.toggleClass("is-checked", toggle.checked);
			this.setItemSelected(item.index, toggle.checked);
		});

		if (item.status !== "error") {
			row.addEventListener("click", () => {
				this.setItemSelected(item.index, !this.selectedIndices.has(item.index));
			});
		}
	}

	private renderTag(
		container: HTMLElement,
		label: string,
		tone: "kind" | "mastery" | "warn" | "error"
	): void {
		container.createSpan({
			cls: ["weave-document-quiz-result-tag", `is-${tone}`].join(" "),
			text: label,
		});
	}

	private setItemSelected(index: number, selected: boolean): void {
		const item = this.options.items.find((entry) => entry.index === index);
		if (!item || item.status === "error") {
			return;
		}

		if (selected) {
			this.selectedIndices.add(index);
		} else {
			this.selectedIndices.delete(index);
		}
		this.syncListSelectionDom();
		this.updateSelectionUi();
	}

	private syncListSelectionDom(): void {
		if (!this.listEl) {
			return;
		}

		this.listEl.querySelectorAll(".weave-document-quiz-result-row").forEach((rowEl) => {
			const indexValue = rowEl.getAttr(ROW_INDEX_ATTR);
			if (indexValue == null) {
				return;
			}

			const index = Number(indexValue);
			const selected = this.selectedIndices.has(index);
			rowEl.toggleClass("is-selected", selected);

			const checkbox = rowEl.querySelector(
				".weave-document-quiz-result-check-input"
			);
			if (checkbox instanceof HTMLInputElement) {
				checkbox.checked = selected;
			}
			rowEl
				.querySelector(".weave-document-quiz-result-check")
				?.toggleClass("is-checked", selected);
		});
	}

	private updateSelectionUi(): void {
		const selectedCount = this.options.items.filter((item) =>
			this.selectedIndices.has(item.index)
		).length;

		if (this.kpiSelectedEl) {
			const valueEl = this.kpiSelectedEl.querySelector(".weave-document-quiz-result-kpi-value");
			valueEl?.setText(String(selectedCount));
		}

		if (this.confirmBtn) {
			this.confirmBtn.setText(
				i18n.t("documentQuiz.result.confirmWithCount", { count: selectedCount })
			);
			this.confirmBtn.disabled = selectedCount === 0;
		}
	}

	private questionKindLabel(kind: DocumentQuizQuestionKind): string {
		return i18n.t(`documentQuiz.result.types.${kind}`);
	}

	private masteryLabel(mastery: DocumentQuizMasteryLabel): string {
		return i18n.t(`documentQuiz.result.mastery.${mastery}`);
	}
}

function describeStructureIssue(issue: DocumentQuizStructureIssue): string {
	const key = `documentQuiz.result.structureNotice.kinds.${issue.kind}` as const;
	const described = i18n.t(key);
	if (described !== key) {
		return described;
	}
	return issue.snippet;
}
