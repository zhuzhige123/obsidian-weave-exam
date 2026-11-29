/**
 * Weave Exam — Markdown-native exam / document quiz plugin.
 * Memory cards belong to Weave Review (Official API). This plugin does not own a card DB.
 */
import { Notice, Platform, Plugin, normalizePath } from "obsidian";

import {
	registerDocumentQuizCommands,
	registerDocumentQuizEditorMenu,
	registerDocumentQuizFileMenu,
} from "./commands/document-quiz-commands";
import {
	DocumentQuizView,
	VIEW_TYPE_DOCUMENT_QUIZ,
	openDocumentQuizView,
} from "./views/DocumentQuizView";
import { ExamSessionStorage } from "./services/exam/exam-session-storage";
import { openStartExamLauncher } from "./modals/StartExamLauncherModal";
import { setActiveWeaveParentFolder, clearActiveWeaveParentFolder } from "./config/paths";
import {
	i18n,
	initI18n,
	registerObsidianLanguageSync,
	setInterfaceLanguagePreference,
	type InterfaceLanguagePreference,
} from "./utils/i18n";
import { normalizePluginUiLanguagePreference } from "./utils/i18n/plugin-ui-language";
import { logger } from "./utils/logger";
import { WeaveExamOfficialApiFacade } from "./services/exam/WeaveExamOfficialApiFacade";
import { registerQBankMigrationCommand } from "./commands/qbank-migration-commands";
import { WeaveExamSettingTab } from "./settings/WeaveExamSettingTab";
import {
	canonicalizeExamSourceEntries,
	canonicalizeVaultPath,
	normalizeExamSourceEntries,
	type ExamSourceEntry,
} from "./services/exam/exam-source-index";
import {
	DEFAULT_LICENSE_INFO,
	DEFAULT_LICENSE_STORE,
	type LicenseInfo,
	type LicenseStore,
	type LicensedProduct,
	type EffectiveLicenseState,
} from "./types/license";
import {
	LICENSED_PRODUCTS,
	getLegacyPrimaryLicense,
	normalizeLicenseStore,
	resolveEffectiveLicenseState,
} from "./utils/license-state";
import { getInheritedLicensesFromLegacyWeave } from "./utils/plugin-access";
import { PremiumFeatureGuard } from "./services/premium/PremiumFeatureGuard";
import {
	ensureExamPremiumFeature,
	emitExamPremiumUiStateChanged,
	PREMIUM_FEATURES,
} from "./services/premium/exam-premium";
import { registerExamPremiumFeaturePreviewHost } from "./services/premium/exam-premium-preview-ui";
import { ExamPlanService } from "./services/question-bank/ExamPlanService";
import type { StudyInterfaceViewPreferences } from "./components/settings/types/settings-types";
import { normalizeStudyInterfaceViewPreferences } from "./utils/study/studyInterfaceViewPreferences";
import {
	DEFAULT_STUDY_SESSION_DISPLAY_MODE,
	normalizeStudySessionDisplayMode,
	resolveActiveStudySessionDisplayMode,
	resolveEffectiveStudySessionDisplayMode,
	resolveStudySessionFloatPresentation,
	type StudySessionDisplayMode,
} from "./types/study-view-host";
import {
	getQuestionBankSessionFloatPresentation,
	isQuestionBankSessionModalOpen,
	QuestionBankSessionModalController,
} from "./services/question-bank/QuestionBankSessionModalController";
import {
	closeQuestionBankSessionTabLeaves,
	hasQuestionBankSessionTabLeaves,
} from "./utils/question-bank/question-bank-session-host";
import { notifyStudySessionHostChanged } from "./utils/study/study-session-host-revision";
import { parseDocumentQuizSessionIdFromBankId } from "./services/exam/staging-bank-ids";
import { PluginLocalStateService } from "./services/plugin-state/PluginLocalStateService";
import {
	ExamPluginDataStore,
	normalizeExamLocalState,
	type ExamLocalState,
} from "./services/plugin-state/exam-plugin-data-store";
import { vaultStorage } from "./utils/vault-local-storage";
import { licenseManager } from "./utils/licenseManager";
import {
	normalizeStudySessionModalSizeState,
	STUDY_SESSION_MODAL_SIZE_DEFAULTS,
	type StudySessionModalSizeState,
} from "./utils/study/study-session-modal-size";

