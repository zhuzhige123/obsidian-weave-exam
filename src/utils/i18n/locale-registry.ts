/**
 * Single source of truth for supported UI languages, host detection, and
 * per-locale missing-key fallback chains.
 *
 * Language set must stay in sync with Weave Review (main plugin):
 * zh-CN / en-US / es-ES / ru-RU / ja-JP / ko-KR (+ auto).
 */

import type { SupportedLanguage } from "./types";

export type { SupportedLanguage } from "./types";

/** Nested TS catalogs are authored only in these two locales. */
export type AuthoringLanguage = "zh-CN" | "en-US";

export const AUTHORING_LANGUAGES: readonly AuthoringLanguage[] = [
	"zh-CN",
	"en-US",
] as const;

/** Follow Obsidian host language, or pin plugin UI to a specific locale. */
export type PluginUiLanguagePreference = "auto" | SupportedLanguage;

/** Same order as Weave Review basic settings language dropdown. */
export const SUPPORTED_LANGUAGES: readonly SupportedLanguage[] = [
	"zh-CN",
	"en-US",
	"es-ES",
	"ru-RU",
	"ja-JP",
	"ko-KR",
] as const;

export const PLUGIN_UI_LANGUAGE_OPTIONS: PluginUiLanguagePreference[] = [
	"auto",
	...SUPPORTED_LANGUAGES,
];

/**
 * Missing-key fallback per locale.
 * - Additive locales fall back to en-US.
 * - en-US falls back to zh-CN for historical bilingual coverage.
 * - zh-CN has no fallback (return the raw key).
 */
const LOCALE_FALLBACK: Record<SupportedLanguage, SupportedLanguage | null> = {
	"zh-CN": null,
	"en-US": "zh-CN",
	"es-ES": "en-US",
	"ru-RU": "en-US",
	"ja-JP": "en-US",
	"ko-KR": "en-US",
};

/**
 * Native / fixed labels for the language picker (self-describing; no catalog dependency).
 * Matches Weave Review option set.
 */
export const LANGUAGE_OPTION_NATIVE_LABELS: Record<PluginUiLanguagePreference, string> = {
	auto: "跟随 Obsidian / Follow Obsidian",
	"zh-CN": "简体中文",
	"en-US": "English",
	"es-ES": "Español",
	"ru-RU": "Русский",
	"ja-JP": "日本語",
	"ko-KR": "한국어",
};

/** i18n key for the auto option; fixed locales use LANGUAGE_OPTION_NATIVE_LABELS. */
export const LANGUAGE_OPTION_LABEL_KEYS: Record<PluginUiLanguagePreference, string> = {
	auto: "examSettings.prefs.language.followObsidian",
	"zh-CN": "examSettings.prefs.language.followObsidian",
	"en-US": "examSettings.prefs.language.followObsidian",
	"es-ES": "examSettings.prefs.language.followObsidian",
	"ru-RU": "examSettings.prefs.language.followObsidian",
	"ja-JP": "examSettings.prefs.language.followObsidian",
	"ko-KR": "examSettings.prefs.language.followObsidian",
};

export function isSupportedLanguage(value: unknown): value is SupportedLanguage {
	return (
		typeof value === "string" &&
		(SUPPORTED_LANGUAGES as readonly string[]).includes(value)
	);
}

export function normalizePluginUiLanguagePreference(
	value: unknown
): PluginUiLanguagePreference {
	if (value === "auto") {
		return "auto";
	}
	if (isSupportedLanguage(value)) {
		return value;
	}
	return "auto";
}

export function getLocaleFallback(
	language: SupportedLanguage
): SupportedLanguage | null {
	return LOCALE_FALLBACK[language];
}

/**
 * Map an Obsidian / browser / moment language tag to a supported plugin locale.
 * Aligns with Weave Review `mapHostLocaleToSupportedLanguage`.
 */
export function resolveHostLanguage(
	raw: string | null | undefined
): SupportedLanguage | null {
	if (!raw) {
		return null;
	}

	const normalized = String(raw).trim().replace(/_/g, "-");
	if (!normalized) {
		return null;
	}

	const lower = normalized.toLowerCase();

	if (lower === "zh" || lower.startsWith("zh-")) {
		return "zh-CN";
	}
	if (lower === "ru" || lower.startsWith("ru-")) {
		return "ru-RU";
	}
	if (lower === "ja" || lower.startsWith("ja-")) {
		return "ja-JP";
	}
	if (lower === "ko" || lower.startsWith("ko-")) {
		return "ko-KR";
	}
	if (lower === "es" || lower.startsWith("es-")) {
		return "es-ES";
	}
	if (lower === "en" || lower.startsWith("en-")) {
		return "en-US";
	}

	return "en-US";
}
