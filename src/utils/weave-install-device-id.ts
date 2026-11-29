/**
 * Exam install-level device id (vault-scoped + in-process cache).
 *
 * Community-safe persistence:
 * 1. window cache — same Obsidian process, shared with other Weave plugins if loaded
 * 2. vault configDir file via adapter — no Electron fs / browser localStorage
 */

import type { App } from "obsidian";
import { normalizePath } from "obsidian";

const DEVICE_ID_FILE_NAME = "weave-install-device-id";
const GLOBAL_CACHE_KEY = "__weaveCrossPluginInstallDeviceId";

function getGlobalStore(): Record<string, unknown> {
	return window as unknown as Record<string, unknown>;
}

function readGlobalDeviceId(): string {
	const value = getGlobalStore()[GLOBAL_CACHE_KEY];
	return typeof value === "string" && value.trim().length >= 16 ? value.trim() : "";
}

function writeGlobalDeviceId(id: string): void {
	if (id) {
		getGlobalStore()[GLOBAL_CACHE_KEY] = id;
	}
}

function getVaultDeviceIdPath(app: App): string {
	return normalizePath(`${app.vault.configDir}/${DEVICE_ID_FILE_NAME}`);
}

async function readVaultDeviceId(app: App): Promise<string> {
	try {
		const adapter = app.vault.adapter;
		const filePath = getVaultDeviceIdPath(app);
		if (!(await adapter.exists(filePath))) {
			return "";
		}
		const existing = String(await adapter.read(filePath)).trim();
		return existing.length >= 16 ? existing : "";
	} catch {
		return "";
	}
}

async function writeVaultDeviceId(app: App, id: string): Promise<boolean> {
	if (!id) {
		return false;
	}
	try {
		const existing = await readVaultDeviceId(app);
		if (existing) {
			return true;
		}
		await app.vault.adapter.write(getVaultDeviceIdPath(app), id);
		return true;
	} catch {
		return false;
	}
}

function remember(id: string): string {
	if (!id) {
		return "";
	}
	writeGlobalDeviceId(id);
	return id;
}

async function loadOrCreateCrossPluginDeviceId(app?: App | null): Promise<string> {
	const fromGlobal = readGlobalDeviceId();
	if (fromGlobal) {
		return fromGlobal;
	}

	const fromVault = app ? await readVaultDeviceId(app) : "";
	if (fromVault) {
		return remember(fromVault);
	}

	const id = crypto.randomUUID();
	if (app && (await writeVaultDeviceId(app, id))) {
		const confirmed = (await readVaultDeviceId(app)) || id;
		return remember(confirmed);
	}

	// No vault yet (tests / early boot): keep process-local id only.
	return remember(id);
}

/**
 * 读取或创建跨插件共享设备 ID（同进程 window 缓存 + vault configDir 文件）。
 */
export async function getOrCreateCrossPluginDeviceId(app?: App | null): Promise<string> {
	return loadOrCreateCrossPluginDeviceId(app);
}

/** @internal test-only */
export function resetCrossPluginDeviceIdCacheForTests(): void {
	delete getGlobalStore()[GLOBAL_CACHE_KEY];
}
