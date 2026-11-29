import type { Card, CardType, Deck } from "../../data/types";

export interface WeaveDomainAPIInfo {
	apiVersion: string;
	pluginVersion: string;
	capabilities: {
		createCard: boolean;
		updateCard: boolean;
		deleteCard: boolean;
		deleteCards: boolean;
		importCards: boolean;
		listCards: boolean;
		getCard: boolean;
		updateCardContent: boolean;
		moveCards: boolean;
		listDecks: boolean;
		findDeck: boolean;
		createDeck: boolean;
		updateDeck: boolean;
		deleteDeck: boolean;
		upsertVocabularyTerm: boolean;
		listVocabularyTerms: boolean;
		reviewVocabularyTerm: boolean;
		/**
		 * Dry-run FSRS6 intervals for again/hard/good/easy (same path as study UI).
		 */
		previewVocabularyReviewIntervals: boolean;
		/**
		 * reviewVocabularyTerm accepts again/hard/good/easy in addition to know/fuzzy/forgot.
		 */
		reviewVocabularyTermFsrs: boolean;
		/** 列出考试题组 */
		listQuestionBanks: boolean;
		/** 按 id / 名称查找考试题组 */
		findQuestionBank: boolean;
		/** 创建考试题组（可配对记忆牌组） */
		createQuestionBank: boolean;
		/** 将已有记忆卡引用加入考试题组 */
		addCardsToQuestionBank: boolean;
		/** 批量写入记忆牌组并挂到考试题组（内容与题组索引分离） */
		importExamQuestions: boolean;
	};
}

export interface CardCommandResult {
	success: boolean;
	card?: Card;
	cardId?: string;
	error?: string;
}

export interface DeckCommandResult {
	success: boolean;
	deck?: Deck;
	deckId?: string;
	error?: string;
}

export interface BatchCardCommandResult {
	success: boolean;
	deleted: string[];
	failed: Array<{ uuid: string; error?: string }>;
	error?: string;
}

/**
 * 第三方友好的宽松建卡草稿。
 * 最少只需 `content` +（`deckId` 或 `deckName`，也可在 importCards 层统一指定牌组）。
 */
export interface CardDraft {
	content: string;
	uuid?: string;
	deckId?: string;
	deckName?: string;
	type?: CardType | string;
	tags?: string[];
	sourceFile?: string;
	/** 对话关联的多个源笔记路径 */
	sourcePaths?: string[];
	/** 调用方自定义去重键（例如会话消息 id） */
	externalRef?: string;
}

/**
 * createCard 入参：完整 Card，或宽松草稿（至少 content + 牌组定位）。
 */
export type CreateCardParams =
	| { card: Card }
	| (CardDraft & { card?: undefined });


export interface UpdateCardParams {
	card: Card;
}

/**
 * AI / 第三方友好：只改正文（及可选 tags），保留复习进度与牌组归属元数据。
 */
export interface UpdateCardContentParams {
	cardId: string;
	content: string;
	tags?: string[];
}

export interface CardSummary {
	uuid: string;
	content: string;
	deckId: string;
	deckName?: string;
	type?: CardType | string;
	tags?: string[];
	sourceFile?: string;
}

export interface ListCardsParams {
	/** 目标牌组 ID（优先） */
	deckId?: string;
	/** 目标牌组名称 */
	deckName?: string;
	/** 可选上限；不传则返回该牌组全部卡片 */
	limit?: number;
}

export interface ListCardsResult {
	success: boolean;
	deckId?: string;
	deckName?: string;
	cards: CardSummary[];
	/** 因 limit 截断时为 true */
	truncated?: boolean;
	error?: string;
}

export interface GetCardParams {
	cardId: string;
}

export interface GetCardResult {
	success: boolean;
	card?: Card;
	error?: string;
}

export interface MoveCardsParams {
	cardIds: string[];
	/** 目标牌组 ID（优先） */
	deckId?: string;
	/** 目标牌组名称 */
	deckName?: string;
	/** 牌组不存在且提供了 deckName 时是否自动创建 */
	ensureDeck?: boolean;
}

export interface MoveCardsResult {
	success: boolean;
	deckId?: string;
	deckName?: string;
	moved: string[];
	failed: Array<{ uuid: string; error?: string }>;
	error?: string;
}

export interface DeleteCardParams {
	cardId: string;
}

export interface DeleteCardsParams {
	cardIds: string[];
	options?: { skipCascadeDeckIds?: string[] };
}

export interface CreateDeckParams {
	deck: Deck;
}

export interface UpdateDeckParams {
	deck: Deck;
}

export interface DeleteDeckParams {
	deckId: string;
	options?: { skipCardDeletion?: boolean };
}

export interface DeckSummary {
	id: string;
	name: string;
	description: string;
	cardCount: number;
	purpose?: Deck["purpose"];
	deckType?: Deck["deckType"];
}

export interface ListDecksResult {
	success: boolean;
	decks: DeckSummary[];
	error?: string;
}

export interface FindDeckParams {
	id?: string;
	name?: string;
}

