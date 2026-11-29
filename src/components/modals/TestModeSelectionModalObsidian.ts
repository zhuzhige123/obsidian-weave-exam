import { App, Modal } from "obsidian";
import { mount, unmount } from "svelte";
import type { Card } from "../../data/types";
import type { QuestionBankModeConfig, TestMode } from "../../types/question-bank-types";
import { configureWeaveObsidianModalLayout } from "../../utils/obsidian-modal-layout";
import { i18n } from "../../utils/i18n";
import TestModeSelectionModal from "./TestModeSelectionModal.svelte";

export interface TestModeSelectionModalObsidianOptions {
	bankName: string;
	totalQuestions: number;
	questions?: Card[];
	initialConfig?: QuestionBankModeConfig | null;
	onSelect: (mode: TestMode, config?: QuestionBankModeConfig) => void;
	onCancel: () => void;
}

export class TestModeSelectionModalObsidian extends Modal {
	private component: unknown = null;
	private readonly options: TestModeSelectionModalObsidianOptions;

	constructor(app: App, options: TestModeSelectionModalObsidianOptions) {
		super(app);
		this.options = options;
	}

	onOpen(): void {
		this.setTitle(i18n.t("study.questionBankUI.configModal.title"));
		configureWeaveObsidianModalLayout(this, {
			modalClass: "weave-test-mode-selection-modal",
			contentClass: "weave-test-mode-selection-modal-content",
		});

		this.component = mount(TestModeSelectionModal, {
			target: this.contentEl,
			props: {
				open: true,
				embedded: true,
				bankName: this.options.bankName,
				totalQuestions: this.options.totalQuestions,
				questions: this.options.questions ?? [],
				initialConfig: this.options.initialConfig ?? null,
				onSelect: this.options.onSelect,
				onCancel: this.options.onCancel,
			},
		});
	}

	onClose(): void {
		if (this.component) {
			void unmount(this.component);
			this.component = null;
		}
		this.contentEl.empty();
	}
}