import "./styles/global.css";
import "./styles/weave-license-gate.css";
import "./styles/study-view-layout.css";
import "./styles/study-session-modal.css";
import "./styles/card-base.css";
import "./styles/card-animations.css";
export interface WeaveExamSettings {
	weaveParentFolder?: string;
	enableDirectDelete?: boolean;
	showStudySectionLabels?: boolean;
	showStudyTimers?: boolean;
	questionBankSessionDisplayMode?: "tab" | "overlay" | "modal";
	studyInterfaceViewPreferences?: StudyInterfaceViewPreferences;
	examMdOutputFolder?: string;
	/** Multi-select folders/files used as Markdown exam data sources */
	examSources?: ExamSourceEntry[];
	/**
	 * Plugin UI language. Same set as Weave Review:
	 * auto | zh-CN | en-US | es-ES | ru-RU | ja-JP | ko-KR
	 */
	interfaceLanguage?: InterfaceLanguagePreference;
	license?: LicenseInfo;
	licenseState?: LicenseStore;
	allowInheritedLicenses?: boolean;
	showPremiumFeaturesPreview?: boolean;
	enableDebugMode?: boolean;
	/** Optional cloze render prefs (ported renderer); exam keeps defaults. */
	clozeSettings?: Record<string, unknown>;
	/**
	 * Plugin-local runtime state in data.json (Obsidian best practice).
	 * Replaces former state/ + cache/ folders under the plugin install dir.
	 */
	localState?: ExamLocalState;
}

const DEFAULT_STUDY_INTERFACE_VIEW_PREFERENCES: StudyInterfaceViewPreferences = {
	showSidebar: true,
	sidebarCompactModeSetting: "auto",
	statsCollapsed: true,
	cardOrder: "sequential",
	choiceOptionOrder: "sequential",
	sidebarPosition: "right",
	showImportanceIndicator: true,
};

const DEFAULT_SETTINGS: WeaveExamSettings = {
	weaveParentFolder: "",
	enableDirectDelete: false,
	showStudySectionLabels: true,
	showStudyTimers: true,
	questionBankSessionDisplayMode: "tab",
	studyInterfaceViewPreferences: { ...DEFAULT_STUDY_INTERFACE_VIEW_PREFERENCES },
	examMdOutputFolder: "weave/exam",
	examSources: [],
	interfaceLanguage: "auto",
	license: { ...DEFAULT_LICENSE_INFO },
	licenseState: { ...DEFAULT_LICENSE_STORE, localLicenses: [] },
	allowInheritedLicenses: true,
	showPremiumFeaturesPreview: true,
	enableDebugMode: false,
	localState: normalizeExamLocalState(undefined),
};

/** Compatibility alias so ported document-quiz code keeps importing WeavePlugin. */
export type WeavePlugin = WeaveExamPlugin;

export default class WeaveExamPlugin extends Plugin {
	settings: WeaveExamSettings = { ...DEFAULT_SETTINGS };

	/** Lightweight session persist (not a memory-card DB). */
	examSessionStorage?: ExamSessionStorage;
	/**
	 * Optional legacy hooks kept for ported study UI types.
	 * Markdown exam sessions do not initialize these services.
	 */
	questionBankService?: import("./services/question-bank/QuestionBankService").QuestionBankService;
	/** Legacy edit-host hook; Markdown exam sessions leave this unset. */
	editorPoolManager?: { finishEditing?: (...args: unknown[]) => Promise<unknown> } | null;
	dataStorage?: unknown;
	examPlanService?: ExamPlanService;

	private examRuntimeInitPromise: Promise<void> | null = null;
	private officialApi: WeaveExamOfficialApiFacade | null = null;
	private pluginLocalStateService: PluginLocalStateService | null = null;
	private studyInterfaceViewPreferencesCache: StudyInterfaceViewPreferences | null = null;
	private studyInterfaceViewPreferencesSaveTimer: number | null = null;
	private questionBankSessionModalSizeStateCache: StudySessionModalSizeState | null = null;

