import { App } from "obsidian";
import type { ExamPlan, ExamPlanSession } from "../../types/exam-plan-types";
import { ExamPlanStorage } from "./ExamPlanStorage";
import { logger } from "../../utils/logger";

/**
 * 考试安排服务：一题组最多一份进行中计划（新计划替换旧计划）。
 */
export class ExamPlanService {
	private readonly storage: ExamPlanStorage;
	private plans: ExamPlan[] = [];
	private loaded = false;
	private loadPromise: Promise<void> | null = null;

	constructor(app: App) {
		this.storage = new ExamPlanStorage(app);
	}

	async ensureLoaded(): Promise<void> {
		if (this.loaded) return;
		if (this.loadPromise) {
			await this.loadPromise;
			return;
		}
		this.loadPromise = (async () => {
			this.plans = await this.storage.loadPlans();
			this.loaded = true;
		})().finally(() => {
			this.loadPromise = null;
		});
		await this.loadPromise;
	}

	getAllPlans(): ExamPlan[] {
		return this.plans.slice();
	}

	getPlanById(planId: string): ExamPlan | null {
		return this.plans.find((p) => p.id === planId) ?? null;
	}

	getPlanByBankId(bankId: string): ExamPlan | null {
		return this.plans.find((p) => p.bankId === bankId) ?? null;
	}

	async replacePlan(plan: ExamPlan): Promise<void> {
		await this.ensureLoaded();
		const next = this.plans.filter((p) => p.bankId !== plan.bankId && p.id !== plan.id);
		next.push(plan);
		this.plans = next;
		await this.storage.savePlans(this.plans);
		// 写后保持内存与磁盘一致标记，避免后续误以为未加载
		this.loaded = true;
	}

	async deletePlanForBank(bankId: string): Promise<void> {
		await this.ensureLoaded();
		const before = this.plans.length;
		this.plans = this.plans.filter((p) => p.bankId !== bankId);
		if (this.plans.length === before) {
			return;
		}
		await this.storage.savePlans(this.plans);
	}

	async deletePlanById(planId: string): Promise<void> {
		await this.ensureLoaded();
		const before = this.plans.length;
		this.plans = this.plans.filter((p) => p.id !== planId);
		if (this.plans.length === before) {
			return;
		}
		await this.storage.savePlans(this.plans);
	}

	/** 删除单场；若计划已无场次则删除整份计划 */
	async deleteSession(planId: string, sessionId: string): Promise<void> {
		await this.ensureLoaded();
		const plan = this.plans.find((p) => p.id === planId);
		if (!plan) return;
		plan.sessions = plan.sessions.filter((s) => s.id !== sessionId);
		if (plan.sessions.length === 0) {
			this.plans = this.plans.filter((p) => p.id !== planId);
		} else {
			plan.sessions = plan.sessions.map((session, index) => ({
				...session,
				index: index + 1,
			}));
			plan.schedule = {
				...plan.schedule,
				sessionCount: plan.sessions.length,
			};
			plan.updatedAt = new Date().toISOString();
		}
		await this.storage.savePlans(this.plans);
	}

	/** 只更新单场日期/时刻 */
	async updateSessionSchedule(
		planId: string,
		sessionId: string,
		next: { dateKey: string; timeOfDay: string | null }
	): Promise<ExamPlan | null> {
		await this.ensureLoaded();
		const plan = this.plans.find((p) => p.id === planId);
		if (!plan) return null;
		const session = plan.sessions.find((s) => s.id === sessionId);
		if (!session) return null;
		session.dateKey = next.dateKey;
		session.timeOfDay = next.timeOfDay?.trim() ? next.timeOfDay.trim() : null;
		plan.sessions.sort((a, b) => {
			if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
			return (a.timeOfDay || "").localeCompare(b.timeOfDay || "");
		});
		plan.sessions = plan.sessions.map((item, index) => ({
			...item,
			index: index + 1,
		}));
		plan.updatedAt = new Date().toISOString();
		await this.storage.savePlans(this.plans);
		return plan;
	}

	async updateSessionStatus(
		planId: string,
		sessionId: string,
		status: ExamPlanSession["status"]
	): Promise<ExamPlan | null> {
		await this.ensureLoaded();
		const plan = this.plans.find((p) => p.id === planId);
		if (!plan) return null;
		const session = plan.sessions.find((s) => s.id === sessionId);
		if (!session) return null;
		session.status = status;
		session.completedAt = status === "completed" ? new Date().toISOString() : undefined;
		plan.updatedAt = new Date().toISOString();
		await this.storage.savePlans(this.plans);
		return plan;
	}

	async reload(): Promise<void> {
		this.loaded = false;
		try {
			await this.ensureLoaded();
		} catch (error) {
			logger.warn("[ExamPlanService] 重新加载失败", error);
			this.plans = [];
			this.loaded = true;
		}
	}
}
