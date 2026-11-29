import type WeaveExamPlugin from "../main";
import { openQBankToMdMigrationModal } from "../modals/QBankToMdMigrationModal";
import { ensureExamPremiumFeature, PREMIUM_FEATURES } from "../services/premium/exam-premium";

export function registerQBankMigrationCommand(plugin: WeaveExamPlugin): void {
	plugin.addCommand({
		id: "migrate-qbank-to-markdown",
		name: "Weave Exam: Migrate .qbank files to Markdown",
		callback: () => {
			if (!ensureExamPremiumFeature(plugin.app, PREMIUM_FEATURES.DOCUMENT_QUIZ)) {
				return;
			}
			openQBankToMdMigrationModal(plugin);
		},
	});
}
