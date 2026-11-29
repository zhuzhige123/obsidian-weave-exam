<script lang="ts">
  import { logger } from '../../utils/logger';

/**
 * 题库学习容器组件
 * 管理学习界面、结果界面、解析界面的状态切换
 */

import { onMount, untrack } from 'svelte';
import type WeavePlugin from '../../main';
import type { Card } from '../../data/types';
import type { TestSession, TestMode, QuestionBankModeConfig, QuestionBankResumeBehavior, PersistedTestSession } from '../../types/question-bank-types';
import type { QuestionBankViewHost } from '../../types/question-bank-view-host';
import QuestionBankStudyInterface from './QuestionBankStudyInterface.svelte';
import TestResultView from './TestResultView.svelte';
import { tr } from '../../utils/i18n';

// Props
let {
  plugin,
  bankId,
  bankName = '',
  questions = [],
  mode = 'exam',
  config,
  resumeBehavior = 'prompt',
  persistedSession,
  viewInstance,
  showHeaderCloseButton = false,
  showHeaderPinButton = false,
  isStudyModalPinned = false,
  onToggleStudyModalPin,
  onBack = () => {},
  /** 结算窗单独浮在最上层时，宿主应撤掉已经空掉的学习窗口 */
  onResultVisibilityChange,
}: {
  plugin: WeavePlugin;
  bankId: string;
  bankName?: string;
  questions?: Card[];
  mode?: TestMode;
  config?: QuestionBankModeConfig;
  resumeBehavior?: QuestionBankResumeBehavior;
  /** 入口已读的进行中会话；恢复学习时同步还原 */
  persistedSession?: PersistedTestSession;
  viewInstance?: QuestionBankViewHost;
  showHeaderCloseButton?: boolean;
  showHeaderPinButton?: boolean;
  isStudyModalPinned?: boolean;
  onToggleStudyModalPin?: () => void;
  onBack?: () => void;
  onResultVisibilityChange?: (visible: boolean) => void;
} = $props();
let t = $derived($tr);
/** 展示名用派生，禁止在 $effect 里写 props（会触发 effect_update_depth_exceeded） */
const displayBankName = $derived(
  bankName?.trim() || t('study.questionBankUI.studyInterface.defaultBankName')
);

// 状态管理
type ViewState = 'studying' | 'result' | 'exiting';
let currentView = $state<ViewState>('studying');
let completedSession = $state<TestSession | null>(null);
let studyInterfaceRef = $state<{ pause?: () => void; resume?: () => void } | null>(null);
let isReturningToBank = false;

$effect(() => {
  const showingResult = currentView === 'result';
  untrack(() => {
    onResultVisibilityChange?.(showingResult);
  });
});

/** 供 QuestionBankView 在切走/切回标签页时调用 */
export function pause(): void {
  studyInterfaceRef?.pause?.();
}

export function resume(): void {
  studyInterfaceRef?.resume?.();
}

/**
 * 处理测试完成
 */
function handleTestComplete(session: TestSession) {
  logger.debug('[StudyContainer] 测试完成:', session);
  logger.debug('[StudyContainer] 测试模式:', session.mode);
  completedSession = session;
  currentView = 'result';
}

/**
 * 关闭结果页 / 退出学习：只关闭当前考试界面，不强制跳转牌组学习页。
 * 必须先卸掉结果页：否则结果页若仍挂着文档级快捷键，
 * 会在关闭前后的空窗期继续劫持其它编辑器的空格/回车。
 */
async function handleBackToBank() {
  if (isReturningToBank) return;
  isReturningToBank = true;

  logger.debug('[StudyContainer] 关闭考试学习界面');

  currentView = 'exiting';
  completedSession = null;
  onBack();
}

onMount(() => {
  logger.debug('[StudyContainer] 初始化:', {
    bankId,
    bankName: displayBankName,
    questionCount: questions.length,
    mode
  });
});
</script>

<div class="question-bank-study-container">
  {#if currentView === 'studying'}
    <QuestionBankStudyInterface
      bind:this={studyInterfaceRef}
      {plugin}
      {bankId}
      bankName={displayBankName}
      {questions}
      {mode}
      {config}
      {resumeBehavior}
      {persistedSession}
      {viewInstance}
      {showHeaderCloseButton}
      {showHeaderPinButton}
      {isStudyModalPinned}
      {onToggleStudyModalPin}
      onComplete={handleTestComplete}
      onExit={handleBackToBank}
    />
  {:else if currentView === 'result' && completedSession}
    <TestResultView
      {plugin}
      session={completedSession}
      soundEnabled={true}
      soundVolume={0.5}
      onBackToBank={handleBackToBank}
    />
  {/if}
</div>

<style>
  .question-bank-study-container {
    position: relative;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--background-primary);
    overflow: hidden;
  }
</style>
