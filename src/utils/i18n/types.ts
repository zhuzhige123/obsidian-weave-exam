export type SupportedLanguage = "zh-CN" | "en-US" | "ru-RU" | "ja-JP" | "ko-KR" | "es-ES";

export interface TranslationKey {
	[key: string]: string | TranslationKey;
}

export interface I18nConfig {
	defaultLanguage: SupportedLanguage;
	fallbackLanguage: SupportedLanguage;
	supportedLanguages: SupportedLanguage[];
}
