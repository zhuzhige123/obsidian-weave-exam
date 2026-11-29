// Study session related types
import { Rating } from "./types";

export type StudySessionCompletionReason = "completed" | "paused-until-next-due";

// Study session data
export interface StudySession {
	id: string;
	deckId: string;
	startTime: Date;
	endTime?: Date;
	cardsReviewed: number;
	newCardsLearned: number; //  本次会话学习的新卡片数量
	/**
	 * 虚拟学习会话（路径/标签等）中，按主学习牌组累计的新卡数。
	 * 正式牌组会话仍以 deckId 为准；本字段用于把路径学习消耗回写到各主牌组每日额度。
	 */
	newCardsLearnedByDeckId?: Record<string, number>;
	correctAnswers: number;
	totalTime: number;
	cardReviews: CardReview[];
	completionReason?: StudySessionCompletionReason;
	pendingNextDueAt?: string;
}

// Individual card review in a session
export interface CardReview {
	cardId: string;
	rating: Rating;
	responseTime: number;
	timestamp: Date;
}