export interface FindDeckResult {
	success: boolean;
	deck?: DeckSummary;
	error?: string;
}

export interface ImportCardsParams {
	/** 目标牌组 ID（优先） */
	deckId?: string;
	/** 目标牌组名称（无 id 时使用） */
	deckName?: string;
	/** 牌组不存在且提供了 deckName 时是否自动创建 */
	ensureDeck?: boolean;
	cards: Array<Card | CardDraft>;
	options?: {
		/** 单张失败是否继续，默认 true */
		continueOnError?: boolean;
		/** 按正文指纹跳过目标牌组内重复卡，默认 false */
		skipDuplicates?: boolean;
	};
}

export interface ImportCardsResult {
	success: boolean;
	deckId?: string;
	deckName?: string;
	created: string[];
	skipped: Array<{
		index: number;
		reason: string;
		existingCardId?: string;
	}>;
	failed: Array<{
		index: number;
		uuid?: string;
		error?: string;
	}>;
	error?: string;
}

/** 词卡掌握度：阅读器默认只高亮 new / learning */
export type VocabularyLearningStatus = "new" | "learning" | "mature";

export interface VocabularyTermSummary {
	term: string;
	normalizedTerm: string;
	cardId: string;
	status: VocabularyLearningStatus;
	/**
	 * Whether the card is due for learning/review right now (FSRS due <= now,
	 * or New / unset schedule). Readers use this for recall actions.
	 */
	due: boolean;
	deckId?: string;
	/** 所属逻辑牌组名称（优先 we_decks / deck 名） */
	deckName?: string;
	/**
	 * Custom gloss / definition from the card back (after ---div---).
	 * Used by weave-epub-reader popover「卡片内容」.
	 */
	gloss?: string;
	/** Optional phonetic line stored on the card back. */
	phonetic?: string;
}

export interface UpsertVocabularyTermParams {
	term: string;
	gloss?: string;
	context?: string;
	phonetic?: string;
	sourceFile?: string;
	/** 默认「生词本」；不存在时自动创建 */
	deckName?: string;
}

export interface UpsertVocabularyTermResult {
	success: boolean;
	created?: boolean;
	updated?: boolean;
	cardId?: string;
	card?: Card;
	deckId?: string;
	deckName?: string;
	error?: string;
}

export interface ListVocabularyTermsParams {
	/** 不传则返回全部词卡状态 */
	statuses?: VocabularyLearningStatus[];
}

export interface ListVocabularyTermsResult {
	success: boolean;
	terms: VocabularyTermSummary[];
	error?: string;
}

/**
 * Vocabulary recall grades.
 * - Legacy triad: know / fuzzy / forgot
 * - FSRS6 study chrome: again / hard / good / easy
 */
export type ReviewVocabularyTermLegacyRating = "know" | "fuzzy" | "forgot";
export type ReviewVocabularyTermFsrsRating = "again" | "hard" | "good" | "easy";
export type ReviewVocabularyTermRating =
	| ReviewVocabularyTermLegacyRating
	| ReviewVocabularyTermFsrsRating;

export interface ReviewVocabularyTermParams {
	term?: string;
	cardId?: string;
	rating: ReviewVocabularyTermRating;
	context?: string;
	sourceFile?: string;
}

export interface ReviewVocabularyTermResult {
	success: boolean;
	/** Mastery band after scheduling */
	status?: VocabularyLearningStatus;
	/** Whether the card is still due for learning/review right now */
	due?: boolean;
	cardId?: string;
	card?: Card;
	error?: string;
}

export interface VocabularyIntervalPreview {
	scheduledDays: number;
	due: string;
}

export type VocabularyReviewIntervalsPreview = Record<
	ReviewVocabularyTermFsrsRating,
	VocabularyIntervalPreview
>;

export interface PreviewVocabularyReviewIntervalsParams {
	term?: string;
	cardId?: string;
}

export interface PreviewVocabularyReviewIntervalsResult {
	success: boolean;
	intervals?: VocabularyReviewIntervalsPreview;
	cardId?: string;
	error?: string;
}

/** 考试题组摘要（题组只存引用，正文在记忆牌组卡片中） */
export interface QuestionBankSummary {
	id: string;
	name: string;
	description: string;
	questionCount: number;
	/** 配对的记忆牌组 id（若有） */
	pairedMemoryDeckId?: string;
	deckType?: Deck["deckType"];
}

export interface ListQuestionBanksResult {
	success: boolean;
	banks: QuestionBankSummary[];
	error?: string;
}

export interface FindQuestionBankParams {
	id?: string;
	name?: string;
}

export interface FindQuestionBankResult {
	success: boolean;
	bank?: QuestionBankSummary;
	error?: string;
}

