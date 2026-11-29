/**
 * Exam-facing weave-domain surface.
 * Do not re-export vocabulary / FSRS / memory-study stacks — those belong to Weave Review.
 */
export type {
	AddCardsToQuestionBankParams,
	AddCardsToQuestionBankResult,
	BatchCardCommandResult,
	CardCommandResult,
	CardDraft,
	CardSummary,
	CreateCardParams,
	CreateDeckParams,
	CreateQuestionBankParams,
	CreateQuestionBankResult,
	DeleteCardParams,
	DeleteCardsParams,
	DeleteDeckParams,
	DeckCommandResult,
	DeckSummary,
	FindDeckParams,
	FindDeckResult,
	FindQuestionBankParams,
	FindQuestionBankResult,
	GetCardParams,
	GetCardResult,
	ImportCardsParams,
	ImportCardsResult,
	ImportExamQuestionsParams,
	ImportExamQuestionsResult,
	ListCardsParams,
	ListCardsResult,
	ListDecksResult,
	ListQuestionBanksResult,
	MoveCardsParams,
	MoveCardsResult,
	QuestionBankSummary,
	UpdateCardContentParams,
	UpdateCardParams,
	UpdateDeckParams,
	WeaveDomainAPI,
	WeaveDomainAPIInfo,
} from "./types";

export {
	deleteMemoryCard,
	deleteMemoryCards,
	deleteMemoryDeck,
	saveMemoryCard,
	saveMemoryDeck,
} from "./internal-command-access";
export type { MemoryCardSaveMode, MemoryDeckSaveMode } from "./internal-command-access";

export {
	coerceImportItemToCard,
	normalizeCardDraft,
	preserveCardYamlOnContentReplace,
} from "./card-draft-normalize";
