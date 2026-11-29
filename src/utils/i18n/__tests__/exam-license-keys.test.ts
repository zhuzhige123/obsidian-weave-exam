import { describe, expect, it } from "vitest";
import { translations, translationOverrides } from "../resources";
import { mergeTranslationTrees } from "../merge-translation-trees";
import type { TranslationKey } from "../types";

function getNested(tree: TranslationKey, path: string): unknown {
	return path.split(".").reduce<unknown>((cursor, part) => {
		if (!cursor || typeof cursor !== "object") {
			return undefined;
		}
		return (cursor as TranslationKey)[part];
	}, tree);
}

describe("exam about.license i18n keys", () => {
	it("resolves status card and notices for zh-CN", () => {
		const zh = mergeTranslationTrees(
			translations["zh-CN"],
			translationOverrides["zh-CN"]
		);
		const keys = [
			"about.license.title",
			"about.license.purchaseLink",
			"about.license.notices.standaloneDescription",
			"about.license.statusCard.licenseType",
			"about.license.statusCard.sharedLicense",
			"about.license.statusCard.saveCode",
			"about.license.statusCard.deviceSeatHint",
			"about.license.statusCard.lifetimeBuyout",
			"about.license.activation.activateLicense",
			"about.license.activation.showHelp",
			"ir.premium.activationPrompt.gate.sponsorModeNamed",
			"ir.premium.activationPrompt.gate.sponsorModeAnonymous",
		];
		for (const key of keys) {
			const value = getNested(zh, key);
			expect(typeof value, key).toBe("string");
			expect(String(value).startsWith("about.license"), key).toBe(false);
			expect(String(value).startsWith("ir.premium"), key).toBe(false);
		}
	});
});
