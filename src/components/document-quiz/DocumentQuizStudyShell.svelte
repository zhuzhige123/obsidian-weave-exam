<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { Notice } from 'obsidian';
  import type { WeavePlugin } from '../../main';
  import type { Card } from '../../data/types';
  import type { TestSession } from '../../types/question-bank-types';
  import QuestionBankStudyInterface from '../question-bank/QuestionBankStudyInterface.svelte';
  import TestResultView from '../question-bank/TestResultView.svelte';
  import {
    buildDocumentQuizBankId,
    getDocumentQuizSessionService,
  } from '../../services/document-quiz/DocumentQuizSessionService';
  import { writeDocumentQuizAttemptForCard } from '../../services/document-quiz/document-quiz-attempt-writeback';
  import { DocumentQuizWriteBackSummaryModal } from '../../modals/document-quiz/DocumentQuizWriteBackSummaryModal';
  import type { DocumentQuizWriteBackResult } from '../../types/document-quiz-types';
  import { tr } from '../../utils/i18n';
  import { logger } from '../../utils/logger';
  import { setWeaveStudyActive } from '../../utils/weave-study-body-classes';

  import type { QuestionBankViewHost } from '../../types/question-bank-view-host';

  interface Props {
    plugin: WeavePlugin;
    sessionId: string;
    viewInstance?: QuestionBankViewHost;
    onClose?: () => void;
  }

  let { plugin, sessionId, viewInstance, onClose }: Props = $props();
  let t = $derived($tr);

  const sessionService = getDocumentQuizSessionService();
  let session = $derived(sessionService.getSession(sessionId));
  let completedSession = $state<TestSession | null>(null);
  let writeBackResults = $state<DocumentQuizWriteBackResult[]>([]);

  interface QuestionReviewContext {
    isCorrect: boolean;
  }

  async function handleQuestionReviewed(
    card: Card,
    context: QuestionReviewContext | undefined = undefined
  ) {
    const result = await writeDocumentQuizAttemptForCard(
      plugin.app,
      buildDocumentQuizBankId(sessionId),
      card,
      { isCorrect: context?.isCorrect ?? false }
    );
    if (!result) {
      return;
    }
    writeBackResults = [...writeBackResults, result];

    if (!result.success) {
      logger.warn('[DocumentQuizStudyShell] 写回失败:', result);
    }
  }

  async function handleSessionComplete(completed: TestSession | undefined = undefined) {
    if (completed) {
      completedSession = completed;
    }

    const failed = writeBackResults.filter((r) => !r.success);
    if (failed.length > 0) {
      new DocumentQuizWriteBackSummaryModal(plugin.app, writeBackResults).open();
    } else if (writeBackResults.length > 0) {
      new Notice(t('documentQuiz.writeBack.allSuccess', { count: String(writeBackResults.length) }));
    }
  }

  function handleBack() {
    sessionService.clearSession(sessionId);
    onClose?.();
  }

  onMount(() => {
    // 外壳与内部 QuestionBankStudyInterface 共用引用计数：
    // 结算页卸掉学习界面后仍保持 weave-study-active，避免 FAB 抢触控。
    setWeaveStudyActive(true);

    if (!session) {
      new Notice(t('documentQuiz.sessionMissing'));
      onClose?.();
    }
  });

  onDestroy(() => {
    setWeaveStudyActive(false);
  });
</script>

<div class="document-quiz-study-shell">
  {#if session}
    {#if !completedSession}
      <QuestionBankStudyInterface
        bankId={buildDocumentQuizBankId(session.id)}
        bankName={session.fileName}
        plugin={plugin}
        questions={session.cards}
        mode={session.mode}
        config={session.config}
        resumeBehavior="restart"
        {viewInstance}
        isStagingSession={true}
        onStagingQuestionReviewed={handleQuestionReviewed}
        onStagingSessionComplete={handleSessionComplete}
        onExit={handleBack}
      />
    {:else}
      <TestResultView
        plugin={plugin}
        session={completedSession}
        soundEnabled={true}
        soundVolume={0.5}
        onBackToBank={handleBack}
      />
    {/if}
  {/if}
</div>

<style>
  .document-quiz-study-shell {
    position: relative;
    flex: 1 1 auto;
    min-height: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
  }
</style>
