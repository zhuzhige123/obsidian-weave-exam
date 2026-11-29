import type { App, WorkspaceLeaf } from "obsidian";
import { VIEW_TYPE_DOCUMENT_QUIZ } from "../../constants/weave-session-view-types";
import { logger } from "../logger";
import { notifyStudySessionHostChanged } from "../study/study-session-host-revision";
import { releaseActiveWorkspaceLeafBeforeDetach } from "../workspace-navigation";

type WorkspaceCompat = App["workspace"] & {
	iterateAllLeaves?: (callback: (leaf: WorkspaceLeaf) => void) => void;
};

/** Legacy .qbank tab id — keep closing old leaves without importing the deprecated constant. */
const LEGACY_QUESTION_BANK_VIEW_TYPE = "weave-question-bank-view";
const EXAM_SESSION_VIEW_TYPES = new Set([
	LEGACY_QUESTION_BANK_VIEW_TYPE,
	VIEW_TYPE_DOCUMENT_QUIZ,
]);

function isExamSessionLeaf(leaf: WorkspaceLeaf): boolean {
	try {
		return EXAM_SESSION_VIEW_TYPES.has(leaf.getViewState().type);
	} catch {
		return false;
	}
}

function collectExamSessionLeaves(app: App): WorkspaceLeaf[] {
	const workspace = app.workspace as WorkspaceCompat;
	const seen = new Set<WorkspaceLeaf>();
	const leaves: WorkspaceLeaf[] = [];

	const collect = (leaf: WorkspaceLeaf): void => {
		if (seen.has(leaf) || !isExamSessionLeaf(leaf)) {
			return;
		}
		seen.add(leaf);
		leaves.push(leaf);
	};

	if (typeof workspace.iterateAllLeaves === "function") {
		workspace.iterateAllLeaves(collect);
	}

	for (const viewType of EXAM_SESSION_VIEW_TYPES) {
		for (const leaf of app.workspace.getLeavesOfType(viewType)) {
			collect(leaf);
		}
	}

	return leaves;
}

/**
 * 关闭所有考试学习标签页（含 Markdown DocumentQuiz 标签页）。
 */
export function closeQuestionBankSessionTabLeaves(app: App): void {
	const leaves = collectExamSessionLeaves(app);
	if (leaves.length === 0) {
		return;
	}

	releaseActiveWorkspaceLeafBeforeDetach(app.workspace, leaves, "[QuestionBankSessionHost]");

	for (const leaf of leaves) {
		try {
			leaf.detach();
		} catch (error) {
			logger.warn("[QuestionBankSessionHost] leaf.detach failed:", error);
		}
	}

	for (const viewType of EXAM_SESSION_VIEW_TYPES) {
		try {
			app.workspace.detachLeavesOfType(viewType);
		} catch (error) {
			logger.warn("[QuestionBankSessionHost] detachLeavesOfType failed:", error);
		}
	}

	notifyStudySessionHostChanged();
}

export function hasQuestionBankSessionTabLeaves(app: App): boolean {
	return collectExamSessionLeaves(app).length > 0;
}
