import type WeavePlugin from "../main";
import type { PersistedTestSession } from "../types/question-bank-types";
import { showObsidianChoice } from "./obsidian-confirm";
import { i18n } from "./i18n";

export type QuestionBankSessionEntryResult =
	| { action: "configure" }
	| { action: "cancel" }
	| { action: "resume"; persisted: PersistedTestSession };

/**
 * 统一处理题库考试入口的恢复会话决策。
 * - 无进行中会话：进入配置流程
 * - 有进行中会话：允许恢复、重新开始或取消
 *
 * 恢复路径在此读完 persisted，交给开考旁路同步恢复，避免学习页再 await 读盘。
 */
export async function resolveQuestionBankSessionEntryAction(
	plugin: WeavePlugin,
	bankId: string,
	bankName: string
): Promise<QuestionBankSessionEntryResult> {
	if (!plugin.examSessionStorage) {
		return { action: "configure" };
	}

	let persisted: PersistedTestSession | null = null;
	try {
		persisted = await Promise.race([
			plugin.examSessionStorage.loadInProgressSession(bankId),
			new Promise<null>((resolve) => {
				window.setTimeout(() => resolve(null), 1500);
			}),
		]);
	} catch {
		return { action: "configure" };
	}

	if (!persisted || persisted.status !== "in_progress") {
		return { action: "configure" };
	}

	const action = await showObsidianChoice<"resume" | "configure">(
		plugin.app,
		i18n.t("study.questionBankUI.entry.resumePrompt", { bankName }),
		{
			title: i18n.t("study.questionBankUI.entry.resumeTitle"),
			cancelText: i18n.t("study.questionBankUI.entry.cancel"),
			layout: "horizontal",
			choices: [
				{
					value: "resume",
					text: i18n.t("study.questionBankUI.entry.resumeStudy"),
					className: "mod-cta",
				},
				{
					value: "configure",
					text: i18n.t("study.questionBankUI.entry.restart"),
				},
			],
		}
	);

	if (action === "configure") {
		void plugin.examSessionStorage.clearInProgressSession(bankId).catch(() => {
			/* 清理失败不挡配置开考 */
		});
		return { action: "configure" };
	}

	if (action === "resume") {
		return { action: "resume", persisted };
	}

	return { action: "cancel" };
}
