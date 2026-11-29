/**
 * Convert ExamPlan sessions into Important Schedule event payloads for Weave Review.
 * Shape mirrors main-plugin ImportantScheduleEvent (source=exam).
 */
import type WeaveExamPlugin from "../../main";
import type { ExamPlan, ExamPlanSession } from "../../types/exam-plan-types";
import { getExamTimeLimitMinutes } from "../../utils/question-bank/normalize-question-bank-mode-config";

export type ExamScheduleBridgeEvent = {
	id: string;
	source: "exam";
	title: string;
	subtitle?: string;
	dateKey: string;
	whenKind: "all-day" | "timed";
	timeLabel?: string;
	urgency: "normal" | "urgent" | "overdue";
	important: boolean;
	tags?: string[];
	payload: {
		bankId: string;
		examPlanId: string;
		examSessionId: string;
		deckId?: string;
	};
};

function resolveUrgency(
	dateKey: string,
	todayKey: string | undefined
): "normal" | "urgent" | "overdue" {
	if (!todayKey) return "normal";
	if (dateKey < todayKey) return "overdue";
	if (dateKey === todayKey) return "urgent";
	return "normal";
}

function sessionStartMs(session: ExamPlanSession): number | null {
	if (typeof session.dateKey !== "string" || !session.dateKey.trim()) {
		return null;
	}
	const base = Date.parse(`${session.dateKey}T00:00:00`);
	if (!Number.isFinite(base)) return null;
	if (session.timeOfDay && /^\d{1,2}:\d{2}$/.test(session.timeOfDay)) {
		const [hh, mm] = session.timeOfDay.split(":").map((v) => Number(v));
		if (!Number.isFinite(hh) || !Number.isFinite(mm)) return base;
		return base + (hh * 60 + mm) * 60_000;
	}
	return base;
}

function estimateQuestionCount(plan: ExamPlan): number | null {
	const custom = plan.modeConfig?.customQuestionCount?.exam;
	if (typeof custom === "number" && custom > 0) return custom;
	if (typeof plan.modeConfig?.questionCount === "number" && plan.modeConfig.questionCount > 0) {
		return plan.modeConfig.questionCount;
	}
	return null;
}

export async function listExamScheduleBridgeEvents(
	plugin: WeaveExamPlugin,
	options?: {
		fromMs?: number;
		toMs?: number;
		todayKey?: string;
		importantOnly?: boolean;
	}
): Promise<ExamScheduleBridgeEvent[]> {
	const planService = await plugin.ensureExamPlanService();
	const plans = planService.getAllPlans();
	const fromMs = options?.fromMs ?? Number.NEGATIVE_INFINITY;
	const toMs = options?.toMs ?? Number.POSITIVE_INFINITY;
	const importantOnly = options?.importantOnly === true;
	const events: ExamScheduleBridgeEvent[] = [];

	for (const plan of plans) {
		if (importantOnly && plan.schedule?.important === false) {
			continue;
		}
		for (const session of plan.sessions ?? []) {
			const startMs = sessionStartMs(session);
			if (startMs == null || startMs < fromMs || startMs > toMs) {
				continue;
			}
			const minutes = getExamTimeLimitMinutes(plan.modeConfig);
			const count = estimateQuestionCount(plan);
			const subtitleParts = [`场次 ${session.index}/${plan.sessions.length}`];
			if (count != null) subtitleParts.push(`约 ${count} 题`);
			if (session.status === "completed") subtitleParts.push("已完成");

			const timed = Boolean(session.timeOfDay);
			events.push({
				id: `exam:${plan.id}:${session.id || session.index}:${session.dateKey}`,
				source: "exam",
				title: plan.title || `${plan.bankName || "考试"} · 安排`,
				subtitle: subtitleParts.join(" · "),
				dateKey: session.dateKey,
				whenKind: timed ? "timed" : "all-day",
				timeLabel: timed
					? minutes
						? `${session.timeOfDay} · ${minutes} 分钟`
						: String(session.timeOfDay)
					: minutes
						? `全天 · ${minutes} 分钟`
						: "全天",
				urgency: resolveUrgency(session.dateKey, options?.todayKey),
				important: plan.schedule?.important !== false && session.status !== "completed",
				tags: plan.schedule?.important !== false ? ["重要试卷", "Important exam"] : ["试卷", "Exam"],
				payload: {
					bankId: plan.bankId,
					examPlanId: plan.id,
					examSessionId: session.id,
					deckId: plan.bankId,
				},
			});
		}
	}

	return events.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}
