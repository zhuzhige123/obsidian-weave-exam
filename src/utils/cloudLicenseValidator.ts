import { requestUrl, type RequestUrlResponse } from "obsidian";
import type { App } from "obsidian";
import { logger } from "../utils/logger";
import { vaultStorage } from "./vault-local-storage";
import {
	getLicenseCloudApiBaseUrls,
	isCloudLicenseConfigured,
	LICENSE_CLOUD_CACHE_DAYS,
} from "../config/license-cloud-config";
import { formatCloudLicenseApiError } from "./cloud-license-api-error";
import {
	isCloudLicenseNetworkError,
	isCloudLicenseServiceUnavailableStatus,
} from "./license-cloud-network";

const CLOUD_SERVICE_UNREACHABLE_MESSAGE = "无法连接激活服务，请检查网络后重试";

export interface CloudActivationResult {
	success: boolean;
	message?: string;
	devices_count?: number;
	max_devices?: number;
	replaced_old_device?: boolean;
	merged_previous_device?: boolean;
	device_already_registered?: boolean;
	expires_at?: string;
	sponsor_nickname?: string;
	sponsor_display?: "named" | "anonymous";
	error?: string;
	error_code?: string;
	is_network_error?: boolean;
}

export interface CloudValidationResult {
	valid: boolean;
	expires_at?: string;
	devices_count?: number;
	max_devices?: number;
	sponsor_nickname?: string;
	sponsor_display?: "named" | "anonymous";
	error?: string;
	is_network_error?: boolean;
}

function readCloudSponsorFields(data: Record<string, unknown>): {
	sponsor_nickname?: string;
	sponsor_display?: "named" | "anonymous";
} {
	const nickname =
		typeof data.sponsor_nickname === "string" ? data.sponsor_nickname.trim() : "";
	const displayRaw =
		typeof data.sponsor_display === "string" ? data.sponsor_display.trim() : "";
	const display =
		displayRaw === "named" || displayRaw === "anonymous" ? displayRaw : undefined;
	return {
		...(nickname ? { sponsor_nickname: nickname } : {}),
		...(display ? { sponsor_display: display } : {}),
	};
}

export interface CloudSponsorProfileResult {
	success: boolean;
	error?: string;
	is_network_error?: boolean;
	/** Endpoint missing on older cloud deploys — treat as soft OK locally. */
	unsupported?: boolean;
}

type TransportFailure = {
	kind: "transport";
	error: string;
	is_network_error: true;
};

function parseCloudResponseBody(
	response: RequestUrlResponse
): { data: Record<string, unknown> | null; parseError?: string } {
	const rawText = (response.text ?? "").trim();
	if (!rawText) {
		return { data: null, parseError: "云端返回为空" };
	}

	try {
		return { data: JSON.parse(rawText) as Record<string, unknown> };
	} catch (error) {
		logger.error("云端响应不是合法 JSON:", rawText.slice(0, 300), error);
		return {
			data: null,
			parseError: `云端返回格式异常（HTTP ${response.status}），请检查函数日志`,
		};
	}
}

function isRetryableTransportResponse(response: RequestUrlResponse): boolean {
	if (isCloudLicenseServiceUnavailableStatus(response.status)) {
		return true;
	}

	const rawText = (response.text ?? "").trim();
	if (!rawText) {
		return true;
	}

	try {
		const data = JSON.parse(rawText) as Record<string, unknown>;
		return data.error === "upstream unreachable";
	} catch {
		return response.status >= 500;
	}
}

function toTransportFailure(error: unknown, fallbackVerb: "激活" | "验证"): TransportFailure {
	const isNetworkError = isCloudLicenseNetworkError(error);
	return {
		kind: "transport",
		error: isNetworkError ? CLOUD_SERVICE_UNREACHABLE_MESSAGE : `${fallbackVerb}失败`,
		is_network_error: true,
	};
}

export class CloudLicenseValidator {
	private readonly cacheKey = "weave_cloud_cache";
	private app: App | null = null;

	setApp(app: App): void {
		this.app = app;
		vaultStorage.setApp(app);
	}

	isConfigured(): boolean {
		return isCloudLicenseConfigured();
	}

	private get cacheTTL(): number {
		return LICENSE_CLOUD_CACHE_DAYS * 24 * 60 * 60 * 1000;
	}

	private get apiBaseUrls(): string[] {
		return getLicenseCloudApiBaseUrls();
	}

