/**
 * Vault-scoped plugin local key/value storage.
 *
 * Exam stores managed entries inside data.json → localState.kv
 * (Obsidian loadData / saveData). No state/ folder under the plugin install dir.
 */

import type { App } from "obsidian";
import { ExamPluginDataStore } from "../services/plugin-state/exam-plugin-data-store";
import { logger } from "./logger";
import type { WeaveTimerHandle } from "../types/timer-handle.js";

const MANAGED_PREFIXES = ["weave-", "weave_", "attachment_"] as const;
const PERSIST_DELAY_MS = 150;

class VaultLocalStorage {
	private app: App | null = null;
	private entries: Record<string, string> = {};
	private initializePromise: Promise<void> | null = null;
	private persistPromise: Promise<void> = Promise.resolve();
	private persistTimer: WeaveTimerHandle | null = null;
	private dirty = false;

	setApp(app: App): void {
		this.app = app;
	}

	async initialize(app: App): Promise<void> {
		if (this.app !== app || !this.initializePromise) {
			this.setApp(app);
			this.initializePromise = this.loadFromDataStore();
		}
		await this.initializePromise;
	}

	getItem(key: string): string | null {
		if (!this.isManagedKey(key)) {
			return null;
		}
		return typeof this.entries[key] === "string" ? this.entries[key] : null;
	}

	setItem(key: string, value: string): void {
		if (!this.isManagedKey(key)) {
			return;
		}
		this.entries[key] = value;
		this.schedulePersist();
	}

	removeItem(key: string): void {
		if (!this.isManagedKey(key)) {
			return;
		}
		delete this.entries[key];
		this.schedulePersist();
	}

	getKeysWithPrefix(prefix: string): string[] {
		const keys: string[] = [];
		for (const key of Object.keys(this.entries)) {
			if (key.startsWith(prefix)) {
				keys.push(key);
			}
		}
		return keys;
	}

	async flush(): Promise<void> {
		if (this.persistTimer !== null) {
			window.clearTimeout(this.persistTimer);
			this.persistTimer = null;
		}
		await this.persistPendingEntries();
	}

	resetForTests(): void {
		if (this.persistTimer !== null) {
			window.clearTimeout(this.persistTimer);
			this.persistTimer = null;
		}
		this.app = null;
		this.entries = {};
		this.initializePromise = null;
		this.persistPromise = Promise.resolve();
		this.dirty = false;
	}

	private isManagedKey(key: string): boolean {
		return MANAGED_PREFIXES.some((prefix) => key.startsWith(prefix));
	}

	private schedulePersist(): void {
		this.dirty = true;
		if (this.persistTimer !== null) {
			return;
		}
		this.persistTimer = window.setTimeout(() => {
			this.persistTimer = null;
			void this.persistPendingEntries();
		}, PERSIST_DELAY_MS);
	}

	private async loadFromDataStore(): Promise<void> {
		try {
			this.entries = ExamPluginDataStore.getInstance().getKv();
		} catch (error) {
			logger.warn("[VaultLocalStorage] 读取 data.json localState.kv 失败:", error);
			this.entries = {};
		}
	}

	private async persistPendingEntries(): Promise<void> {
		if (!this.app || !this.dirty) {
			await this.persistPromise;
			return;
		}

		const snapshot = { ...this.entries };
		this.dirty = false;

		this.persistPromise = this.persistPromise.then(async () => {
			try {
				await ExamPluginDataStore.getInstance().replaceKv(snapshot);
			} catch (error) {
				logger.warn("[VaultLocalStorage] 写入 data.json localState.kv 失败:", error);
				this.dirty = true;
				this.schedulePersist();
			}
		});

		await this.persistPromise;
	}
}

export const vaultStorage = new VaultLocalStorage();
