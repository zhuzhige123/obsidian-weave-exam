/**
 * 云端许可证 API 配置
 *
 * 主入口：Cloudflare Worker（海外可达）
 * 备用：阿里云杭州函数计算（国内直连）
 * 本地调试可先运行 cloud-license-service：npm run dev，再设为 http://127.0.0.1:8787
 */
export const LICENSE_CLOUD_API_BASE_URL =
	"https://weave-license-gateway.tutaoyuan8.workers.dev";

/** 主入口不可达时依次尝试的备用地址（无尾部斜杠） */
export const LICENSE_CLOUD_API_FALLBACK_BASE_URLS = [
	"https://weave-c-license-emylixqfay.cn-hangzhou.fcapp.run",
] as const;

/** 定期云端复检间隔（天） */
export const LICENSE_CLOUD_REVALIDATION_DAYS = 7;

/** 产品标准：每台许可证最多 5 台物理设备（早期码内嵌 3 会在云端/插件侧自动提升到 5） */
export const LICENSE_CLOUD_MAX_DEVICES = 5;

/** 插件端验证结果本地缓存（天），弱网时减少请求 */
export const LICENSE_CLOUD_CACHE_DAYS = 7;

function normalizeApiBaseUrl(url: string): string {
	return url.trim().replace(/\/+$/, "");
}

function isUsableCloudLicenseUrl(url: string): boolean {
	const normalized = normalizeApiBaseUrl(url);
	if (!normalized) {
		return false;
	}
	if (/YOUR_FC|REPLACE_ME|example\.com/i.test(normalized)) {
		return false;
	}
	return (
		normalized.startsWith("https://") ||
		normalized.startsWith("http://127.0.0.1") ||
		normalized.startsWith("http://localhost")
	);
}

export function isCloudLicenseConfigured(): boolean {
	return isUsableCloudLicenseUrl(LICENSE_CLOUD_API_BASE_URL);
}

export function getLicenseCloudApiBaseUrl(): string {
	return normalizeApiBaseUrl(LICENSE_CLOUD_API_BASE_URL);
}

/**
 * 按优先级返回可用云端入口：主地址在前，备用地址去重后跟在后面。
 */
export function getLicenseCloudApiBaseUrls(): string[] {
	const urls: string[] = [];
	const seen = new Set<string>();

	for (const candidate of [LICENSE_CLOUD_API_BASE_URL, ...LICENSE_CLOUD_API_FALLBACK_BASE_URLS]) {
		if (!isUsableCloudLicenseUrl(candidate)) {
			continue;
		}
		const normalized = normalizeApiBaseUrl(candidate);
		if (seen.has(normalized)) {
			continue;
		}
		seen.add(normalized);
		urls.push(normalized);
	}

	return urls;
}
