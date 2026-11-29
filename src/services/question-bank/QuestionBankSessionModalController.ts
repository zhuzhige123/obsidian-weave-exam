import { Notice } from "obsidian";
import type { Card } from "../../data/types";
import type { WeavePlugin } from "../../main";
import { logger } from "../../utils/logger";
import type {
	PersistedTestSession,
	QuestionBankModeConfig,
	QuestionBankResumeBehavior,
	TestMode,
} from "../../types/question-bank-types";
import type { QuestionBankViewHost } from "../../types/question-bank-view-host";
import type { StudySessionFloatPresentation } from "../../types/study-view-host";
import { closeQuestionBankSessionTabLeaves } from "../../utils/question-bank/question-bank-session-host";
import { notifyStudySessionHostChanged } from "../../utils/study/study-session-host-revision";
import { applyFullscreenOverlaySafeInsets } from "../../utils/mobile-modal-bounds";

export type QuestionBankSessionModalOpenOptions = {
	bankId: string;
	bankName?: string;
	mode?: TestMode;
	config?: QuestionBankModeConfig;
	resumeBehavior?: QuestionBankResumeBehavior;
	questions?: Card[];
	persistedSession?: PersistedTestSession;
	presentation?: StudySessionFloatPresentation;
};

type MountedQuestionBankModalApi = {
	pause?: () => void;
	resume?: () => void;
};

const BODY_ACTIVE_CLASS = "weave-study-session-modal-active";

/**
 * 考试学习 Svelte 悬浮模态宿主控制器（非 Obsidian Modal）。
 * 与 QuestionBankView 标签页并列，由 questionBankSessionDisplayMode 选择。
 */
export class QuestionBankSessionModalController {
	private static instance: QuestionBankSessionModalController | null = null;

	private plugin: WeavePlugin | null = null;
	private mountEl: HTMLElement | null = null;
	private component: MountedQuestionBankModalApi | null = null;
	private hostAdapter: QuestionBankViewHost | null = null;
	private isClosing = false;
	private bankId: string | undefined;
	private presentation: StudySessionFloatPresentation = "overlay";
	private unmountFn: (() => void | Promise<void>) | null = null;

	static getInstance(): QuestionBankSessionModalController {
		if (!QuestionBankSessionModalController.instance) {
			QuestionBankSessionModalController.instance = new QuestionBankSessionModalController();
		}
		return QuestionBankSessionModalController.instance;
	}

	isOpen(): boolean {
		return this.component != null && this.mountEl != null;
	}

	getPresentation(): StudySessionFloatPresentation | null {
		return this.isOpen() ? this.presentation : null;
	}

	getHostAdapter(): QuestionBankViewHost | null {
		return this.hostAdapter;
	}

