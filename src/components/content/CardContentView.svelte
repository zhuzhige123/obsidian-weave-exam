<script lang="ts">
  import ObsidianRenderer from '../atoms/ObsidianRenderer.svelte';
  import ChoiceQuestionPreview from '../preview/ChoiceQuestionPreview.svelte';
  import ChoiceOptionRenderer from '../atoms/ChoiceOptionRenderer.svelte';
  import { resolveClozeModeForRender } from '../../utils/cloze-mode';

  import type { WeavePlugin } from '../../main';
  import type { Card } from '../../data/types';

  import { parseCardContent } from '../../parsing/card-content-parser';
  import type { ChoiceQuestion } from '../../parsing/choice-question-parser';
  import {
    applyChoiceQuestionOptionOrder,
    type ChoiceOptionOrder,
  } from '../../utils/study/choiceOptionOrder';
  import { tr } from '../../utils/i18n';

  interface Props {
    content: string;
    plugin: WeavePlugin;
    sourcePath?: string;
    section?: 'full' | 'stem' | 'options' | 'explanation';
    showAnswer?: boolean;
    selectedOptions?: string[];
    onOptionSelect?: (label: string) => void;
    onShowAnswer?: () => void;
    enableAnimations?: boolean;
    card?: Card;
    onAddToErrorBook?: () => void;
    onRemoveFromErrorBook?: () => void;
    currentResponseTime?: number;
    userAnswer?: string | string[] | null;
    hasSubmitted?: boolean;
    /** 是否展示对错反馈；默认跟随 hasSubmitted。纯考试模式可传 false 以隐藏即时反馈 */
    revealAnswerFeedback?: boolean;
    onSingleSelect?: (label: string) => void;
    onMultipleToggle?: (label: string) => void;
    choiceOptionOrder?: ChoiceOptionOrder;
    showSectionLabels?: boolean;
  }

  let {
    content,
    plugin,
    sourcePath = '',
    section = 'full',
    showAnswer = false,
    selectedOptions = $bindable([]),
    onOptionSelect,
    onShowAnswer,
    enableAnimations = true,
    card,
    onAddToErrorBook,
    onRemoveFromErrorBook,
    currentResponseTime,
    userAnswer = null,
    hasSubmitted = false,
    revealAnswerFeedback,
    onSingleSelect,
    onMultipleToggle,
    choiceOptionOrder = 'sequential',
    showSectionLabels = true,
  }: Props = $props();

  let t = $derived($tr);

  const showChoiceFeedback = $derived(
    revealAnswerFeedback === undefined ? !!hasSubmitted : !!revealAnswerFeedback
  );

  const cardContent = $derived((content || '').trim());
  const parsed = $derived(parseCardContent(cardContent));
  const clozeMode = $derived.by(() => resolveClozeModeForRender(card?.content, content));
  const orderedChoiceQuestion = $derived.by<ChoiceQuestion | null>(() => {
    if (parsed.kind !== 'choice') {
      return null;
    }

    const seedSource = `${card?.uuid || sourcePath || cardContent}::${parsed.choice.question}`;
    return applyChoiceQuestionOptionOrder(
      parsed.choice,
      choiceOptionOrder,
      seedSource
    ).question;
  });
</script>

{#if parsed.kind === 'choice'}
  {#if section === 'stem'}
    <ObsidianRenderer
      {plugin}
      content={orderedChoiceQuestion?.question ?? parsed.choice.question}
      sourcePath={sourcePath}
      enableClozeProcessing={true}
      showClozeAnswers={showAnswer}
      clozeMode={clozeMode}
    />
  {:else if section === 'explanation'}
    {#if parsed.choice.explanation}
      <ObsidianRenderer
        {plugin}
        content={parsed.choice.explanation}
        sourcePath={sourcePath}
        enableClozeProcessing={true}
        showClozeAnswers={showAnswer}
        clozeMode={clozeMode}
      />
    {/if}
  {:else if section === 'options'}
    {@const renderedChoice = orderedChoiceQuestion ?? parsed.choice}
    {@const hasAnswerKey = Array.isArray(renderedChoice.correctAnswers) && renderedChoice.correctAnswers.length > 0}
    {#each renderedChoice.options as option (option.label)}
      {@const isMultiple = renderedChoice.isMultipleChoice}
      {@const isSelected = isMultiple
        ? Array.isArray(userAnswer) && userAnswer.includes(option.label)
        : userAnswer === option.label}
      {@const isCorrectOption = hasAnswerKey ? option.isCorrect : false}
      {@const showAsCorrect = hasAnswerKey && showChoiceFeedback && isCorrectOption && isSelected}
      {@const showAsWrong = hasAnswerKey && showChoiceFeedback && (
        (isCorrectOption && !isSelected) ||
        (!isCorrectOption && isSelected)
      )}
      {@const badgeText = hasAnswerKey && showChoiceFeedback
        ? (isCorrectOption && isSelected ? t('study.questionBankUI.studyInterface.correctSelection')
          : !isCorrectOption && isSelected ? t('study.questionBankUI.studyInterface.wrongSelection')
          : isCorrectOption && !isSelected ? t('study.questionBankUI.studyInterface.missedSelection')
          : '')
        : ''}
      {@const badgeIcon = hasAnswerKey && showChoiceFeedback
        ? (isCorrectOption && isSelected ? 'check'
          : !isCorrectOption && isSelected ? 'x'
          : isCorrectOption && !isSelected ? 'alert-circle'
          : '')
        : ''}

      <ChoiceOptionRenderer
        {option}
        isSelected={isSelected}
        isCorrect={showAsCorrect}
        isWrong={showAsWrong}
        disabled={!!hasSubmitted}
        badgeText={badgeText}
        badgeIcon={badgeIcon}
        {plugin}
        {sourcePath}
        onSelect={() => isMultiple
          ? onMultipleToggle?.(option.label)
          : onSingleSelect?.(option.label)}
      />
    {/each}
  {:else}
    <ChoiceQuestionPreview
      question={orderedChoiceQuestion ?? parsed.choice}
      {plugin}
      {showAnswer}
      bind:selectedOptions
      {onOptionSelect}
      {onShowAnswer}
      {enableAnimations}
      {card}
      {onAddToErrorBook}
      {onRemoveFromErrorBook}
      {currentResponseTime}
      {showSectionLabels}
    />
  {/if}
{:else}
  <ObsidianRenderer
    {plugin}
    content={parsed.markdown}
    sourcePath={sourcePath}
    enableClozeProcessing={true}
    showClozeAnswers={showAnswer}
    clozeMode={clozeMode}
  />
{/if}