	/**
	 * 激活设备（云端权威）
	 */
	async activate(
		activationCode: string,
		deviceFingerprint: string,
		email: string,
		platform: string,
		options?: {
			previousDeviceFingerprint?: string;
			sponsorNickname?: string;
			sponsorDisplayPreference?: "named" | "anonymous";
		}
	): Promise<CloudActivationResult> {
		if (!this.isConfigured()) {
			return {
				success: false,
				error: "云服务未配置，请联系插件维护者完成授权服务器部署",
				is_network_error: false,
			};
		}

		const previousDeviceFingerprint = String(options?.previousDeviceFingerprint || "").trim();
		const sponsorNickname = String(options?.sponsorNickname || "").trim();
		const sponsorDisplay = sponsorNickname
			? "named"
			: options?.sponsorDisplayPreference === "anonymous"
				? "anonymous"
				: "";
		const body = JSON.stringify({
			activation_code: activationCode,
			device_fingerprint: deviceFingerprint,
			email: email.toLowerCase().trim(),
			platform,
			...(previousDeviceFingerprint
				? { previous_device_fingerprint: previousDeviceFingerprint }
				: {}),
			...(sponsorNickname ? { sponsor_nickname: sponsorNickname } : {}),
			...(sponsorDisplay ? { sponsor_display: sponsorDisplay } : {}),
		});

		let lastTransportError = CLOUD_SERVICE_UNREACHABLE_MESSAGE;

		for (const baseUrl of this.apiBaseUrls) {
			try {
				const response = await requestUrl({
					url: `${baseUrl}/activate`,
					method: "POST",
					contentType: "application/json",
					body,
					throw: false,
				});

				if (isRetryableTransportResponse(response)) {
					lastTransportError = CLOUD_SERVICE_UNREACHABLE_MESSAGE;
					logger.warn(`激活入口不可达，尝试下一个: ${baseUrl} (HTTP ${response.status})`);
					continue;
				}

				const parsed = parseCloudResponseBody(response);
				if (!parsed.data) {
					lastTransportError = parsed.parseError || CLOUD_SERVICE_UNREACHABLE_MESSAGE;
					logger.warn(`激活入口响应异常，尝试下一个: ${baseUrl}`, parsed.parseError);
					continue;
				}
				const data = parsed.data;

				if (response.status !== 200 || !data.success) {
					return {
						success: false,
						error: formatCloudLicenseApiError(response, data, "激活"),
						error_code: typeof data.error_code === "string" ? data.error_code : undefined,
						is_network_error: false,
					};
				}

				this.clearCache();

				return {
					success: true,
					message: typeof data.message === "string" ? data.message : undefined,
					devices_count: typeof data.devices_count === "number" ? data.devices_count : undefined,
					max_devices: typeof data.max_devices === "number" ? data.max_devices : undefined,
					replaced_old_device: Boolean(data.replaced_old_device),
					merged_previous_device: Boolean(data.merged_previous_device),
					device_already_registered: Boolean(data.device_already_registered),
					expires_at: typeof data.expires_at === "string" ? data.expires_at : undefined,
					...readCloudSponsorFields(data),
				};
			} catch (error) {
				logger.error(`激活请求失败 (${baseUrl}):`, error);
				const transport = toTransportFailure(error, "激活");
				lastTransportError = transport.error;
			}
		}

		return {
			success: false,
			error: lastTransportError,
			is_network_error: true,
		};
	}

	/**
	 * Upsert sponsor thanks-list profile (nickname or anonymous).
	 * 404/405 → soft-success unsupported for local lock + later retry.
	 */
	async updateSponsorProfile(params: {
		activationCode: string;
		email: string;
		deviceFingerprint?: string;
		display: "named" | "anonymous";
		sponsorNickname?: string;
	}): Promise<CloudSponsorProfileResult> {
		if (!this.isConfigured()) {
			return {
				success: false,
				error: "云服务未配置",
				is_network_error: false,
			};
		}

		const body = JSON.stringify({
			activation_code: params.activationCode,
			email: params.email.toLowerCase().trim(),
			sponsor_display: params.display,
			...(params.deviceFingerprint
				? { device_fingerprint: params.deviceFingerprint }
				: {}),
			...(params.display === "named" && params.sponsorNickname
				? { sponsor_nickname: params.sponsorNickname }
				: {}),
		});

		let lastTransportError = CLOUD_SERVICE_UNREACHABLE_MESSAGE;
		let sawUnsupported = false;

		for (const baseUrl of this.apiBaseUrls) {
			try {
				const response = await requestUrl({
					url: `${baseUrl}/sponsor-profile`,
					method: "POST",
					contentType: "application/json",
					body,
					throw: false,
				});

				if (isRetryableTransportResponse(response)) {
					lastTransportError = CLOUD_SERVICE_UNREACHABLE_MESSAGE;
					logger.warn(
						`赞助人资料入口不可达，尝试下一个: ${baseUrl} (HTTP ${response.status})`
					);
					continue;
				}

				if (response.status === 404 || response.status === 405) {
					sawUnsupported = true;
					continue;
				}

				const parsed = parseCloudResponseBody(response);
				if (!parsed.data) {
					lastTransportError = parsed.parseError || CLOUD_SERVICE_UNREACHABLE_MESSAGE;
					continue;
				}
				const data = parsed.data;

				if (response.status !== 200 || data.success === false) {
					return {
						success: false,
						error: formatCloudLicenseApiError(response, data, "赞助人资料"),
						is_network_error: false,
					};
				}

				return { success: true };
			} catch (error) {
				logger.error(`赞助人资料请求失败 (${baseUrl}):`, error);
				lastTransportError = isCloudLicenseNetworkError(error)
					? CLOUD_SERVICE_UNREACHABLE_MESSAGE
					: "赞助人资料同步失败";
			}
		}

		if (sawUnsupported) {
			return { success: true, unsupported: true };
		}

		return {
			success: false,
			error: lastTransportError,
			is_network_error: true,
		};
	}

