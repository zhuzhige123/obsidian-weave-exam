<script lang="ts">
  import type { WeavePlugin } from "../../main";
  import type { TestQuestionRecord } from "../../types/question-bank-types";
  import type { ChoiceQuestion } from "../../parsing/choice-question-parser";
  import type { ChoiceOptionOrder } from "../../utils/study/choiceOptionOrder";
  import type { ClozeMode } from "../../utils/cloze-mode";
  import {
    extractQuestionStem,
    isMultipleChoiceQuestion,
    parseLegacyChoiceOptions,
  } from "../../utils/question-bank/question-bank-study-content";
  import CardContentView from "../content/CardContentView.svelte";
  import ChoiceOptionRenderer from "../atoms/ChoiceOptionRenderer.svelte";
  import ObsidianRenderer from "../atoms/ObsidianRenderer.svelte";
  import EnhancedIcon from "../ui/EnhancedIcon.svelte";
  import { tr } from "../../utils/i18n";

  interface Props {
    plugin: WeavePlugin;
    questionRecord: TestQuestionRecord;
    choiceQuestion: ChoiceQuestion | null;
    questionTypeLabel: string;
    isInputClozeQuestion: boolean;
    isFreeTextQuestion: boolean;
    freeTextStem: string;
    shortAnswerReference: string | null;
    choiceOptionOrder: ChoiceOptionOrder;
    userAnswer: string | string[] | null;
    hasSubmitted: boolean;
    showAnswerFeedback: boolean;
    isPureExamMode: boolean;
    clozeMode: ClozeMode;
    clozeUserAnswers: string[];
    showSectionLabels?: boolean;
    onQuestionContentElChange?: (el: HTMLDivElement | null) => void;
    onQuestionContentInput?: (event: Event) => void;
    onRenderComplete?: (container: HTMLElement) => void;
    onSingleSelect?: (optionId: string) => void;
    onMultipleToggle?: (optionId: string) => void;
    onFreeTextInput?: (value: string) => void;
  }

  let {
    plugin,
    questionRecord,
    choiceQuestion,
    questionTypeLabel,
    isInputClozeQuestion,
    isFreeTextQuestion,
    freeTextStem,
    shortAnswerReference,
    choiceOptionOrder,
    userAnswer,
    hasSubmitted,
    showAnswerFeedback,
    isPureExamMode,
    clozeMode,
    clozeUserAnswers,
    showSectionLabels = true,
    onQuestionContentElChange,
    onQuestionContentInput,
    onRenderComplete,
    onSingleSelect,
    onMultipleToggle,
    onFreeTextInput,
  }: Props = $props();

  let t = $derived($tr);
  let questionContentEl = $state<HTMLDivElement | null>(null);

  $effect(() => {
    onQuestionContentElChange?.(questionContentEl);
  });

  const legacyOptions = $derived(parseLegacyChoiceOptions(questionRecord.question.content));
  const stemContent = $derived(
    isFreeTextQuestion
      ? freeTextStem || extractQuestionStem(questionRecord.question.content)
      : extractQuestionStem(questionRecord.question.content)
  );
</script>

