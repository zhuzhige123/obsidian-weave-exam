import { LICENSE_CLOUD_MAX_DEVICES } from "../config/license-cloud-config";
import type { LicenseInfo } from "../types/license";
import { isLegacyWeaveProductId } from "./license-state";

export interface LicenseDeviceStats {
	used: number;
	max: number;
}

export function isWeavePrimaryLicense(license: LicenseInfo | null | undefined): boolean {
	if (!license) {
		return false;
	}

	return (
		isLegacyWeaveProductId(license.issuedProductId) ||
		Boolean(license.entitlements?.includes("weave-premium"))
	);
}

export function getLicenseDeviceStats(
	license: LicenseInfo | null | undefined
): LicenseDeviceStats | null {
	if (!license?.isActivated) {
		return null;
	}

	const max =
		license.cloudSync?.devicesMax ?? license.maxDevices ?? LICENSE_CLOUD_MAX_DEVICES;

	if (typeof license.cloudSync?.devicesUsed === "number") {
		return { used: license.cloudSync.devicesUsed, max };
	}

	if (license.boundEmail) {
		return { used: 1, max };
	}

	return null;
}

export function resolveLicenseDeviceStats(
	license: LicenseInfo | null | undefined,
	_app?: unknown
): LicenseDeviceStats | null {
	if (!license?.isActivated) {
		return null;
	}

	return getLicenseDeviceStats(license);
}

export type LicenseDevicePoolKind = "cloud" | "local" | "suite" | "unknown";

export function resolveLicenseDevicePoolKind(
	license: LicenseInfo | null | undefined
): LicenseDevicePoolKind {
	if (!license?.isActivated) {
		return "unknown";
	}
	const entitlements = (license.entitlements ?? []) as string[];
	if (entitlements.includes("weave-series") || entitlements.includes("suite")) {
		return "suite";
	}
	if (license.cloudSync) {
		return "cloud";
	}
	return "local";
}

export function formatLicenseDeviceStats(stats: LicenseDeviceStats): string {
	return `${stats.used}/${stats.max}`;
}
