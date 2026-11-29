export type DocumentQuizStructureIssueKind =
	| "block_id_mid_sentence"
	| "malformed_delimiter"
	| "legacy_arrow_delimiter"
	| "block_id_on_divider";

export interface DocumentQuizStructureIssue {
	kind: DocumentQuizStructureIssueKind;
	line: number;
	snippet: string;
}

const BLOCK_ID_MID_LINE_REGEX = /[^\s]\s+\^[a-zA-Z0-9_-]+\s*$/;
const MALFORMED_DELIMITER_REGEX = /^<\s*\^/;
const LEGACY_ARROW_DELIMITER_REGEX = /^->\s*$/;
const BLOCK_ID_ON_DIVIDER_REGEX = /^---div---\s+\^/;

/**
 * 扫描笔记中可能由历史写回错误造成的结构问题。
 * 仅用于提示，不自动修改用户笔记。
 */
export function scanDocumentQuizStructureIssues(content: string): DocumentQuizStructureIssue[] {
	const issues: DocumentQuizStructureIssue[] = [];
	const lines = content.split("\n");

	for (let index = 0; index < lines.length; index++) {
		const line = lines[index] ?? "";
		const trimmed = line.trim();
		const lineNo = index + 1;

		if (trimmed === "<->") {
			continue;
		}

		if (MALFORMED_DELIMITER_REGEX.test(trimmed)) {
			issues.push({
				kind: "malformed_delimiter",
				line: lineNo,
				snippet: trimmed.slice(0, 80),
			});
			continue;
		}

		if (LEGACY_ARROW_DELIMITER_REGEX.test(trimmed)) {
			issues.push({
				kind: "legacy_arrow_delimiter",
				line: lineNo,
				snippet: trimmed,
			});
			continue;
		}

		if (BLOCK_ID_ON_DIVIDER_REGEX.test(trimmed)) {
			issues.push({
				kind: "block_id_on_divider",
				line: lineNo,
				snippet: trimmed.slice(0, 80),
			});
			continue;
		}

		if (BLOCK_ID_MID_LINE_REGEX.test(line)) {
			issues.push({
				kind: "block_id_mid_sentence",
				line: lineNo,
				snippet: trimmed.slice(0, 80),
			});
			continue;
		}
	}

	return issues;
}

export function hasDocumentQuizStructureIssues(content: string): boolean {
	return scanDocumentQuizStructureIssues(content).length > 0;
}
