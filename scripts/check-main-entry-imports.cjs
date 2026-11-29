#!/usr/bin/env node
/**
 * Prevent Weave Exam startup/i18n entries from pulling IR / EPUB / memory-study residue.
 */
const fs = require("node:fs");
const path = require("node:path");

const repoRoot = path.resolve(__dirname, "..");
const entryFiles = [
	path.join(repoRoot, "src", "main.ts"),
	path.join(repoRoot, "src", "utils", "i18n", "resources.ts"),
];
const srcRoot = path.join(repoRoot, "src");

const forbiddenPathFragments = [
	"/services/incremental-reading/",
	"/components/incremental-reading/",
	"/services/epub-integration/vendor/",
	"/views/IRDeckView",
	"/views/IRCalendarView",
	"/views/StudyView",
	"/views/WDeckView",
	"/views/WeaveView",
	"/views/ImportantScheduleView",
	"/components/premium/IRPremiumFeaturePopover",
	"/services/important-schedule/",
	"foliate-js/",
	"FoliateVaultPublicationParser",
	"IrEpubPublicationTocParser",
];

function resolveImport(fromFile, spec) {
	if (!spec.startsWith(".") && !spec.startsWith("/")) {
		return null;
	}
	const baseDir = path.dirname(fromFile);
	const raw = spec.startsWith("/") ? path.join(srcRoot, spec.slice(1)) : path.resolve(baseDir, spec);
	const candidates = [
		raw,
		`${raw}.ts`,
		`${raw}.svelte`,
		`${raw}.js`,
		path.join(raw, "index.ts"),
	];
	for (const candidate of candidates) {
		if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
			return candidate;
		}
	}
	return null;
}

function parseImports(filePath) {
	const content = fs.readFileSync(filePath, "utf8");
	const imports = [];
	const staticImport = /import\s+(?:type\s+)?[^'";]+['"]([^'"]+)['"]/g;
	const dynamicImport = /import\(\s*['"]([^'"]+)['"]\s*\)/g;
	let match;
	while ((match = staticImport.exec(content))) {
		imports.push(match[1]);
	}
	while ((match = dynamicImport.exec(content))) {
		imports.push(match[1]);
	}
	return imports;
}

function walkReachable(startFile) {
	const queue = [startFile];
	const visited = new Set();
	const violations = [];

	while (queue.length > 0) {
		const current = queue.pop();
		if (visited.has(current)) {
			continue;
		}
		visited.add(current);

		const normalized = current.split(path.sep).join("/");
		for (const fragment of forbiddenPathFragments) {
			if (normalized.includes(fragment)) {
				violations.push(normalized);
			}
		}

		for (const spec of parseImports(current)) {
			const resolved = resolveImport(current, spec);
			if (resolved && !visited.has(resolved)) {
				queue.push(resolved);
			}
		}
	}

	return [...new Set(violations)];
}

const allViolations = [];
for (const entryFile of entryFiles) {
	if (!fs.existsSync(entryFile)) {
		console.error(`[check-main-entry-imports] Missing entry: ${entryFile}`);
		process.exit(1);
	}
	for (const file of walkReachable(entryFile)) {
		allViolations.push({ entry: path.relative(repoRoot, entryFile), file });
	}
}

if (allViolations.length > 0) {
	console.error("[check-main-entry-imports] Forbidden modules reachable from startup/i18n entries:");
	for (const violation of allViolations) {
		console.error(`  - ${violation.file} (via ${violation.entry})`);
	}
	process.exit(1);
}

console.log(
	"[check-main-entry-imports] OK: no forbidden IR/EPUB/memory residue reachable from exam entries"
);