	async onload(): Promise<void> {
		await this.loadSettings();
		this.applyInterfaceLanguage();
		registerObsidianLanguageSync(this);
		setActiveWeaveParentFolder(this.settings.weaveParentFolder);
		ExamPluginDataStore.getInstance().bind(this);
		await ExamPluginDataStore.getInstance().migrateLegacyPluginDirFiles();
		await vaultStorage.initialize(this.app);
		// 云端激活 / 设备指纹依赖 App；漏绑会导致激活直接报「插件未初始化」
		licenseManager.initializeCloud(this.app);
		this.syncLicenseSettings();
		PremiumFeatureGuard.getInstance().applyResolvedLicenses({
			product: this.getLicensedProductId(),
			localLicenses: this.getLocalLicenses(),
			inheritedLicenses: this.getInheritedLicenses(),
		});

		this.registerView(VIEW_TYPE_DOCUMENT_QUIZ, (leaf) => new DocumentQuizView(leaf, this));

		// Detach retired exam-library leaves from older builds.
		try {
			this.app.workspace.detachLeavesOfType("weave-exam-library-view");
		} catch {
			/* ignore */
		}

		try {
			const { createDocumentQuizStatsPostProcessor } = await import(
				"./services/document-quiz/DocumentQuizStatsPostProcessor"
			);
			this.registerMarkdownPostProcessor(createDocumentQuizStatsPostProcessor(this.app));
		} catch (error) {
			logger.warn("[WeaveExam] document quiz stats post-processor skipped:", error);
		}

		try {
			const { createDocumentQuizStatsEditorExtension } = await import(
				"./services/document-quiz/DocumentQuizStatsEditorExtension"
			);
			this.registerEditorExtension(createDocumentQuizStatsEditorExtension(this.app));
		} catch (error) {
			logger.warn("[WeaveExam] document quiz stats editor extension skipped:", error);
		}

		registerDocumentQuizCommands(this);
		registerDocumentQuizEditorMenu(this);
		registerDocumentQuizFileMenu(this);
		registerQBankMigrationCommand(this);
		this.addSettingTab(new WeaveExamSettingTab(this.app, this));

		this.register(
			registerExamPremiumFeaturePreviewHost(this.app, () => {
				this.openExamSettings();
			})
		);

		this.addCommand({
			id: "open-md-exam-card-source",
			name: "Weave Exam: md文件试题源",
			icon: "clipboard-list",
			callback: () => {
				if (!this.ensurePremiumFeatureAccess(PREMIUM_FEATURES.DOCUMENT_QUIZ)) {
					return;
				}
				void this.getOfficialAPI()?.openMdExamCardSource();
			},
		});

		this.addCommand({
			id: "start-exam",
			name: "Weave Exam: 解析并开始考试",
			icon: "play",
			callback: () => {
				if (!this.ensurePremiumFeatureAccess(PREMIUM_FEATURES.DOCUMENT_QUIZ)) {
					return;
				}
				openStartExamLauncher(this);
			},
		});

		this.addCommand({
			id: "open-exam-settings",
			name: "Weave Exam: 打开设置",
			callback: () => {
				this.openExamSettings();
			},
		});

		this.addRibbonIcon("clipboard-list", "md文件试题源", () => {
			if (!this.ensurePremiumFeatureAccess(PREMIUM_FEATURES.DOCUMENT_QUIZ)) {
				return;
			}
			void this.getOfficialAPI()?.openMdExamCardSource();
		});

		this.officialApi = new WeaveExamOfficialApiFacade(this);
		logger.info("[WeaveExam] loaded");
	}

	openExamSettings(): void {
		const setting = (
			this.app as unknown as {
				setting?: { open?: () => void; openTabById?: (id: string) => void };
			}
		).setting;
		setting?.open?.();
		setting?.openTabById?.(this.manifest.id);
	}

	ensurePremiumFeatureAccess(featureId: string = PREMIUM_FEATURES.DOCUMENT_QUIZ): boolean {
		return ensureExamPremiumFeature(this.app, featureId);
	}

	onunload(): void {
		clearActiveWeaveParentFolder();
		this.officialApi = null;
	}

	/**
	 * Exam 从主插件 Weave Review 拆分：仅全家桶（weave-premium）可解锁，
	 * 并自动继承已安装 Weave Review 的全家桶授权。
	 */
	getLicensedProductId(): LicensedProduct {
		return LICENSED_PRODUCTS.EXAM;
	}

	getLocalLicenses(): LicenseInfo[] {
		if (!this.settings.licenseState || typeof this.settings.licenseState !== "object") {
			this.settings.licenseState = { localLicenses: [] };
		}
		if (!Array.isArray(this.settings.licenseState.localLicenses)) {
			this.settings.licenseState.localLicenses = [];
		}
		return this.settings.licenseState.localLicenses;
	}

