import { App, normalizePath } from "obsidian";
import {
	EXAM_PLAN_STORE_VERSION,
	type ExamPlan,
	type ExamPlanStoreFile,
} from "../../types/exam-plan-types";
import { getV2PathsFromApp } from "../../config/paths";
import { DirectoryUtils } from "../../utils/directory-utils";
import { isRecord, parseJsonUnknown } from "../../utils/typed-json";
import { logger } from "../../utils/logger";

function isExamPlan(value: unknown): value is ExamPlan {
	if (!isRecord(value)) return false;
	return (
		typeof value.id === "string" &&
		typeof value.bankId === "string" &&
		typeof value.title === "string" &&
		isRecord(value.schedule) &&
		Array.isArray(value.sessions)
	);
}

/**
 * Exam plans live in the vault (weave/question-bank/…), not under the plugin install dir.
 */
export class ExamPlanStorage {
	constructor(private readonly app: App) {}

	getFilePath(): string {
		const path = getV2PathsFromApp(this.app).questionBank.examPlans;
		return normalizePath(path);
	}

	async loadPlans(): Promise<ExamPlan[]> {
		const filePath = this.getFilePath();
		try {
			const exists = await this.app.vault.adapter.exists(filePath);
			if (!exists) {
				logger.debug(`[ExamPlanStorage] 尚无安排文件: ${filePath}`);
				return [];
			}
			const parsed = parseJsonUnknown(await this.app.vault.adapter.read(filePath));
			if (!isRecord(parsed) || !Array.isArray(parsed.plans)) {
				logger.warn(`[ExamPlanStorage] 安排文件格式无效: ${filePath}`);
				return [];
			}
			const plans = parsed.plans.filter(isExamPlan);
			logger.debug(`[ExamPlanStorage] 从 ${filePath} 读取 ${plans.length} 份计划`);
			return plans;
		} catch (error) {
			logger.warn("[ExamPlanStorage] 读取考试安排失败", error);
			return [];
		}
	}

	async savePlans(plans: ExamPlan[]): Promise<void> {
		const filePath = this.getFilePath();
		const dir = filePath.replace(/[/\\][^/\\]+$/, "");
		if (!dir || dir === filePath) {
			throw new Error(`无效的考试安排路径: ${filePath}`);
		}
		await DirectoryUtils.ensureDirRecursive(this.app.vault.adapter, dir);
		const payload: ExamPlanStoreFile = {
			version: EXAM_PLAN_STORE_VERSION,
			plans,
		};
		await this.app.vault.adapter.write(filePath, `${JSON.stringify(payload, null, 2)}\n`);

		const exists = await this.app.vault.adapter.exists(filePath);
		if (!exists) {
			throw new Error(`考试安排写入后文件不存在: ${filePath}`);
		}
		logger.info(`[ExamPlanStorage] 已保存 ${plans.length} 份计划 → ${filePath}`);
	}
}
