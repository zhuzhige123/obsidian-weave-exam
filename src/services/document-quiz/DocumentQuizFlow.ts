import { MarkdownView, Notice, TFile } from "obsidian";
import type { WeavePlugin } from "../../main";
import type { DocumentQuizItem } from "../../types/document-quiz-types";
import type { QuestionBankModeConfig, TestMode } from "../../types/question-bank-types";
import { DocumentQuizPreviewModal } from "../../modals/document-quiz/DocumentQuizPreviewModal";
import {
	hasPotentialDocumentQuizContent,
	parseDocumentQuizContent,
} from "./DocumentQuizParser";
import { isDocumentQuizFrontmatterEnabled } from "./DocumentQuizDetector";
import {
	buildDocumentQuizParseSummary,
	mergeStoredStatsIntoItems,
} from "./document-quiz-parse-summary";
import { scanDocumentQuizStructureIssues } from "./document-quiz-structure-health";
import { DocumentQuizStatsStorage } from "./DocumentQuizStatsStorage";
import {
	buildDocumentQuizBankId,
	buildDocumentQuizCards,
	getDocumentQuizSessionService,
} from "./DocumentQuizSessionService";
import { ensureExamPremiumFeature, PREMIUM_FEATURES } from "../premium/exam-premium";
import { i18n } from "../../utils/i18n";
import { logger } from "../../utils/logger";
import { generateId } from "../../utils/helpers";

async function mountModePicker(
	plugin: WeavePlugin,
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
				logger.error("[DocumentQuizFlow] 模式选择挂载失败:", error);
				cleanup();
				resolve(null);
			}
		})();
	});
}

async function startDocumentQuizSession(
	plugin: WeavePlugin,
	file: TFile,
	selectedItems: DocumentQuizItem[],
	mode: TestMode,
	config?: QuestionBankModeConfig
): Promise<void> {
	const sessionService = getDocumentQuizSessionService();
	const statsStorage = new DocumentQuizStatsStorage(plugin.app);
	const sessionId = generateId();

	const cards = await buildDocumentQuizCards({
		sessionId,
		filePath: file.path,
		items: selectedItems,
		statsStorage,
	});

	sessionService.createSession(
		{
			filePath: file.path,
			fileName: file.basename,
			items: selectedItems,
			cards,
			mode,
			config,
		},
		sessionId
	);

	// Respect saved display mode (tab / overlay fullscreen / modal window).
	await plugin.openQuestionBankSession({
		bankId: buildDocumentQuizBankId(sessionId),
		bankName: file.basename,
		mode,
		config,
		questions: cards,
		resumeBehavior: "restart",
	});
}

async function startDocumentQuizSessionSafe(
	plugin: WeavePlugin,
	file: TFile,
	selectedItems: DocumentQuizItem[],
	mode: TestMode,
	config?: QuestionBankModeConfig
): Promise<void> {
	try {
		await startDocumentQuizSession(plugin, file, selectedItems, mode, config);
	} catch (error) {
		logger.error("[DocumentQuizFlow] 打开文档测验失败:", error);
		new Notice(
			error instanceof Error ? error.message : i18n.t("documentQuiz.openFailed")
		);
	}
}

/**
 * Parse a Markdown exam note → preview selection → mode config → study session.
 * Lives entirely in weave-exam (not Review).
 */
export async function runDocumentQuizFlowForFile(
	plugin: WeavePlugin,
	file: TFile,
	options?: { selectionText?: string }
): Promise<void> {
	if (!ensureExamPremiumFeature(plugin.app, PREMIUM_FEATURES.DOCUMENT_QUIZ)) {
		return;
	}

	let content: string;
	try {
		content = await plugin.app.vault.read(file);
	} catch (error) {
		logger.error("[DocumentQuizFlow] 读取文件失败:", error);
		new Notice(i18n.t("documentQuiz.readFailed"));
		return;
	}

	if (
		!options?.selectionText &&
		!isDocumentQuizFrontmatterEnabled(content) &&
		!hasPotentialDocumentQuizContent(content)
	) {
		new Notice(i18n.t("documentQuiz.noQuestions"));
		return;
	}

	const parsingNotice = new Notice(i18n.t("documentQuiz.parsing"), 0);
	await new Promise<void>((resolve) => {
		window.requestAnimationFrame(() => resolve());
	});

	let parsed;
	try {
		parsed = parseDocumentQuizContent(file.path, content, {
			selectionText: options?.selectionText,
		});
	} finally {
		parsingNotice.hide();
	}

	if (parsed.items.length === 0) {
		new Notice(i18n.t("documentQuiz.noQuestions"));
		return;
	}

	const statsStorage = new DocumentQuizStatsStorage(plugin.app);
	const storedStats = await statsStorage.loadAll();
	const rawBlocksByIndex = new Map(
		parsed.items.map((item, index) => [item.index, parsed.rawBlocks[index] ?? item.content])
	);
	const enrichedItems = mergeStoredStatsIntoItems(
		parsed.items,
		file.path,
		storedStats,
		rawBlocksByIndex
	);
	const summary = buildDocumentQuizParseSummary(enrichedItems);
	const structureIssues = scanDocumentQuizStructureIssues(content);

	const eligible = enrichedItems.filter((item) => item.status !== "error");
	if (eligible.length === 0) {
		new Notice(i18n.t("documentQuiz.noQuestions"));
		return;
	}

	await new Promise<void>((resolve) => {
		const modal = new DocumentQuizPreviewModal(plugin.app, {
			items: enrichedItems,
			summary,
			structureIssues,
			onConfirm: (selected) => {
				void (async () => {
					const picked = selected.filter((item) => item.status !== "error");
					if (picked.length === 0) {
						new Notice(i18n.t("documentQuiz.noQuestions"));
						resolve();
						return;
					}

					const modeResult = await mountModePicker(
						plugin,
						file.basename,
						picked.length
					);
					if (!modeResult) {
						resolve();
						return;
					}

					await startDocumentQuizSessionSafe(
						plugin,
						file,
						picked,
						modeResult.mode,
						modeResult.config
					);
					resolve();
				})();
			},
			onCancel: () => resolve(),
		});
		modal.open();
	});
}

export async function runDocumentQuizFlow(
	plugin: WeavePlugin,
	options?: { selectionText?: string; filePath?: string }
): Promise<void> {
	let file: TFile | null = null;
	const requestedPath = options?.filePath?.trim();
	if (requestedPath) {
		const abstract = plugin.app.vault.getAbstractFileByPath(requestedPath);
		file = abstract instanceof TFile ? abstract : null;
	}
	if (!file) {
		file = plugin.app.workspace.getActiveViewOfType(MarkdownView)?.file ?? null;
	}
	if (!file) {
		new Notice(i18n.t("documentQuiz.noActiveFile"));
		return;
	}

	await runDocumentQuizFlowForFile(plugin, file, {
		selectionText: options?.selectionText,
	});
}