	getInheritedLicenses(): LicenseInfo[] {
		if (this.settings.allowInheritedLicenses === false) {
			return [];
		}
		return getInheritedLicensesFromLegacyWeave(this.app);
	}

	getEffectiveLicenseState(): EffectiveLicenseState {
		return resolveEffectiveLicenseState({
			product: this.getLicensedProductId(),
			localLicenses: this.getLocalLicenses(),
			inheritedLicenses: this.getInheritedLicenses(),
		});
	}

	async persistLicenseSettings(): Promise<void> {
		this.syncLicenseSettings();
		await this.saveSettings();
		PremiumFeatureGuard.getInstance().applyResolvedLicenses({
			product: this.getLicensedProductId(),
			localLicenses: this.getLocalLicenses(),
			inheritedLicenses: this.getInheritedLicenses(),
		});
		emitExamPremiumUiStateChanged();
	}

	async refreshPremiumState(): Promise<void> {
		this.syncLicenseSettings();
		PremiumFeatureGuard.getInstance().applyResolvedLicenses({
			product: this.getLicensedProductId(),
			localLicenses: this.getLocalLicenses(),
			inheritedLicenses: this.getInheritedLicenses(),
		});
		await this.saveSettings();
		emitExamPremiumUiStateChanged();
	}

	private syncLicenseSettings(): boolean {
		const previousSnapshot = JSON.stringify({
			license: this.settings.license,
			licenseState: this.settings.licenseState,
		});
		const normalizedStore = normalizeLicenseStore(
			this.settings.license,
			this.settings.licenseState
		);
		this.settings.licenseState = normalizedStore;
		this.settings.license = getLegacyPrimaryLicense(normalizedStore.localLicenses);
		return (
			JSON.stringify({
				license: this.settings.license,
				licenseState: this.settings.licenseState,
			}) !== previousSnapshot
		);
	}

	getOfficialAPI(): WeaveExamOfficialApiFacade {
		if (!this.officialApi) {
			this.officialApi = new WeaveExamOfficialApiFacade(this);
		}
		return this.officialApi;
	}

	/** Apply saved UI language preference (same languages as Weave Review). */
	applyInterfaceLanguage(): void {
		const preference = normalizePluginUiLanguagePreference(this.settings.interfaceLanguage);
		this.settings.interfaceLanguage = preference;
		initI18n(preference);
		setInterfaceLanguagePreference(preference);
	}

	async loadSettings(): Promise<void> {
		const loaded = (await this.loadData()) as Partial<WeaveExamSettings> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, loaded ?? {});
		this.settings.interfaceLanguage = normalizePluginUiLanguagePreference(
			this.settings.interfaceLanguage
		);
		this.settings.examSources = normalizeExamSourceEntries(this.settings.examSources);
		this.settings.examMdOutputFolder = normalizePath(
			this.settings.examMdOutputFolder || "weave/exam"
		);
		this.settings.license = {
			...DEFAULT_LICENSE_INFO,
			...(this.settings.license ?? {}),
		};
		this.settings.licenseState = {
			...DEFAULT_LICENSE_STORE,
			...(this.settings.licenseState ?? {}),
			localLicenses: Array.isArray(this.settings.licenseState?.localLicenses)
				? this.settings.licenseState.localLicenses
				: [],
		};
		this.studyInterfaceViewPreferencesCache = normalizeStudyInterfaceViewPreferences(
			this.settings.studyInterfaceViewPreferences ??
				DEFAULT_STUDY_INTERFACE_VIEW_PREFERENCES
		);
		this.settings.studyInterfaceViewPreferences = {
			...this.studyInterfaceViewPreferencesCache,
		};
		this.settings.questionBankSessionDisplayMode = normalizeStudySessionDisplayMode(
			this.settings.questionBankSessionDisplayMode
		);
		this.settings.localState = normalizeExamLocalState(this.settings.localState);