	async open(
		plugin: WeavePlugin,
		options: QuestionBankSessionModalOpenOptions
	): Promise<void> {
		this.plugin = plugin;

		if (this.isOpen()) {
			if (this.bankId === options.bankId) {
				closeQuestionBankSessionTabLeaves(plugin.app);
				const nextPresentation = options.presentation ?? "overlay";
				if (nextPresentation === this.presentation) {
					return;
				}
				await this.closeAsync({ force: true });
			} else {
				await this.closeAsync({ force: true });
			}
		}

		closeQuestionBankSessionTabLeaves(plugin.app);

		this.isClosing = false;
		this.bankId = options.bankId;
		this.presentation = options.presentation ?? "overlay";

		let questions = options.questions;
		if (!questions || questions.length === 0) {
			const { parseDocumentQuizSessionIdFromBankId } = await import(
				"../exam/staging-bank-ids"
			);
			const { getDocumentQuizSessionService } = await import(
				"../document-quiz/DocumentQuizSessionService"
			);
			const sessionId = parseDocumentQuizSessionIdFromBankId(options.bankId);
			if (sessionId) {
				const session = getDocumentQuizSessionService().getSession(sessionId);
				questions = session?.cards;
				if (!options.mode && session?.mode) {
					options = { ...options, mode: session.mode, config: session.config ?? options.config };
				}
				if (!options.bankName && session?.fileName) {
					options = { ...options, bankName: session.fileName };
				}
			}
		}
		if (!questions || questions.length === 0) {
			await plugin.ensureExamRuntime();
			questions = await plugin.questionBankService?.getQuestionsByBank?.(options.bankId);
		}

		if (!questions || questions.length === 0) {
			logger.warn("[QuestionBankSessionModal] no questions for bank", options.bankId);
			new Notice("当前考试会话没有可显示的题目。");
			return;
		}

		const ownerDocument = plugin.app.workspace.containerEl.ownerDocument ?? activeDocument;
		this.mountEl = ownerDocument.body.createDiv({
			cls: `weave-study-session-modal-mount weave-study-session-modal-mount--${this.presentation}`,
		});
		if (this.presentation === "overlay") {
			applyFullscreenOverlaySafeInsets(this.mountEl);
		}
		ownerDocument.body.addClass(BODY_ACTIVE_CLASS);

		this.hostAdapter = this.createHostAdapter();

		const { mount } = await import("svelte");
		const { default: QuestionBankSessionModalHost } = await import(
			"../../components/question-bank/QuestionBankSessionModalHost.svelte"
		);

		const mounted = mount(QuestionBankSessionModalHost, {
			target: this.mountEl,
			props: {
				plugin,
				viewInstance: this.hostAdapter,
				bankId: options.bankId,
				bankName: options.bankName,
				questions,
				mode: options.mode,
				config: options.config,
				resumeBehavior: options.resumeBehavior,
				persistedSession: options.persistedSession,
				presentation: this.presentation,
				onClose: () => {
					this.close();
				},
			},
		}) as MountedQuestionBankModalApi;

		this.component = mounted;
		this.unmountFn = async () => {
			const { unmount } = await import("svelte");
			await unmount(mounted as Parameters<typeof unmount>[0]);
		};

		logger.debug("[QuestionBankSessionModal] opened", {
			bankId: options.bankId,
			presentation: this.presentation,
		});
		notifyStudySessionHostChanged();
	}

	close(options?: { force?: boolean }): void {
		if (this.isClosing && !options?.force) {
			return;
		}
		this.isClosing = true;
		void this.dispose();
	}

	async closeAsync(options?: { force?: boolean }): Promise<void> {
		if (this.isClosing && !options?.force) {
			return;
		}
		this.isClosing = true;
		await this.dispose();
	}

	private async dispose(): Promise<void> {
		if (this.unmountFn) {
			try {
				await this.unmountFn();
			} catch (error) {
				logger.error("[QuestionBankSessionModal] unmount failed:", error);
			}
			this.unmountFn = null;
		}

		this.component = null;
		this.hostAdapter = null;

		if (this.mountEl) {
			this.mountEl.remove();
			this.mountEl = null;
		}

		const plugin = this.plugin;
		const ownerDocument = plugin?.app.workspace.containerEl.ownerDocument ?? activeDocument;
		ownerDocument.body.removeClass(BODY_ACTIVE_CLASS);

		this.bankId = undefined;
		this.isClosing = false;
		this.plugin = null;
		notifyStudySessionHostChanged();
		logger.debug("[QuestionBankSessionModal] closed");
	}

	private createHostAdapter(): QuestionBankViewHost {
		return {
			close: (options) => {
				this.close(options);
			},
			claimMobileHostRegistration: () => 0,
			setPopulatePaneMenuCallback: () => {},
			setMobilePanelStateGetter: () => {},
			setToggleStatsBarCallback: () => {},
			setToggleNavigatorCallback: () => {},
			setSaveCallback: () => {},
			updateEditMode: () => {},
			setExamTimerControls: () => {},
			// 浮层无 Obsidian view-header，倒计时仍由插件内 Header 显示
			setExamCountdownState: (_state, _ownerToken) => false,
		};
	}
}

export function isQuestionBankSessionModalOpen(): boolean {
	return QuestionBankSessionModalController.getInstance().isOpen();
}

export function getQuestionBankSessionFloatPresentation(): StudySessionFloatPresentation | null {
	return QuestionBankSessionModalController.getInstance().getPresentation();
}
