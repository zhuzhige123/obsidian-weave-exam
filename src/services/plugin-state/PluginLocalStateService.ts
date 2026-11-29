/**
 * Exam plugin-local UI state helpers.
 * Backed by vaultStorage → data.json localState.kv.
 */
import type { App } from "obsidian";
import { vaultStorage } from "../../utils/vault-local-storage";
import { logger } from "../../utils/logger";
import {
	normalizeStudySessionModalSizeState,
	type StudySessionModalSizeState,
} from "../../utils/study/study-session-modal-size";

export type { StudySessionModalSizeState } from "../../utils/study/study-session-modal-size";

const QUESTION_BANK_SESSION_MODAL_SIZE_STATE_KEY = "weave-question-bank-session-modal-size-state";
const STUDY_SESSION_MODAL_SIZE_STATE_KEY = "weave-study-session-modal-size-state";

export class PluginLocalStateService {
	constructor(private app: App) {}

	async loadManagedJsonEntry<T>(key: string): Promise<T | null> {
		await vaultStorage.initialize(this.app);
		try {
			const raw = vaultStorage.getItem(key);
			if (!raw) {
				return null;
			}
			return JSON.parse(raw) as T;
		} catch (error) {
			logger.warn(`[PluginLocalState] JSON 本地状态解析失败: ${key}`, error);
			return null;
		}
	}

	async saveManagedJsonEntry(key: string, value: unknown): Promise<void> {
		await vaultStorage.initialize(this.app);
		vaultStorage.setItem(key, JSON.stringify(value));
		await vaultStorage.flush();
	}

	async removeManagedJsonEntry(key: string): Promise<void> {
		await vaultStorage.initialize(this.app);
		vaultStorage.removeItem(key);
		await vaultStorage.flush();
	}

	async loadStudySessionModalSizeState(): Promise<StudySessionModalSizeState | null> {
		const state = await this.loadManagedJsonEntry<unknown>(STUDY_SESSION_MODAL_SIZE_STATE_KEY);
		if (state == null) {
			return null;
		}
		return normalizeStudySessionModalSizeState(state);
	}

	async saveStudySessionModalSizeState(state: unknown): Promise<void> {
		await this.saveManagedJsonEntry(
			STUDY_SESSION_MODAL_SIZE_STATE_KEY,
			normalizeStudySessionModalSizeState(state)
		);
	}

	async loadQuestionBankSessionModalSizeState(): Promise<StudySessionModalSizeState | null> {
		const state = await this.loadManagedJsonEntry<unknown>(
			QUESTION_BANK_SESSION_MODAL_SIZE_STATE_KEY
		);
		if (state == null) {
			return null;
		}
		return normalizeStudySessionModalSizeState(state);
	}

	async saveQuestionBankSessionModalSizeState(state: unknown): Promise<void> {
		await this.saveManagedJsonEntry(
			QUESTION_BANK_SESSION_MODAL_SIZE_STATE_KEY,
			normalizeStudySessionModalSizeState(state)
		);
	}
}