		await this.ensureDefaultExamSourceIfPresent();
		await this.canonicalizeExamPathsInSettings();
	}

	/** 纠正 weave/exam vs Weave/exam 这类大小写漂移，避免扫描 miss。 */
	private async canonicalizeExamPathsInSettings(): Promise<void> {
		try {
			const beforeSources = JSON.stringify(this.settings.examSources ?? []);
			const beforeFolder = this.settings.examMdOutputFolder || "weave/exam";
			this.settings.examSources = canonicalizeExamSourceEntries(
				this.app,
				this.settings.examSources ?? []
			);
			this.settings.examMdOutputFolder = canonicalizeVaultPath(this.app, beforeFolder);
			const afterSources = JSON.stringify(this.settings.examSources ?? []);
			if (beforeSources !== afterSources || beforeFolder !== this.settings.examMdOutputFolder) {
				await this.saveSettings();
			}
		} catch {
			/* ignore */
		}
	}

	private async ensureDefaultExamSourceIfPresent(): Promise<void> {
		const folder = normalizePath(this.settings.examMdOutputFolder || "weave/exam");
		if ((this.settings.examSources?.length ?? 0) > 0) {
			return;
		}
		try {
			const exists = await this.app.vault.adapter.exists(folder);
			if (!exists) {
				return;
			}
			const canonical = canonicalizeVaultPath(this.app, folder);
			this.settings.examMdOutputFolder = canonical;
			this.settings.examSources = [
				{
					id: `folder:${canonical}`,
					type: "folder",
					path: canonical,
					includeSubfolders: true,
				},
			];
			await this.saveSettings();
		} catch {
			/* ignore */
		}
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		setActiveWeaveParentFolder(this.settings.weaveParentFolder);
	}

	/** Ensure exam runtime session storage (not Weave memory card DB). */
	async ensureExamRuntime(): Promise<void> {
		if (this.examSessionStorage) {
			return;
		}
		if (this.examRuntimeInitPromise) {
			return this.examRuntimeInitPromise;
		}
		this.examRuntimeInitPromise = this.initializeExamRuntimeInternal().finally(() => {
			this.examRuntimeInitPromise = null;
		});
		return this.examRuntimeInitPromise;
	}

	async requireExamRuntime(): Promise<boolean> {
		await this.ensureExamRuntime();
		return Boolean(this.examSessionStorage);
	}

	async ensureExamPlanService(): Promise<ExamPlanService> {
		if (!this.examPlanService) {
			this.examPlanService = new ExamPlanService(this.app);
		}
		await this.examPlanService.ensureLoaded();
		return this.examPlanService;
	}

	private async initializeExamRuntimeInternal(): Promise<void> {
		try {
			this.examSessionStorage = new ExamSessionStorage(this.app);
			await this.examSessionStorage.initialize();
		} catch (error) {
			logger.error("[WeaveExam] exam session storage init failed:", error);
			new Notice(
				i18n.t("views.questionBank.serviceInitTimeout") ||
					"Failed to initialize Weave Exam services"
			);
		}
	}

	private getDefaultStudyInterfaceViewPreferences(): StudyInterfaceViewPreferences {
		return normalizeStudyInterfaceViewPreferences(
			this.settings.studyInterfaceViewPreferences ??
				DEFAULT_STUDY_INTERFACE_VIEW_PREFERENCES
		);
	}

	getStudyInterfaceViewPreferences(): StudyInterfaceViewPreferences {
		if (this.studyInterfaceViewPreferencesCache) {
			return { ...this.studyInterfaceViewPreferencesCache };
		}
		return this.getDefaultStudyInterfaceViewPreferences();
	}

	private schedulePersistStudyInterfaceViewPreferences(): void {
		if (this.studyInterfaceViewPreferencesSaveTimer !== null) {
			window.clearTimeout(this.studyInterfaceViewPreferencesSaveTimer);
		}
		this.studyInterfaceViewPreferencesSaveTimer = window.setTimeout(() => {
			this.studyInterfaceViewPreferencesSaveTimer = null;
			void this.saveSettings().catch((error) => {
				logger.warn("[WeaveExam] persist study view preferences failed", error);
			});
		}, 400);
	}

	async flushStudyInterfaceViewPreferences(): Promise<void> {
		if (this.studyInterfaceViewPreferencesSaveTimer !== null) {
			window.clearTimeout(this.studyInterfaceViewPreferencesSaveTimer);
			this.studyInterfaceViewPreferencesSaveTimer = null;
		}
		if (!this.studyInterfaceViewPreferencesCache) {
			return;
		}
		await this.saveSettings();
	}

	async saveStudyInterfaceViewPreferences(
		preferences: Partial<StudyInterfaceViewPreferences>
	): Promise<void> {
		const nextPreferences = normalizeStudyInterfaceViewPreferences({
			...this.getDefaultStudyInterfaceViewPreferences(),
			...(this.studyInterfaceViewPreferencesCache ?? {}),
			...preferences,
		});
		this.studyInterfaceViewPreferencesCache = nextPreferences;
		this.settings.studyInterfaceViewPreferences = { ...nextPreferences };
		this.schedulePersistStudyInterfaceViewPreferences();
	}

	private getPluginLocalStateService(): PluginLocalStateService {
		if (!this.pluginLocalStateService) {
			this.pluginLocalStateService = new PluginLocalStateService(this.app);
		}
		return this.pluginLocalStateService;
	}

	getQuestionBankSessionModalSizeState(): StudySessionModalSizeState {
		if (!this.questionBankSessionModalSizeStateCache) {
			this.questionBankSessionModalSizeStateCache = {
				...STUDY_SESSION_MODAL_SIZE_DEFAULTS,
			};
		}
		return { ...this.questionBankSessionModalSizeStateCache };
	}

	async saveQuestionBankSessionModalSizeState(
		state: StudySessionModalSizeState
	): Promise<void> {
		const nextState = normalizeStudySessionModalSizeState(state);
		this.questionBankSessionModalSizeStateCache = nextState;
		await this.getPluginLocalStateService().saveQuestionBankSessionModalSizeState(nextState);
	}

	getQuestionBankSessionDisplayMode(): StudySessionDisplayMode {
		return normalizeStudySessionDisplayMode(
			this.settings.questionBankSessionDisplayMode ?? DEFAULT_STUDY_SESSION_DISPLAY_MODE
		);
	}

	getActiveQuestionBankSessionDisplayMode(): StudySessionDisplayMode {
		return resolveActiveStudySessionDisplayMode(this.getQuestionBankSessionDisplayMode(), {
			hasTabHost: hasQuestionBankSessionTabLeaves(this.app),
			isFloatHostOpen: isQuestionBankSessionModalOpen(),
			isMobile: Platform.isMobile,
			activeFloatPresentation: getQuestionBankSessionFloatPresentation(),
		});
	}

	async openQuestionBankSession(options: {
		bankId: string;
		bankName?: string;
		mode?: import("./types/question-bank-types").TestMode;
		config?: import("./types/question-bank-types").QuestionBankModeConfig;
		resumeBehavior?: import("./types/question-bank-types").QuestionBankResumeBehavior;
		questions?: import("./data/types").Card[];
		persistedSession?: import("./types/question-bank-types").PersistedTestSession;
	}): Promise<void> {
		await this.ensureExamRuntime();

		const documentQuizSessionId = parseDocumentQuizSessionIdFromBankId(options.bankId);
		if (!documentQuizSessionId) {
			new Notice("请从 Markdown 试卷打开考试会话。");
			return;
		}

		const displayMode = resolveEffectiveStudySessionDisplayMode(
			this.getQuestionBankSessionDisplayMode(),
			Platform.isMobile
		);

		if (displayMode === "tab") {
			await QuestionBankSessionModalController.getInstance().closeAsync({ force: true });
			await openDocumentQuizView(this, documentQuizSessionId);
			notifyStudySessionHostChanged();
			return;
		}

		const presentation = resolveStudySessionFloatPresentation(displayMode) ?? "modal";
		await QuestionBankSessionModalController.getInstance().open(this, {
			...options,
			presentation,
		});
		notifyStudySessionHostChanged();
	}

	async switchQuestionBankSessionDisplayMode(options: {
		displayMode: StudySessionDisplayMode;
		bankId: string;
		bankName?: string;
		mode?: import("./types/question-bank-types").TestMode;
		config?: import("./types/question-bank-types").QuestionBankModeConfig;
		questions?: import("./data/types").Card[];
	}): Promise<void> {
		if (Platform.isMobile) {
			return;
		}

		const nextMode = resolveEffectiveStudySessionDisplayMode(options.displayMode, false);
		const activeMode = this.getActiveQuestionBankSessionDisplayMode();
		if (nextMode === activeMode) {
			return;
		}

		this.settings.questionBankSessionDisplayMode = nextMode;
		await this.saveSettings();

		await QuestionBankSessionModalController.getInstance().closeAsync({ force: true });
		closeQuestionBankSessionTabLeaves(this.app);
		await new Promise<void>((resolve) => {
			window.setTimeout(resolve, 40);
		});

		await this.openQuestionBankSession({
			bankId: options.bankId,
			bankName: options.bankName,
			mode: options.mode,
			config: options.config,
			questions: options.questions,
			resumeBehavior: "resume",
		});
	}

}
