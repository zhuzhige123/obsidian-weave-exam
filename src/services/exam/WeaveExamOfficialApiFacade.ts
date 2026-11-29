import { normalizePath, TFile } from "obsidian";
import type WeaveExamPlugin from "../../main";
import { runDocumentQuizFlow } from "../document-quiz/DocumentQuizFlow";
import { migrateSelectedQBanksToMarkdown } from "../migration/qbank-to-md-migration";
import type { DocumentQuizItem } from "../../types/document-quiz-types";
import type { Card } from "../../data/types";
import { listExamScheduleBridgeEvents } from "./exam-schedule-events";
import { openStartExamLauncher } from "../../modals/StartExamLauncherModal";
import { openMdExamCardManagement } from "./open-md-exam-card-management";
import {
	canonicalizeExamSourceEntries,
	normalizeExamSourceEntries,
	type ExamSourceEntry,
} from "./exam-source-index";
import {
	loadExamMdManagementCards,
	serializeExamMdCards,
} from "./exam-md-management-cards";
import { startExamFromManagementCardUuids } from "./start-exam-from-management";
import { ExamSourcePickerModal } from "../../modals/ExamSourcePickerModal";
import { ensureExamPremiumFeature, PREMIUM_FEATURES } from "../premium/exam-premium";

/**
 * Minimal official API surface for Weave main-plugin bridges.
 */
export class WeaveExamOfficialApiFacade {
	constructor(private readonly plugin: WeaveExamPlugin) {}

	getPluginId(): string {
		return "weave-exam";
	}

	/** Vault folder for AI / migration exam Markdown output (default weave/exam). */
	getExamMdOutputFolder(): string {
		return normalizePath(this.plugin.settings.examMdOutputFolder || "weave/exam");
	}

	private ensurePremium(featureId: string = PREMIUM_FEATURES.DOCUMENT_QUIZ): boolean {
		return ensureExamPremiumFeature(this.plugin.app, featureId);
	}

	/**
	 * Ribbon / Review data-source entry: open card management on md 试题源.
	 * Does not start an exam session.
	 */
	async openMdExamCardSource(): Promise<void> {
		if (!this.ensurePremium(PREMIUM_FEATURES.DOCUMENT_QUIZ)) {
			return;
		}
		await this.plugin.requireExamRuntime();
		await openMdExamCardManagement(this.plugin.app);
	}

	/** @deprecated Prefer openMdExamCardSource — kept so older Review builds still open management. */
	async startExam(): Promise<void> {
		await this.openMdExamCardSource();
	}

	/**
	 * @deprecated Use openMdExamCardSource(). Kept so older Review builds that call openExamLibrary still open management.
	 */
	async openExamLibrary(): Promise<void> {
		await this.openMdExamCardSource();
	}

	/** Explicit parse-and-start launcher (secondary path). */
	async openStartExamLauncher(): Promise<void> {
		if (!this.ensurePremium(PREMIUM_FEATURES.DOCUMENT_QUIZ)) {
			return;
		}
		await this.plugin.requireExamRuntime();
		openStartExamLauncher(this.plugin);
	}

	getExamSources(): ExamSourceEntry[] {
		return canonicalizeExamSourceEntries(
			this.plugin.app,
			normalizeExamSourceEntries(this.plugin.settings.examSources)
		);
	}

	async saveExamSources(sources: ExamSourceEntry[]): Promise<ExamSourceEntry[]> {
		const next = canonicalizeExamSourceEntries(
			this.plugin.app,
			normalizeExamSourceEntries(sources)
		);
		this.plugin.settings.examSources = next;
		const primaryFolder = next.find((entry) => entry.type === "folder");
		if (primaryFolder) {
			this.plugin.settings.examMdOutputFolder = primaryFolder.path;
		}
		await this.plugin.saveSettings();
		return next;
	}

	/**
	 * Interactive multi-select folders/files for exam sources.
	 * Returns null if cancelled.
	 */
	async pickExamSources(options?: {
		initialSources?: ExamSourceEntry[];
	}): Promise<ExamSourceEntry[] | null> {
		if (!this.ensurePremium(PREMIUM_FEATURES.DOCUMENT_QUIZ)) {
			return null;
		}
		await this.plugin.requireExamRuntime();
		return new Promise((resolve) => {
			const modal = new ExamSourcePickerModal(this.plugin, {
				initialSources: options?.initialSources ?? this.getExamSources(),
				onConfirm: (sources) => {
					void (async () => {
						const saved = await this.saveExamSources(sources);
						resolve(saved);
					})();
				},
				onCancel: () => resolve(null),
			});
			modal.open();
		});
	}

	async loadExamMdCards(options?: {
		sources?: ExamSourceEntry[];
	}): Promise<{
		cards: Card[];
		sourceCount: number;
		noteCount: number;
		questionCount: number;
	}> {
		if (!this.ensurePremium(PREMIUM_FEATURES.DOCUMENT_QUIZ)) {
			return { cards: [], sourceCount: 0, noteCount: 0, questionCount: 0 };
		}
		await this.plugin.requireExamRuntime();
		const sources = options?.sources
			? canonicalizeExamSourceEntries(
					this.plugin.app,
					normalizeExamSourceEntries(options.sources)
				)
			: this.getExamSources();
		if (options?.sources) {
			await this.saveExamSources(sources);
		}
		const bundle = await loadExamMdManagementCards(this.plugin.app, sources);
		return {
			cards: serializeExamMdCards(bundle.cards),
			sourceCount: bundle.sourceCount,
			noteCount: bundle.noteCount,
			questionCount: bundle.questionCount,
		};
	}