export interface CreateQuestionBankParams {
	/** 考试题组名称 */
	name: string;
	description?: string;
	/** 配对记忆牌组 ID（优先） */
	pairedMemoryDeckId?: string;
	/** 配对记忆牌组名称（无 id 时使用；牌组须已存在） */
	pairedMemoryDeckName?: string;
	/**
	 * 同名题组已存在时的行为：
	 * - `"return-existing"`（默认）：返回已有题组，不重复创建
	 * - `"create-new"`：始终新建（允许重名）
	 */
	ifExists?: "return-existing" | "create-new";
}

export interface CreateQuestionBankResult {
	success: boolean;
	bank?: QuestionBankSummary;
	questionBankId?: string;
	/** true 表示本次新建；false 表示返回了已有同名题组 */
	created?: boolean;
	error?: string;
}

export interface AddCardsToQuestionBankParams {
	/** 考试题组 ID（优先） */
	questionBankId?: string;
	/** 考试题组名称 */
	questionBankName?: string;
	/** 题组不存在且提供了名称时是否自动创建 */
	ensureBank?: boolean;
	/** 已存在于记忆牌组中的卡片 uuid */
	cardIds: string[];
	options?: {
		/** 单张失败是否继续，默认 true */
		continueOnError?: boolean;
	};
}

export interface AddCardsToQuestionBankResult {
	success: boolean;
	questionBankId?: string;
	questionBankName?: string;
	added: string[];
	skipped: Array<{
		uuid?: string;
		reason: string;
	}>;
	failed: Array<{
		uuid?: string;
		error?: string;
	}>;
	error?: string;
}

export interface ImportExamQuestionsParams {
	/** 记忆牌组 ID（优先） */
	deckId?: string;
	/** 记忆牌组名称 */
	deckName?: string;
	/** 记忆牌组不存在且提供了名称时是否自动创建 */
	ensureDeck?: boolean;
	/** 考试题组 ID（优先） */
	questionBankId?: string;
	/** 考试题组名称 */
	questionBankName?: string;
	/** 考试题组不存在且提供了名称时是否自动创建（新建时会配对到目标记忆牌组） */
	ensureBank?: boolean;
	cards: Array<Card | CardDraft>;
	options?: {
		/** 单张失败是否继续，默认 true */
		continueOnError?: boolean;
		/** 按正文指纹跳过目标记忆牌组内重复卡，默认 false；跳过的已有卡仍会挂到题组 */
		skipDuplicates?: boolean;
	};
}

export interface ImportExamQuestionsResult {
	success: boolean;
	deckId?: string;
	deckName?: string;
	questionBankId?: string;
	questionBankName?: string;
	/** 新写入记忆牌组的卡片 uuid */
	created: string[];
	/** 成功挂到考试题组的卡片 uuid（含因重复而复用的已有卡） */
	linked: string[];
	skipped: Array<{
		index: number;
		reason: string;
		existingCardId?: string;
	}>;
	failed: Array<{
		index: number;
		uuid?: string;
		error?: string;
	}>;
	error?: string;
}

export interface WeaveDomainAPI {
	getInfo(): WeaveDomainAPIInfo;
	createCard(params: CreateCardParams): Promise<CardCommandResult>;
	importCards(params: ImportCardsParams): Promise<ImportCardsResult>;
	updateCard(params: UpdateCardParams): Promise<CardCommandResult>;
	updateCardContent(params: UpdateCardContentParams): Promise<CardCommandResult>;
	deleteCard(params: DeleteCardParams): Promise<CardCommandResult>;
	deleteCards(params: DeleteCardsParams): Promise<BatchCardCommandResult>;
	listCards(params: ListCardsParams): Promise<ListCardsResult>;
	getCard(params: GetCardParams): Promise<GetCardResult>;
	moveCards(params: MoveCardsParams): Promise<MoveCardsResult>;
	listDecks(): Promise<ListDecksResult>;
	findDeck(params: FindDeckParams): Promise<FindDeckResult>;
	createDeck(params: CreateDeckParams): Promise<DeckCommandResult>;
	updateDeck(params: UpdateDeckParams): Promise<DeckCommandResult>;
	deleteDeck(params: DeleteDeckParams): Promise<DeckCommandResult>;
	upsertVocabularyTerm(params: UpsertVocabularyTermParams): Promise<UpsertVocabularyTermResult>;
	listVocabularyTerms(params?: ListVocabularyTermsParams): Promise<ListVocabularyTermsResult>;
	reviewVocabularyTerm(params: ReviewVocabularyTermParams): Promise<ReviewVocabularyTermResult>;
	previewVocabularyReviewIntervals(
		params: PreviewVocabularyReviewIntervalsParams
	): Promise<PreviewVocabularyReviewIntervalsResult>;
	listQuestionBanks(): Promise<ListQuestionBanksResult>;
	findQuestionBank(params: FindQuestionBankParams): Promise<FindQuestionBankResult>;
	createQuestionBank(params: CreateQuestionBankParams): Promise<CreateQuestionBankResult>;
	addCardsToQuestionBank(
		params: AddCardsToQuestionBankParams
	): Promise<AddCardsToQuestionBankResult>;
	importExamQuestions(params: ImportExamQuestionsParams): Promise<ImportExamQuestionsResult>;
}
