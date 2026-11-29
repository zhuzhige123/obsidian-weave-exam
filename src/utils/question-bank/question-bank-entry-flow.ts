import { Notice } from "obsidian";
import type WeavePlugin from "../../main";
import type { Card } from "../../data/types";
import type { QuestionBankModeConfig, TestMode } from "../../types/question-bank-types";
import { TestModeSelectionModalObsidian } from "../../components/modals/TestModeSelectionModalObsidian";
import { resolveQuestionBankSessionEntryAction } from "../question-bank-resume";
import {
	normalizeQuestionBankModeConfig,
	readBankModeConfig,
} from "./normalize-question-bank-mode-config";
import { i18n } from "../i18n";
import { logger } from "../logger";

export interface QuestionBankEntryTarget {
	bankId: string;
	bankName: string;
	questions?: Card[];
	qbankFilePath?: string;
}

/**
 * Markdown exam entry: prefer in-memory questions from DocumentQuiz.
 * Legacy .qbank service hooks remain optional for compatibility.
 */
export async function startQuestionBankSessionWithEntryFlow(
	plugin: WeavePlugin,
	target: QuestionBankEntryTarget
): Promise<boolean> {
	const bankId = String(target.bankId || "").trim();
	const bankName = String(target.bankName || "").trim() || bankId;

	if (!bankId) {
		new Notice(i18n.t("study.questionBankUI.entry.invalidBank"));
		return false;
	}

	try {
		const questions: Card[] =
			target.questions ??
			(plugin.questionBankService?.getQuestionsByBank
				? await plugin.questionBankService.getQuestionsByBank(
						bankId,
						undefined,
						target.qbankFilePath
					)
				: []);

		if (questions.length === 0) {
			new Notice(i18n.t("study.questionBankUI.entry.noQuestions"));
			return false;
		}

		const entryAction = await resolveQuestionBankSessionEntryAction(plugin, bankId, bankName);
		if (entryAction.action === "cancel") {
			return false;
		}

		if (entryAction.action === "resume") {
			await plugin.openQuestionBankSession({
				bankId,
				bankName,
				mode: entryAction.persisted.mode,
				config: entryAction.persisted.config,
				resumeBehavior: "resume",
				questions,
				persistedSession: entryAction.persisted,
			});
			return true;
		}

		const bank = plugin.questionBankService?.getBankById?.(bankId) ?? null;
		const modeConfig = await promptQuestionBankModeConfig(
			plugin,
			bankName,
			questions.length,
			questions,
			readBankModeConfig(bank as never)
		);
		if (!modeConfig) {
			return false;
		}

		const { mode, config: rawConfig } = modeConfig;
		const config = rawConfig ? normalizeQuestionBankModeConfig(rawConfig) : undefined;

		if (config && bank && plugin.questionBankService?.updateBankConfig) {
			void plugin.questionBankService.updateBankConfig(bankId, config).catch((error: unknown) => {
				logger.warn("[question-bank-entry-flow] 保存题组配置失败:", error);
			});
		}

		await plugin.openQuestionBankSession({
			bankId,
			bankName,
			mode,
			config,
			questions,
			resumeBehavior: "restart",
		});
		return true;
	} catch (error) {
		logger.error("[question-bank-entry-flow] 打开考试题组失败:", error);
		new Notice(
			i18n.t("study.questionBankUI.entry.openFailed", {
				error: error instanceof Error ? error.message : String(error),
			})
		);
		return false;
	}
}

export async function promptQuestionBankModeConfig(
	plugin: WeavePlugin,
	bankName: string,
	totalQuestions: number,
	questions: Card[] = [],
	initialConfig: QuestionBankModeConfig | null = null
): Promise<{ mode: TestMode; config?: QuestionBankModeConfig } | null> {
	return new Promise((resolve) => {
		const modal = new TestModeSelectionModalObsidian(plugin.app, {
			bankName,
			totalQuestions,
			questions,
			initialConfig,
			onSelect: (mode, config) => {
				modal.close();
				resolve({ mode, config });
			},
			onCancel: () => {
				modal.close();
				resolve(null);
			},
		});
		modal.open();
	});
}