	/**
	 * 验证设备是否仍在授权列表
	 */
	async validate(
		activationCode: string,
		deviceFingerprint: string,
		email: string,
		options?: { bypassCache?: boolean }
	): Promise<CloudValidationResult> {
		if (!this.isConfigured()) {
			return {
				valid: false,
				error: "云服务未配置",
				is_network_error: false,
			};
		}

		if (!options?.bypassCache) {
			const cache = this.getCache();
			if (cache && this.isCacheValid(cache)) {
				return cache.result;
			}
		}

		const body = JSON.stringify({
			activation_code: activationCode,
			device_fingerprint: deviceFingerprint,
			email: email.toLowerCase().trim(),
		});

		let lastTransportError = CLOUD_SERVICE_UNREACHABLE_MESSAGE;

		for (const baseUrl of this.apiBaseUrls) {
			try {
				const response = await requestUrl({
					url: `${baseUrl}/validate`,
					method: "POST",
					contentType: "application/json",
					body,
					throw: false,
				});

				if (isRetryableTransportResponse(response)) {
					lastTransportError = CLOUD_SERVICE_UNREACHABLE_MESSAGE;
					logger.warn(`验证入口不可达，尝试下一个: ${baseUrl} (HTTP ${response.status})`);
					continue;
				}

				const parsed = parseCloudResponseBody(response);
				if (!parsed.data) {
					lastTransportError = parsed.parseError || CLOUD_SERVICE_UNREACHABLE_MESSAGE;
					logger.warn(`验证入口响应异常，尝试下一个: ${baseUrl}`, parsed.parseError);
					continue;
				}
				const data = parsed.data;

				if (response.status !== 200 || !data.valid) {
					return {
						valid: false,
						error: formatCloudLicenseApiError(response, data, "验证"),
						is_network_error: false,
					};
				}

				const result: CloudValidationResult = {
					valid: true,
					expires_at: typeof data.expires_at === "string" ? data.expires_at : undefined,
					devices_count: typeof data.devices_count === "number" ? data.devices_count : undefined,
					max_devices: typeof data.max_devices === "number" ? data.max_devices : undefined,
					...readCloudSponsorFields(data),
				};

				this.setCache(result);
				return result;
			} catch (error) {
				logger.error(`验证请求失败 (${baseUrl}):`, error);
				const transport = toTransportFailure(error, "验证");
				lastTransportError = transport.error;
			}
		}

		return {
			valid: false,
			error: lastTransportError,
			is_network_error: true,
		};
	}

	private getCache(): { result: CloudValidationResult; cached_at: number } | null {
		try {
			const cached = vaultStorage.getItem(this.cacheKey);
			if (!cached) {
				return null;
			}

			const parsed: unknown = JSON.parse(cached);
			if (!parsed || typeof parsed !== "object") {
				return null;
			}

			const record = parsed as Record<string, unknown>;
			if (typeof record.cached_at !== "number" || !record.result || typeof record.result !== "object") {
				return null;
			}

			return {
				result: record.result as CloudValidationResult,
				cached_at: record.cached_at,
			};
		} catch {
			return null;
		}
	}

	private isCacheValid(cache: { cached_at: number }): boolean {
		return Date.now() - cache.cached_at < this.cacheTTL;
	}

	private setCache(result: CloudValidationResult): void {
		try {
			vaultStorage.setItem(
				this.cacheKey,
				JSON.stringify({
					result,
					cached_at: Date.now(),
				})
			);
		} catch {
			// 忽略存储错误
		}
	}

	clearCache(): void {
		try {
			vaultStorage.removeItem(this.cacheKey);
		} catch {
			// 忽略
		}
	}
}