<div class="question-area" class:weave-hide-study-section-labels={!showSectionLabels}>
  <div class="question-stem">
    {#if questionRecord.question.difficulty || showSectionLabels}
      <div class="question-header">
        {#if questionRecord.question.difficulty}
          <span class="difficulty-badge {questionRecord.question.difficulty}">
            {questionRecord.question.difficulty === "easy"
              ? t("study.questionBankUI.studyInterface.difficultyEasy")
              : questionRecord.question.difficulty === "medium"
                ? t("study.questionBankUI.studyInterface.difficultyMedium")
                : t("study.questionBankUI.studyInterface.difficultyHard")}
          </span>
        {/if}
        {#if showSectionLabels}
          <span class="question-type">{questionTypeLabel}</span>
        {/if}
      </div>
    {/if}
    <div
      class="question-content"
      bind:this={questionContentEl}
      oninput={onQuestionContentInput}
    >
      {#if choiceQuestion}
        <section class="study-preview-section">
          {#if showSectionLabels}
            <div class="study-preview-title">
              <span class="study-preview-chip">{t("study.questionBankUI.studyInterface.stem")}</span>
            </div>
          {/if}
          <div class="study-preview-card question">
            <CardContentView
              {plugin}
              card={questionRecord.question}
              content={questionRecord.question.content}
              sourcePath={questionRecord.question.sourceFile || ""}
              section="stem"
              showAnswer={false}
            />
          </div>
        </section>
      {:else}
        <ObsidianRenderer
          {plugin}
          content={stemContent}
          sourcePath={questionRecord.question.sourceFile || ""}
          enableClozeProcessing={true}
          showClozeAnswers={isInputClozeQuestion && hasSubmitted && !isPureExamMode}
          {clozeMode}
          {clozeUserAnswers}
          onRenderComplete={onRenderComplete}
        />
      {/if}
    </div>
  </div>

  <div class="options-area">
    {#if choiceQuestion}
      <section class="study-preview-section">
        {#if showSectionLabels}
          <div class="study-preview-title">
            <span class="study-preview-chip">{t("study.questionBankUI.studyInterface.options")}</span>
          </div>
        {/if}
        <CardContentView
          {plugin}
          card={questionRecord.question}
          content={questionRecord.question.content}
          sourcePath={questionRecord.question.sourceFile || ""}
          section="options"
          {choiceOptionOrder}
          {userAnswer}
          {hasSubmitted}
          revealAnswerFeedback={showAnswerFeedback}
          onSingleSelect={onSingleSelect}
          onMultipleToggle={onMultipleToggle}
        />
      </section>
    {:else if isFreeTextQuestion}
      <section class="study-preview-section free-text-answer-section">
        {#if showSectionLabels}
          <div class="study-preview-title">
            <span class="study-preview-chip">{t("study.questionBankUI.studyInterface.yourAnswer")}</span>
          </div>
        {/if}
        <textarea
          class="free-text-answer-input"
          rows="5"
          disabled={hasSubmitted}
          placeholder={t("study.questionBankUI.studyInterface.shortAnswerPlaceholder")}
          value={typeof userAnswer === "string" ? userAnswer : ""}
          oninput={(event) => {
            if (hasSubmitted) return;
            onFreeTextInput?.(event.currentTarget.value);
          }}
        ></textarea>
        {#if hasSubmitted && !isPureExamMode}
          {#if shortAnswerReference}
            <div class="short-answer-reference">
              <div class="explanation-header">
                <EnhancedIcon name="lightbulb" size="18" />
                <span class="explanation-title"
                  >{t("study.questionBankUI.studyInterface.referenceAnswer")}</span
                >
              </div>
              <div class="explanation-content study-preview-card answer">
                <ObsidianRenderer
                  {plugin}
                  content={shortAnswerReference}
                  sourcePath={questionRecord.question.sourceFile || ""}
                  enableClozeProcessing={false}
                />
              </div>
            </div>
          {:else}
            <p class="short-answer-ungraded-hint">
              {t("study.questionBankUI.studyInterface.shortAnswerNoKey")}
            </p>
          {/if}
        {/if}
      </section>
    {:else if !isInputClozeQuestion}
      {#each legacyOptions as option}
        {@const isMultiple = isMultipleChoiceQuestion(
          questionRecord.question,
          false
        )}
        {@const isSelected = isMultiple
          ? Array.isArray(userAnswer) && userAnswer.includes(option.id)
          : userAnswer === option.id}
        {@const isCorrectOption =
          showAnswerFeedback &&
          (Array.isArray(questionRecord.correctAnswer)
            ? questionRecord.correctAnswer.includes(option.id)
            : questionRecord.correctAnswer === option.id)}
        {@const showAsCorrect = isCorrectOption && isSelected}
        {@const showAsWrong =
          showAnswerFeedback &&
          ((isCorrectOption && !isSelected) || (!isCorrectOption && isSelected))}
        {@const badgeText = showAnswerFeedback
          ? isCorrectOption && isSelected
            ? t("study.questionBankUI.studyInterface.correctSelection")
            : !isCorrectOption && isSelected
              ? t("study.questionBankUI.studyInterface.wrongSelection")
              : isCorrectOption && !isSelected
                ? t("study.questionBankUI.studyInterface.missedSelection")
                : ""
          : ""}
        {@const badgeIcon = showAnswerFeedback
          ? isCorrectOption && isSelected
            ? "check"
            : !isCorrectOption && isSelected
              ? "x"
              : isCorrectOption && !isSelected
                ? "alert-circle"
                : ""
          : ""}

        <ChoiceOptionRenderer
          option={{ label: option.id, content: option.text, isCorrect: isCorrectOption }}
          isSelected={isSelected}
          isCorrect={showAsCorrect}
          isWrong={showAsWrong}
          disabled={hasSubmitted}
          {badgeText}
          {badgeIcon}
          {plugin}
          sourcePath={questionRecord.question.sourceFile || ""}
          onSelect={() =>
            isMultiple ? onMultipleToggle?.(option.id) : onSingleSelect?.(option.id)}
        />
      {/each}
    {/if}
  </div>

  {#if hasSubmitted && !isPureExamMode && choiceQuestion?.explanation}
    <div class="explanation-area">
      <div class="explanation-header">
        <EnhancedIcon name="lightbulb" size="18" />
        <span class="explanation-title">{t("study.questionBankUI.studyInterface.explanation")}</span>
      </div>
      <div class="explanation-content study-preview-card answer">
        <CardContentView
          {plugin}
          content={questionRecord.question.content}
          sourcePath={questionRecord.question.sourceFile || ""}
          section="explanation"
          showAnswer={true}
        />
      </div>
    </div>
  {/if}
</div>

<style>
  /* 样式从 QuestionBankStudyInterface 原样迁入，保持考试学习界面视觉不变 */
  .question-area {
    flex: 1;
    padding: 0.75rem 1.5rem 1.5rem;
    overflow-y: auto;
    position: relative;
  }

  /*
   * 移动端只保留外层 .card-container 滚动。
   * 题区再套一层 overflow:auto 会导致触控被当成滚动、click 被取消，
   * 选项表现为「按下有反馈但选不中」。
   * 判定与考试界面一致：父级 weave-exam-mobile-layout（isWeaveMobileLayout）。
   */
  :global(.weave-exam-mobile-layout) .question-area {
    overflow: visible;
  }

  .question-stem {
    margin-bottom: 2rem;
  }

  .question-header {
    display: flex;
    gap: 0.75rem;
    margin-bottom: 1rem;
  }

  .difficulty-badge,
  .question-type {
    padding: 0.25rem 0.75rem;
    border-radius: 12px;
    font-size: 0.8rem;
    font-weight: 500;
  }

  .difficulty-badge.easy {
    background: rgba(34, 197, 94, 0.1);
    color: #22c55e;
  }

  .difficulty-badge.medium {
    background: rgba(245, 158, 11, 0.1);
    color: #f59e0b;
  }

  .difficulty-badge.hard {
    background: rgba(239, 68, 68, 0.1);
    color: #ef4444;
  }

  .question-type {
    background: var(--weave-question-bank-panel-bg);
    color: var(--text-muted);
  }

  .question-content {
    font-size: 1.1rem;
    line-height: 1.8;
    color: var(--text-normal);
    white-space: pre-wrap;
  }

  .study-preview-section {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
  }

  .study-preview-title {
    display: flex;
    align-items: center;
  }

  .study-preview-chip {
    display: inline-flex;
    align-items: center;
    padding: 0.25rem 0.55rem;
    background: color-mix(in srgb, var(--interactive-accent) 10%, transparent);
    color: var(--interactive-accent);
    border-radius: 0.375rem;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.025em;
  }

  .study-preview-card {
    display: flex;
    align-items: center;
    border-radius: 18px;
    padding: 1.15rem 1.35rem;
    background: var(--background-secondary);
    border: 1px solid color-mix(in srgb, var(--text-normal) 22%, transparent);
    box-shadow: none;
  }

  .study-preview-card.question {
    min-height: 84px;
  }

  .study-preview-card.answer {
    align-items: stretch;
  }

  .study-preview-card :global(.weave-obsidian-renderer) {
    padding: 0;
    margin: 0;
    background: transparent;
    border: none;
  }

  .study-preview-card :global(p) {
    margin: 0;
  }

  .study-preview-card :global(p + p) {
    margin-top: 0.6rem;
  }

  .options-area {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .free-text-answer-input {
    width: 100%;
    min-height: 7.5rem;
    resize: vertical;
    padding: 0.75rem 0.9rem;
    border: 1px solid color-mix(in srgb, var(--text-normal) 22%, transparent);
    border-radius: var(--radius-s, 6px);
    background: var(--background-primary);
    color: var(--text-normal);
    font: inherit;
    line-height: 1.5;
  }

  .free-text-answer-input:focus {
    outline: none;
    border-color: var(--interactive-accent);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--interactive-accent) 25%, transparent);
  }

  .free-text-answer-input:disabled {
    opacity: 0.85;
    color: var(--text-muted);
  }

  .short-answer-reference {
    margin-top: 1rem;
  }

  .short-answer-ungraded-hint {
    margin: 0.75rem 0 0;
    color: var(--text-muted);
    font-size: 0.85rem;
  }

  .explanation-area {
    margin-top: 2rem;
    padding: 0;
    background: transparent;
    border-radius: 0;
    border: none;
  }

  .explanation-header {
    display: flex;
    align-items: center;
    gap: 0;
    margin-bottom: 0.7rem;
    padding-bottom: 0;
    border-bottom: none;
  }

  .explanation-title {
    display: inline-flex;
    align-items: center;
    padding: 0.25rem 0.55rem;
    background: color-mix(in srgb, var(--interactive-accent) 10%, transparent);
    color: var(--interactive-accent);
    border-radius: 0.375rem;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.025em;
  }

  .explanation-header :global(svg),
  .explanation-header :global(.weave-icon) {
    display: none;
  }

  .explanation-content {
    font-size: 1rem;
    line-height: 1.8;
    color: var(--text-normal);
  }

  .explanation-content :global(p) {
    margin: 0.75rem 0;
  }

  .explanation-content :global(p:first-child) {
    margin-top: 0;
  }

  .explanation-content :global(p:last-child) {
    margin-bottom: 0;
  }

  .explanation-content :global(ul),
  .explanation-content :global(ol) {
    margin: 0.75rem 0;
    padding-left: 1.5rem;
  }

  .explanation-content :global(li) {
    margin: 0.5rem 0;
  }

  .explanation-content :global(code) {
    background: var(--code-background);
    padding: 0.2em 0.4em;
    border-radius: 3px;
    font-size: 0.9em;
  }

  .explanation-content :global(pre) {
    background: var(--code-background);
    padding: 1rem;
    border-radius: 6px;
    overflow-x: auto;
    margin: 1rem 0;
  }
</style>
