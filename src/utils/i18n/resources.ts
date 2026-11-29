import type { SupportedLanguage, TranslationKey } from "./types";
import { examTranslationCatalog } from "./resources/exam-catalog.generated";
import { examSettingsUiOverrides } from "./resources/exam-settings-ui";

/**
 * Exam i18n base catalog (slim, generated from used keys).
 * Source of truth: `resources/exam-catalog.generated.ts`.
 * Validate coverage: `node scripts/extract-used-i18n-keys.cjs` then
 * `npx vite-node --config vitest.config.ts scripts/generate-exam-i18n-slim.mts`.
 */
export const translations: Record<SupportedLanguage, TranslationKey> = examTranslationCatalog;

/** Settings shell / basic-tab strings (hand-maintained; merged over slim catalog). */
export const translationOverrides: Partial<Record<SupportedLanguage, TranslationKey>> = {
	"zh-CN": examSettingsUiOverrides["zh-CN"],
	"en-US": examSettingsUiOverrides["en-US"],
	"ru-RU": examSettingsUiOverrides["ru-RU"],
	"ja-JP": examSettingsUiOverrides["ja-JP"],
	"ko-KR": examSettingsUiOverrides["ko-KR"],
	"es-ES": examSettingsUiOverrides["es-ES"],
};
