import { Notice, TFile } from "obsidian";
import type WeaveExamPlugin from "../../main";
import type { Card } from "../../data/types";
import type { DocumentQuizItem } from "../../types/document-quiz-types";
import type { QuestionBankModeConfig, TestMode } from "../../types/question-bank-types";
import { generateId } from "../../utils/helpers";
import { logger } from "../../utils/logger";
import { i18n } from "../../utils/i18n";
import {
	buildDocumentQuizBankId,
	buildDocumentQuizCards,
	getDocumentQuizSessionService,
} from "../document-quiz/DocumentQuizSessionService";
import { DocumentQuizStatsStorage } from "../document-quiz/DocumentQuizStatsStorage";
import {
	resolveExamMdManagementEntries,
	type ExamMdManagementEntry,
} from "./exam-md-management-cards";

async function mountModePicker(
	plugin: WeaveExamPlugin,
	bankName: string,
	totalQuestions: number
): Promise<{ mode: TestMode; config?: QuestionBankModeConfig } | null> {
	return new Promise((resolve) => {
		const host = createDiv();
		host.addClass("weave-document-quiz-mode-picker-host");
		activeDocument.body.appendChild(host);

		let unmountFn: ((component: unknown) => void) | null = null;
		let mounted: unknown = null;

		const cleanup = () => {
			if (mounted && unmountFn) {
				void Promise.resolve(unmountFn(mounted));
			}
			host.remove();
		};

		void (async () => {
			try {
				const [{ mount, unmount }, { default: DocumentQuizModePickerHost }] =
					await Promise.all([
						import("svelte"),
						import("../../components/document-quiz/DocumentQuizModePickerHost.svelte"),
					]);
				unmountFn = (component: unknown) => {
					void unmount(component as Parameters<typeof unmount>[0]);
				};
				mounted = mount(DocumentQuizModePickerHost, {
					target: host,
					props: {
						plugin,
						bankName,
						totalQuestions,
						onSelect: (mode: TestMode, config?: QuestionBankModeConfig) => {
							cleanup();
							resolve({ mode, config });
						},
						onCancel: () => {
							cleanup();
							resolve(null);
						},
					},
				});
			} catch (error) {
				logger.error("[ExamMdManagement] mode picker mount failed:", error);
				cleanup();
				resolve(null);
			}
		})();
	});
}

function groupEntriesByFile(
	entries: ExamMdManagementEntry[]
): Map<string, ExamMdManagementEntry[]> {
	const map = new Map<string, ExamMdManagementEntry[]>();
	for (const entry of entries) {
		const list = map.get(entry.filePath) ?? [];
		list.push(entry);
		map.set(entry.filePath, list);
	}
	return map;
}

/**
 * Start exam config + session from card-management selection (md 试题源).
 */
export async function startExamFromManagementCardUuids(
	plugin: WeaveExamPlugin,
	uuids: string[]
): Promise<boolean> {
	const entries = resolveExamMdManagementEntries(uuids);
	if (entries.length === 0) {
		new Notice("未找到所选试题，请重新加载 MD 试题源后再试");
		return false;
	}

	const byFile = groupEntriesByFile(entries);
	const filePaths = [...byFile.keys()];
	const primaryPath = filePaths[0];
	if (!primaryPath) {
		new Notice("未找到所选试题，请重新加载 MD 试题源后再试");
		return false;
	}
	const primaryAbstract = plugin.app.vault.getAbstractFileByPath(primaryPath);
	if (!(primaryAbstract instanceof TFile)) {
		new Notice("试题源文件已不存在，请重新选择数据源");
		return false;
	}

	const bankName =
		filePaths.length === 1
			? primaryAbstract.basename
			: `md试题 · ${filePaths.length} 个文件`;

	const modeResult = await mountModePicker(plugin, bankName, entries.length);
	if (!modeResult) {
		return false;
	}

	try {
		await plugin.requireExamRuntime();
		const sessionId = generateId();
		const statsStorage = new DocumentQuizStatsStorage(plugin.app);
		const sessionItems: DocumentQuizItem[] = [];
		const sessionCards: Card[] = [];

		let nextIndex = 0;
		for (const [filePath, fileEntries] of byFile) {
			const remapped = fileEntries.map((entry) => {
				const item = { ...entry.item, index: nextIndex };
				nextIndex += 1;
				return item;
			});
			const cards = await buildDocumentQuizCards({
				sessionId,
				filePath,
				items: remapped,
				statsStorage,
			});
			for (let i = 0; i < remapped.length; i++) {
				const card = cards[i];
				const remappedItem = remapped[i];
				const fileEntry = fileEntries[i];
				if (!card || !remappedItem || !fileEntry) {
					continue;
				}
				card.metadata = {
					...card.metadata,
					documentQuizItemIndex: remappedItem.index,
					documentQuizSourceFile: filePath,
					documentQuizOriginalIndex: fileEntry.item.index,
				};
				sessionItems.push(remappedItem);
				sessionCards.push(card);
			}
		}

		getDocumentQuizSessionService().createSession(
			{
				filePath: primaryPath,
				fileName: bankName,
				items: sessionItems,
				cards: sessionCards,
				mode: modeResult.mode,
				config: modeResult.config,
			},
			sessionId
		);

		await plugin.openQuestionBankSession({
			bankId: buildDocumentQuizBankId(sessionId),
			bankName,
			mode: modeResult.mode,
			config: modeResult.config,
			questions: sessionCards,
			resumeBehavior: "restart",
		});
		return true;
	} catch (error) {
		logger.error("[ExamMdManagement] start exam failed:", error);
		new Notice(
			error instanceof Error ? error.message : i18n.t("documentQuiz.openFailed")
		);
		return false;
	}
}