	async startExamFromManagementCards(uuids: string[]): Promise<{ ok: boolean; reason?: string }> {
		if (!Array.isArray(uuids) || uuids.length === 0) {
			return { ok: false, reason: "empty" };
		}
		if (!this.ensurePremium(PREMIUM_FEATURES.DOCUMENT_QUIZ)) {
			return { ok: false, reason: "premium_required" };
		}
		await this.plugin.requireExamRuntime();
		const ok = await startExamFromManagementCardUuids(this.plugin, uuids);
		return ok ? { ok: true } : { ok: false, reason: "start_failed" };
	}

	async openDocumentQuiz(options?: {
		filePath?: string;
		selectionText?: string;
	}): Promise<void> {
		if (!this.ensurePremium(PREMIUM_FEATURES.DOCUMENT_QUIZ)) {
			return;
		}
		await this.plugin.requireExamRuntime();
		if (options?.filePath) {
			const file = this.plugin.app.vault.getAbstractFileByPath(options.filePath);
			if (file instanceof TFile) {
				await this.plugin.app.workspace.getLeaf(false).openFile(file);
			}
		}
		await runDocumentQuizFlow(this.plugin, {
			filePath: options?.filePath,
			selectionText: options?.selectionText,
		});
	}

	/**
	 * AI staging / structured items: write a temporary MD then open quiz flow.
	 * Phase 1: callers should prefer openDocumentQuiz on a vault note.
	 */
	async startExamFromItems(_items: DocumentQuizItem[]): Promise<{ ok: boolean; reason?: string }> {
		return {
			ok: false,
			reason: "startExamFromItems: write items to a Markdown note, then call openDocumentQuiz",
		};
	}

	async listExamScheduleEvents(options?: {
		fromMs?: number;
		toMs?: number;
		todayKey?: string;
		importantOnly?: boolean;
	}): Promise<unknown[]> {
		return listExamScheduleBridgeEvents(this.plugin, options);
	}

	/**
	 * Important Schedule bridge: mutate exam plans owned by weave-exam.
	 */
	async getExamPlanSession(params: {
		planId: string;
		sessionId: string;
	}): Promise<{ dateKey: string; timeOfDay: string | null } | null> {
		const planId = String(params.planId || "").trim();
		const sessionId = String(params.sessionId || "").trim();
		if (!planId || !sessionId) {
			return null;
		}
		const planService = await this.plugin.ensureExamPlanService();
		const plan = planService.getPlanById(planId);
		const session = plan?.sessions.find((item) => item.id === sessionId);
		if (!session) {
			return null;
		}
		return {
			dateKey: session.dateKey,
			timeOfDay: session.timeOfDay ?? null,
		};
	}

	async deleteExamPlanSession(params: {
		planId: string;
		sessionId: string;
	}): Promise<{ ok: boolean; reason?: string }> {
		const planId = String(params.planId || "").trim();
		const sessionId = String(params.sessionId || "").trim();
		if (!planId || !sessionId) {
			return { ok: false, reason: "invalid_params" };
		}
		const planService = await this.plugin.ensureExamPlanService();
		await planService.deleteSession(planId, sessionId);
		this.plugin.app.workspace.trigger("Weave:data-changed");
		return { ok: true };
	}

	async deleteExamPlan(params: {
		planId: string;
	}): Promise<{ ok: boolean; reason?: string }> {
		const planId = String(params.planId || "").trim();
		if (!planId) {
			return { ok: false, reason: "invalid_params" };
		}
		const planService = await this.plugin.ensureExamPlanService();
		await planService.deletePlanById(planId);
		this.plugin.app.workspace.trigger("Weave:data-changed");
		return { ok: true };
	}

	async updateExamPlanSessionSchedule(params: {
		planId: string;
		sessionId: string;
		dateKey: string;
		timeOfDay: string | null;
	}): Promise<{ ok: boolean; reason?: string }> {
		const planId = String(params.planId || "").trim();
		const sessionId = String(params.sessionId || "").trim();
		const dateKey = String(params.dateKey || "").trim();
		if (!planId || !sessionId || !dateKey) {
			return { ok: false, reason: "invalid_params" };
		}
		const planService = await this.plugin.ensureExamPlanService();
		const updated = await planService.updateSessionSchedule(planId, sessionId, {
			dateKey,
			timeOfDay: params.timeOfDay,
		});
		if (!updated) {
			return { ok: false, reason: "not_found" };
		}
		this.plugin.app.workspace.trigger("Weave:data-changed");
		return { ok: true };
	}

	/**
	 * Migrate explicit qbank paths only. Pass logical `.qbank` paths or `.qbank.bak` paths.
	 * Does not scan-and-migrate everything automatically.
	 */
	async migrateQBanks(
		selectedPaths: string[]
	): Promise<{ migrated: number; errors: string[]; missingCardCount: number }> {
		if (!this.ensurePremium(PREMIUM_FEATURES.DOCUMENT_QUIZ)) {
			return { migrated: 0, errors: ["premium_required"], missingCardCount: 0 };
		}
		return migrateSelectedQBanksToMarkdown(this.plugin, selectedPaths, { quiet: true });
	}
}
