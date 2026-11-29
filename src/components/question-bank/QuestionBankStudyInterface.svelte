<script lang="ts">
  import { onMount, onDestroy, tick, untrack } from "svelte";
  import { Platform, Notice, Menu, TFile } from "obsidian";
  import { isWeaveMobileLayout } from "../../utils/responsive";
  import type { WeavePlugin } from "../../main";
  import type { TestSession, TestQuestionRecord, TestMode, QuestionBankResumeBehavior, PersistedTestSession } from "../../types/question-bank-types";
  import type { Card } from "../../data/types";
  import { ExamSessionTimer, TestSessionManager, TestScoringEngine } from "../../services/question-bank";
  import { StudyTimerService } from "../../services/study/StudyTimerService";
  import ObsidianIcon from "../ui/ObsidianIcon.svelte";
  import EnhancedIcon from "../ui/EnhancedIcon.svelte";
  import { showObsidianChoice, showObsidianConfirm } from "../../utils/obsidian-confirm";
  import PriorityPickerPopover from "../shared/PriorityPickerPopover.svelte";
  import QuestionBankHeader from "./QuestionBankHeader.svelte";
  import QuestionBankStatsCards from "./QuestionBankStatsCards.svelte";
  import QuestionBankActionSection from "./QuestionBankActionSection.svelte";
  import QuestionBankVerticalToolbar from "./QuestionBankVerticalToolbar.svelte";
  import QuestionNavigator from "./QuestionNavigator.svelte";
  import { saveMemoryCard, deleteMemoryCard } from "../../services/weave-domain";
  import { applyPriorityUpdateToCard, isCardPriorityLevel } from "../../utils/card-priority";
  import { logger } from "../../utils/logger";
  import {
    resolveSessionQuestionCount,
    selectSessionQuestionsFast,
    shouldShuffleSessionOptions,
    shouldShuffleSessionQuestions,
  } from "../../utils/question-bank/apply-question-bank-session-filters";
  import { resolveExamDurationMs } from "../../utils/question-bank/resolve-exam-duration";
  import { EXAM_COUNTDOWN_TICK_MS } from "../../utils/question-bank/exam-countdown-ui";
  import {
    getExamTimeLimitMinutes,
    normalizeQuestionBankModeConfig,
  } from "../../utils/question-bank/normalize-question-bank-mode-config";
  import {
    QUESTION_BANK_FAVORITE_TAG,
    collectInputClozeAnswersFromContainer,
    hasSubmissionAnswer,
    mapChoiceAnswerWithLabelMap,
  } from "../../utils/question-bank/question-bank-study-content";
  import {
    buildChoiceOrderSeedSource,
    isStudyFreeTextQuestion,
    isStudyInputClozeQuestion,
    parseChoiceQuestionFromContent,
    resolveStudyClozeMode,
    resolveStudyQuestionTypeLabelKey,
    resolveStudyShortAnswerParts,
    resolveStudyShortAnswerReference,
  } from "../../utils/question-bank/study-question-view-model";

  import type { ChoiceQuestion } from "../../parsing/choice-question-parser";
  import type { ChoiceOptionOrder } from '../../utils/study/choiceOptionOrder';
  import { applyChoiceQuestionOptionOrder } from '../../utils/study/choiceOptionOrder';
  
  // 重要程度贴纸
  import ImportanceIndicator from "./ImportanceIndicator.svelte";
  import QuestionBankQuestionPane from "./QuestionBankQuestionPane.svelte";
  
  //  移动端组件
  import MobileQuestionStatsBar from "./MobileQuestionStatsBar.svelte";
  import type { QuestionBankMenuCallbacks } from "../../services/menu/QuestionBankMenuBuilder";
  import { populateQuestionBankMenuSession } from "../../services/menu/question-bank-menu-session";
  import { tr } from "../../utils/i18n";
  import {
    setWeaveEditActive,
    setWeaveStudyActive,
  } from "../../utils/weave-study-body-classes";

  import type { QuestionBankViewHost } from "../../types/question-bank-view-host";
  import type { StudySessionDisplayMode } from "../../types/study-view-host";
  import {
    isDesktopStudySessionDisplayModeSwitchEnabled,
    normalizeStudySessionDisplayMode,
  } from "../../types/study-view-host";
  import { registerStudySessionHostDisplayModeSync } from "../../utils/study/study-session-host-revision";
  import {
    getDocumentQuizSessionService,
    isDocumentQuizBankId,
    parseDocumentQuizSessionIdFromBankId,
  } from "../../services/document-quiz/DocumentQuizSessionService";
  import { writeDocumentQuizAttemptForCard } from "../../services/document-quiz/document-quiz-attempt-writeback";
  import { DocumentQuizStatsWriter } from "../../services/document-quiz/DocumentQuizStatsWriter";
  type EditorPoolManager = {
    finishEditing: (
      sessionCardId: string,
      save: boolean,
      options?: Record<string, unknown>
    ) => Promise<{ success?: boolean; error?: string; updatedCard?: Card }>;
  };

  interface Props {
    bankId: string;
    bankName?: string;
    plugin: WeavePlugin;
    questions: Card[];
    mode?: TestMode;
    config?: import("../../types/question-bank-types").QuestionBankModeConfig;
    resumeBehavior?: QuestionBankResumeBehavior;
    /** 入口已读的进行中会话；恢复学习时同步还原 */
    persistedSession?: PersistedTestSession;
    viewInstance?: QuestionBankViewHost;
    showHeaderCloseButton?: boolean;
    showHeaderPinButton?: boolean;
    isStudyModalPinned?: boolean;
    onToggleStudyModalPin?: () => void;
    isStagingSession?: boolean;
    onStagingQuestionReviewed?: (
      card: Card,
      context?: { isCorrect: boolean }
    ) => void | Promise<void>;
    onStagingDiscard?: (cardUuid: string) => void;
    onStagingSessionComplete?: (session?: TestSession) => void;
    onStagingCardEdited?: (card: Card) => void;
    onComplete?: (session: TestSession) => void;
    onExit?: () => void;
  }

  const editorSessionId = `weave-question-bank-session-${Date.now()}-${Math.random().toString(36).slice(2)}`;

  let {
    bankId,
    bankName = "",
    plugin,
    questions,
    mode = 'exam',
    config,
    resumeBehavior = 'prompt',
    persistedSession,
    viewInstance,
    showHeaderCloseButton = false,
    showHeaderPinButton = false,
    isStudyModalPinned = false,
    onToggleStudyModalPin,
    isStagingSession = false,
    onStagingQuestionReviewed,
    onStagingDiscard,
    onStagingSessionComplete,
    onStagingCardEdited,
    onComplete,
    onExit
  }: Props = $props();
  let t = $derived($tr);
  /** 文档测验：题目与测验数据来自源 Markdown，侧栏编辑应禁用（与 .qbank 考题组区分） */
  let cardEditingDisabled = $derived(isDocumentQuizBankId(bankId));
  /** 展示名用派生，禁止在 $effect 里写 props（会触发 effect_update_depth_exceeded） */
  const displayBankName = $derived(
    bankName?.trim() || t('study.questionBankUI.studyInterface.defaultBankName')
  );
  /**
   * 本实例对 QuestionBankView 移动端回调的所有权（尽早领取，早于同步开考/推送倒计时）。
   * 清理时带 token，避免标签页 remount 时旧 onDestroy 误清新实例。
   */
  const mobileHostOwnerToken =
    typeof viewInstance?.claimMobileHostRegistration === "function"
      ? viewInstance.claimMobileHostRegistration()
      : 0;
  let sessionHostRevision = $state(0);
  $effect(() => {
    return registerStudySessionHostDisplayModeSync(plugin.app, () => {
      sessionHostRevision += 1;
    });
  });
  let activeSessionDisplayMode = $derived.by(() => {
    void sessionHostRevision;
    return plugin.getActiveQuestionBankSessionDisplayMode();
  });

  // 会话管理：TestSessionManager 是服务实例，禁止放进 $state（Svelte 5 深代理会破坏方法/内部状态）
  let sessionManager: TestSessionManager | null = null;
  let currentSession = $state<TestSession | null>(null);
  let currentQuestion = $state<TestQuestionRecord | null>(null);

  // UI状态
  let isLoading = $state(true);
  let initFailed = $state(false);
  let userAnswer = $state<string | string[] | null>(null);
  let hasSubmitted = $state(false);
  let statsCollapsed = $state(false);
  let showSidebar = $state(true);
  // 题目导航栏显示状态：桌面端默认展开，移动端用下拉网格（默认关）
  let showNavigator = $state(!isWeaveMobileLayout());

  // 撤销功能
  let undoCount = $state(0); // 已使用的撤销次数
  const maxUndoCount = $derived(
    Math.ceil((currentSession?.totalQuestions || questions.length) * 0.2)
  ); // 最大撤销次数（本场题量的 20%）
  const canUndo = $derived(undoCount < maxUndoCount && hasSubmitted); // 是否可以撤销

  // 编辑器：与记忆学习 StudyInterface 一致用 $state 持有引用（仅存引用，不做深代理业务字段）。
  let showEditModal = $state(false);
  let editorPoolManager: EditorPoolManager | null = $state(
    untrack(() => (plugin.editorPoolManager as EditorPoolManager | null | undefined) ?? null)
  );
  let tempFileUnavailable = $state(
    untrack(() => !(plugin.editorPoolManager))
  );
  let isClozeMode = $state(false);

  // 删除确认（直接删除开关仍沿用全局设置）
  let enableDirectDelete = $state(untrack(() => plugin.settings.enableDirectDelete ?? false));
  let showStudySectionLabels = $state(untrack(() => plugin.settings.showStudySectionLabels ?? true));
  let showStudyTimers = $state(untrack(() => plugin.settings.showStudyTimers ?? true));
  let showPriorityModal = $state(false);
  let selectedPriority = $state(1);
  let priorityAnchorElement: HTMLElement | null = $state(null);

  const studyViewPrefs = untrack(() => plugin.getStudyInterfaceViewPreferences());
  let showImportanceIndicator = $state(studyViewPrefs.showImportanceIndicator !== false);

  async function handleStudySectionLabelsToggle(enabled: boolean) {
    showStudySectionLabels = enabled;
    plugin.settings.showStudySectionLabels = enabled;
    try {
      await plugin.saveSettings();
    } catch (error) {
      logger.error('[QuestionBankStudyInterface] 保存内容标签显示设置失败:', error);
    }
  }

  async function handleStudyTimersToggle(enabled: boolean) {
    showStudyTimers = enabled;
    plugin.settings.showStudyTimers = enabled;
    try {
      await plugin.saveSettings();
    } catch (error) {
      logger.error('[QuestionBankStudyInterface] 保存学习计时显示设置失败:', error);
    }
  }

  async function handleImportanceIndicatorToggle(enabled: boolean) {
    showImportanceIndicator = enabled;
    try {
      await plugin.saveStudyInterfaceViewPreferences({ showImportanceIndicator: enabled });
    } catch (error) {
      logger.error('[QuestionBankStudyInterface] 保存重要程度贴纸显示设置失败:', error);
    }
  }

  // 题目学习顺序设置
  let questionOrder = $state<'sequential' | 'random'>(studyViewPrefs.cardOrder || 'sequential');
  let choiceOptionOrder = $state<ChoiceOptionOrder>(studyViewPrefs.choiceOptionOrder || 'sequential');
  
  // 题目导航列数：桌面侧栏 1/3 列；移动端顶部「单列」= 单行横滑，「三列」= 三列网格
  let navColumnMode = $state<1 | 3>(isWeaveMobileLayout() ? 1 : 3);
  let mobileNavScrollEl: HTMLDivElement | null = $state(null);

  // 侧边栏紧凑模式
  let compactMode = $state(false);
  let compactModeSetting = $state<'auto' | 'fixed'>('auto');

  let sidebarContentEl: HTMLDivElement | null = $state(null);
  /** 观察器句柄勿放进 $state：cleanup 读写同一状态会触发 effect 死循环 */
  let sidebarResizeObserver: ResizeObserver | null = null;
  let questionContentEl: HTMLDivElement | null = $state(null);

  // 移动端状态（Platform + body 类，含平板会话）
  const isMobile = isWeaveMobileLayout();
  let showMobileStatsBar = $state(true); // 答题情况信息栏是否展开

  let questionBankOverlayEl = $state<HTMLDivElement | null>(null);
  let modalRef = $state<HTMLDivElement | null>(null);

  // 单题用时（墙钟 + 随考试暂停）
  let elapsedSeconds = $state(0);
  let timerInterval: number | null = null;
  const questionTimer = new StudyTimerService({ autoPauseSeconds: 0 });

  // 考试倒计时（0 = 不限时）
  const examTimer = new ExamSessionTimer();
  let examDuration = $state(0);
  /** 官方 view-header 已托管倒计时（移动端标签页）；为 true 时插件 Header 内倒计时隐藏以免重复 */
  let examCountdownHosted = $state(false);
  let remainingTime = $state(0);
  let isPaused = $state(false);
  let isCompletingTest = $state(false);
  const isPureExamMode = $derived(!!config?.options?.pureExamMode);
  /** 纯考试模式不展示即时正误反馈（解析/选项对错色） */
  const showAnswerFeedback = $derived(hasSubmitted && !isPureExamMode);

  const normalizedExamConfig = $derived(
    config ? normalizeQuestionBankModeConfig(config) : undefined
  );

  function resolveCurrentExamDurationMs(): number {
    return resolveExamDurationMs({
      sessionTimeLimit: currentSession?.config?.timeLimit,
      configTimeLimit: normalizedExamConfig?.timeLimit,
      examTimeLimitMinutes: getExamTimeLimitMinutes(normalizedExamConfig),
    });
  }

  // ===== 工具函数 =====
  
  /**
   * 统一错误处理函数
   * @param error 错误对象
   * @param operation 操作名称（用于日志）
   * @param userMessage 显示给用户的消息（可选，默认为"${operation}失败"）
   */
  function handleOperationError(error: unknown, operation: string, userMessage?: string) {
    const errorMessage = error instanceof Error ? error.message : t('study.questionBankUI.studyInterface.unknownError');
    logger.error(`[QuestionBankStudyInterface] ${operation} failed:`, error);
    new Notice(userMessage || t('study.questionBankUI.studyInterface.operationFailed', { error: errorMessage }));
  }

  // 自动解析当前题目的选择题数据（支持Obsidian渲染）
  // 使用 $derived 而非 $effect 避免无限循环；禁止在 derived 内打日志（翻题会拖主线程）
  let choiceQuestionDerived = $derived.by(() =>
    parseChoiceQuestionFromContent(currentQuestion?.question.content)
  );

  const orderedChoiceQuestionResult = $derived.by(() => {
    if (!choiceQuestionDerived || !currentQuestion?.question) {
      return null;
    }

    const seedSource = buildChoiceOrderSeedSource(
      currentQuestion.question,
      choiceQuestionDerived.question
    );
    return applyChoiceQuestionOptionOrder(choiceQuestionDerived, choiceOptionOrder, seedSource);
  });

  const isInputClozeQuestion = $derived.by(() =>
    isStudyInputClozeQuestion(currentQuestion?.question.content, choiceQuestionDerived)
  );

  const shortAnswerParts = $derived.by(() =>
    resolveStudyShortAnswerParts(
      currentQuestion?.question.content,
      choiceQuestionDerived,
      isInputClozeQuestion
    )
  );

  const isFreeTextQuestion = $derived.by(() =>
    isStudyFreeTextQuestion(
      currentQuestion?.question.content,
      choiceQuestionDerived,
      isInputClozeQuestion
    )
  );

  const shortAnswerReference = $derived.by(() =>
    resolveStudyShortAnswerReference(currentQuestion?.question.content, isFreeTextQuestion)
  );

  const currentQuestionClozeMode = $derived.by(() =>
    resolveStudyClozeMode(currentQuestion?.question.content)
  );

  const currentQuestionTypeLabel = $derived.by(() => {
    const key = resolveStudyQuestionTypeLabelKey({
      choice: choiceQuestionDerived,
      isInputCloze: isInputClozeQuestion,
      isFreeText: isFreeTextQuestion,
    });
    return t(`study.questionBankUI.studyInterface.${key}`);
  });

  function mapStoredChoiceAnswerToDisplayed(answer: string | string[] | null): string | string[] | null {
    return mapChoiceAnswerWithLabelMap(answer, orderedChoiceQuestionResult?.originalToDisplayedLabelMap);
  }

  function mapDisplayedChoiceAnswerToStored(answer: string | string[] | null): string | string[] | null {
    return mapChoiceAnswerWithLabelMap(answer, orderedChoiceQuestionResult?.displayedToOriginalLabelMap);
  }

  const clozeUserAnswers = $derived.by(() => {
    if (Array.isArray(userAnswer)) {
      return userAnswer;
    }

    if (typeof userAnswer === 'string' && userAnswer.trim()) {
      return [userAnswer];
    }

    return [];
  });

  const hasAnswerForSubmit = $derived.by(() =>
    hasSubmissionAnswer(userAnswer, isInputClozeQuestion)
  );

  function collectInputClozeAnswersFromDom(): string[] {
    return collectInputClozeAnswersFromContainer(questionContentEl, userAnswer);
  }

  function handleQuestionContentInput(event: Event) {
    if (!isInputClozeQuestion || hasSubmitted) {
      return;
    }

    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.dataset.clozeInput !== 'true') {
      return;
    }

    userAnswer = collectInputClozeAnswersFromDom();
  }

  function handleQuestionRenderComplete(container: HTMLElement) {
    if (!isInputClozeQuestion) {
      return;
    }

    const inputElements = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[data-cloze-input="true"]')
    );

    if (isPureExamMode && hasSubmitted) {
      inputElements.forEach((input) => {
        input.readOnly = true;
        input.disabled = true;
      });
      return;
    }

    inputElements.forEach((input) => {
      input.readOnly = false;
      input.disabled = false;
    });
  }

  /**
   * WEAVE_EXAM_SYNC_BOOT_v2
   * 配置完成后「开始考试」的主路径：整段同步，零 await。
   * 任一 await 都会让出微任务，移动端重复 setState 会在此时拆掉界面并永远转圈。
   */
  function bootFreshSessionSync(): void {
    const storage = plugin.examSessionStorage;
    if (!storage) {
      throw new Error(t('study.questionBankUI.entry.serviceNotReady'));
    }

    // Document quiz / staging: no local QuestionBankService — cards are in-memory or from Review API.
    sessionManager = new TestSessionManager(storage, undefined);

    void storage.clearInProgressSession(bankId).catch((error) => {
      logger.warn('[QuestionBankStudyInterface] 后台清理进行中会话失败:', error);
    });

    // 开考首屏只用题量+打乱，绝不智能 parse 全库（那是「正在准备测试」卡住的主因之一）
    const sessionQuestions = isStagingSession
      ? [...questions]
      : selectSessionQuestionsFast(questions, config, mode);

    if (sessionQuestions.length === 0) {
      throw new Error(t('study.questionBankUI.bankCollection.noFilteredQuestions'));
    }

    const resolvedQuestionCount = resolveSessionQuestionCount(
      config,
      mode,
      sessionQuestions.length
    );

    currentSession = sessionManager.startSessionSync(
      {
        bankId,
        bankName,
        mode: mode,
        shuffleQuestions: shouldShuffleSessionQuestions(config, questionOrder),
        shuffleOptions: shouldShuffleSessionOptions(config, choiceOptionOrder),
        questionCount: resolvedQuestionCount,
        timeLimit: normalizedExamConfig?.timeLimit
      },
      sessionQuestions
    );

    currentQuestion = sessionManager.getCurrentQuestion();
    if (!currentQuestion) {
      throw new Error(t('study.questionBankUI.bankCollection.noFilteredQuestions'));
    }
    startTimer();
    initExamTimer(false);
  }

  /** 恢复学习主路径：入口已带 persisted + questions，整段同步零 await */
  function bootResumeSessionSync(persisted: PersistedTestSession): void {
    const storage = plugin.examSessionStorage;
    if (!storage) {
      throw new Error(t('study.questionBankUI.entry.serviceNotReady'));
    }
    if (!Array.isArray(questions) || questions.length === 0) {
      throw new Error(t('study.questionBankUI.bankCollection.noFilteredQuestions'));
    }

    sessionManager = new TestSessionManager(storage, undefined);
    currentSession = sessionManager.restoreSessionSync(persisted, questions);
    if (!currentSession) {
      throw new Error(t('study.questionBankUI.studyInterface.startupFailed'));
    }

    currentQuestion = sessionManager.getCurrentQuestion();
    if (!currentQuestion) {
      throw new Error(t('study.questionBankUI.bankCollection.noFilteredQuestions'));
    }

    userAnswer = mapStoredChoiceAnswerToDisplayed(currentQuestion.userAnswer || null);
    hasSubmitted =
      currentQuestion.isCorrect !== null && currentQuestion.isCorrect !== undefined;
    startTimer();
    initExamTimer(true);
  }

  /**
   * 开考初始化：
   * - restart / 默认新开考 → 同步 bootFreshSessionSync（配置入口主路径）
   * - resume / prompt → 才走带超时的异步分支
   */
  async function initSession() {
    isLoading = true;
    initFailed = false;
    try {
      if (!Array.isArray(questions) || questions.length === 0) {
        throw new Error(t('study.questionBankUI.bankCollection.noFilteredQuestions'));
      }

      // 配置入口 restart：仅在 storage 尚未就绪时做极短等待，随后整段同步出题
      if (resumeBehavior === 'restart') {
        if (!(plugin.examSessionStorage)) {
          try {
            await Promise.race([
              plugin.requireExamRuntime(),
              new Promise<void>((resolve) => {
                window.setTimeout(resolve, 500);
              }),
            ]);
          } catch (error) {
            logger.warn('[QuestionBankStudyInterface] 题库服务等待失败:', error);
          }
        }
        bootFreshSessionSync();
        return;
      }

      if (!(plugin.examSessionStorage)) {
        try {
          await Promise.race([
            plugin.requireExamRuntime(),
            new Promise<void>((resolve) => {
              window.setTimeout(resolve, 800);
            }),
          ]);
        } catch (error) {
          logger.warn('[QuestionBankStudyInterface] 题库服务等待失败:', error);
        }
      }

      const storage = plugin.examSessionStorage;
      if (!storage) {
        throw new Error(t('study.questionBankUI.entry.serviceNotReady'));
      }

      sessionManager = new TestSessionManager(storage, undefined);

      if (resumeBehavior === 'prompt') {
        let persisted: Awaited<ReturnType<typeof storage.loadInProgressSession>> = null;
        try {
          persisted = await Promise.race([
            storage.loadInProgressSession(bankId),
            new Promise<null>((resolve) => {
              window.setTimeout(() => resolve(null), 1000);
            }),
          ]);
        } catch (error) {
          logger.warn('[QuestionBankStudyInterface] 读取进行中会话失败，改为新开考:', error);
        }

        if (persisted && persisted.status === 'in_progress') {
          isLoading = false;
          const choice = await showObsidianChoice<'resume' | 'restart'>(
            plugin.app,
            t('study.questionBankUI.studyInterface.resumePrompt'),
            {
              title: t('study.questionBankUI.studyInterface.resumeTitle'),
              cancelText: t('study.questionBankUI.studyInterface.cancel'),
              layout: 'horizontal',
              choices: [
                {
                  value: 'resume',
                  text: t('study.questionBankUI.studyInterface.resume'),
                  className: 'mod-cta'
                },
                {
                  value: 'restart',
                  text: t('study.questionBankUI.studyInterface.restart')
                }
              ]
            }
          );
          if (!choice) {
            onExit?.();
            return;
          }
          if (choice === 'restart') {
            isLoading = true;
            bootFreshSessionSync();
            return;
          }
          // 用户选恢复：persisted 已在上方读过，同步还原
          bootResumeSessionSync(persisted);
          return;
        } else {
          bootFreshSessionSync();
          return;
        }
      }

      // resumeBehavior === 'resume'：优先用入口旁路的 persisted，否则异步回退
      if (persistedSession) {
        bootResumeSessionSync(persistedSession);
        return;
      }

      try {
        currentSession = await Promise.race([
          sessionManager.restoreSession(bankId, questions),
          new Promise<null>((resolve) => {
            window.setTimeout(() => resolve(null), 1500);
          }),
        ]);
      } catch (error) {
        logger.warn('[QuestionBankStudyInterface] 恢复会话失败，改为新开考:', error);
        currentSession = null;
      }

      if (currentSession) {
        currentQuestion = sessionManager.getCurrentQuestion();
        if (currentQuestion) {
          userAnswer = mapStoredChoiceAnswerToDisplayed(currentQuestion.userAnswer || null);
          hasSubmitted = currentQuestion.isCorrect !== null && currentQuestion.isCorrect !== undefined;
          startTimer();
          initExamTimer(true);
          return;
        }
      }

      sessionManager = new TestSessionManager(storage, undefined);
      bootFreshSessionSync();
    } catch (error) {
      initFailed = true;
      handleOperationError(error, '初始化测试', t('study.questionBankUI.studyInterface.startupFailed'));
    } finally {
      isLoading = false;
    }
  }

  // 提交答案
  async function handleSubmitAnswer() {
    if (!sessionManager || !currentQuestion || hasSubmitted || isCompletingTest) {
      return;
    }

    try {
      let answerToSubmit: string | string[] | null = userAnswer;
      if (isInputClozeQuestion) {
        answerToSubmit = collectInputClozeAnswersFromDom();
        userAnswer = answerToSubmit;
      }

      if (!hasSubmissionAnswer(answerToSubmit, isInputClozeQuestion)) {
        return;
      }

      const normalizedAnswerToSubmit = answerToSubmit as string | string[];
      const sessionAnswerToSubmit = (choiceQuestionDerived
        ? mapDisplayedChoiceAnswerToStored(normalizedAnswerToSubmit)
        : normalizedAnswerToSubmit) as string | string[];

      const result = await sessionManager.submitAnswer({
        questionId: currentQuestion.questionId,
        answer: sessionAnswerToSubmit,
        timeSpent: Math.max(0, Math.round(questionTimer.getElapsedMs() / 1000))
      });

      hasSubmitted = true;

      // 同步更新 currentQuestion 的 isCorrect 状态
      // 确保UI能正确显示答题结果和解析内容
      if (currentQuestion) {
        currentQuestion.isCorrect = result.isCorrect;
        currentQuestion.userAnswer = sessionAnswerToSubmit;
        currentQuestion.submittedAt = new Date().toISOString();
        // 触发响应式更新
        currentQuestion = { ...currentQuestion };
      }

      // 更新当前会话
      currentSession = sessionManager.getCurrentSession();

      // 文档测验：无论标签页外壳还是模态/浮层，都必须写回源笔记注释。
      // 标签页走 onStagingQuestionReviewed；模态/浮层无回调时走默认写回。
      if (cardEditingDisabled && currentQuestion?.question) {
        const reviewContext = { isCorrect: result.isCorrect };
        try {
          if (onStagingQuestionReviewed) {
            await Promise.resolve(
              onStagingQuestionReviewed(currentQuestion.question, reviewContext)
            );
          } else {
            const writeResult = await writeDocumentQuizAttemptForCard(
              plugin.app,
              bankId,
              currentQuestion.question,
              reviewContext
            );
            if (writeResult && !writeResult.success) {
              logger.warn('[QuestionBankStudyInterface] 文档测验写回失败:', writeResult);
            }
          }
        } catch (writeError) {
          logger.warn('[QuestionBankStudyInterface] 文档测验写回异常:', writeError);
        }
      }

      if (isPureExamMode) {
        const isLastQuestion = (currentSession?.currentQuestionIndex ?? 0) >= ((currentSession?.totalQuestions ?? questions.length) - 1);
        if (isLastQuestion) {
          await handleCompleteTest();
        } else {
          await handleNextQuestion();
        }
        return;
      }
      
      //  调试日志：记录提交答案后的解析状态
      logger.debug('[QuestionBankStudyInterface] 提交答案后:', {
        hasSubmitted,
        hasExplanation: !!choiceQuestionDerived?.explanation,
        explanationLength: choiceQuestionDerived?.explanation?.length || 0,
        isCorrect: currentQuestion?.isCorrect,
        explanationContent: choiceQuestionDerived?.explanation
      });
    } catch (error) {
      handleOperationError(error, '提交答案', t('study.questionBankUI.studyInterface.submitAnswerFailed'));
    }
  }

  // 下一题
  async function handleNextQuestion() {
    if (!sessionManager) return;

    const hasNext = await sessionManager.moveToNextQuestion();
    
    if (hasNext) {
      // 使用刷新方法从数据库加载最新数据
      currentQuestion = await sessionManager.getCurrentQuestionWithRefresh();
      userAnswer = null;
      hasSubmitted = false;
      resetQuestionTimer();
      currentSession = sessionManager.getCurrentSession();
    } else {
      // 已经是最后一题，完成测试
      await handleCompleteTest();
    }
  }

  // 上一题（仅查看）
  async function handlePreviousQuestion() {
    if (!sessionManager) return;

    const hasPrev = await sessionManager.moveToPreviousQuestion();
    
    if (hasPrev) {
      // 使用刷新方法从数据库加载最新数据
      currentQuestion = await sessionManager.getCurrentQuestionWithRefresh();
      userAnswer = mapStoredChoiceAnswerToDisplayed(currentQuestion?.userAnswer || null);
      // 统一判断逻辑，确保已作答的题目正确显示状态
      hasSubmitted = currentQuestion?.isCorrect !== null && currentQuestion?.isCorrect !== undefined;
      currentSession = sessionManager.getCurrentSession();
      resetQuestionTimer();
      
      //  调试日志：记录切换后的状态
      logger.debug('[QuestionBankStudyInterface] 切换到上一题:', {
        hasSubmitted,
        isCorrect: currentQuestion?.isCorrect,
        userAnswer: currentQuestion?.userAnswer
      });
    }
  }

  // 完成测试：成功后保持 isCompletingTest，避免交卷前倒计时 tick 二次交卷
  async function handleCompleteTest(options?: { timedOut?: boolean; skipConfirm?: boolean }) {
    if (!sessionManager || isCompletingTest) return;

    // 用户主动交卷需二次确认；到时自动交卷 / 题组已空等内部收尾跳过
    if (!options?.timedOut && !options?.skipConfirm) {
      const confirmed = await showObsidianConfirm(
        plugin.app,
        t('study.questionBankUI.studyInterface.confirmCompleteSession'),
        {
          title: t('study.questionBankUI.studyInterface.confirmCompleteTitle'),
          confirmText: t('study.questionBankUI.studyInterface.confirmComplete'),
        }
      );
      if (!confirmed) return;
      // 确认等待期间可能已被到时自动交卷占用
      if (isCompletingTest) return;
    }

    isCompletingTest = true;
    stopTimer();
    pushExamCountdownToHost();
    try {
      // 交卷前落盘最新暂停累计，便于总用时扣除暂停
      await persistExamTimerState();
      const completedSession = await sessionManager.completeSession();

      if (options?.timedOut) {
        new Notice(t('study.questionBankUI.studyInterface.examTimeUp'));
      }

      if (isStagingSession) {
        onStagingSessionComplete?.(completedSession);
        return;
      }

      onComplete?.(completedSession);
    } catch (error) {
      // 仅失败时解锁，允许用户重试交卷
      isCompletingTest = false;
      pushExamCountdownToHost();
      handleOperationError(error, '完成测试', t('study.questionBankUI.studyInterface.completeTestFailed'));
    }
  }

  /** 唯一编辑态宿主同步入口（禁止再散落 updateEditMode + 平行 $effect） */
  function syncHostEditMode(editing: boolean): void {
    viewInstance?.updateEditMode?.(editing, mobileHostOwnerToken);
  }

  // 撤销答案
  async function handleUndoAnswer() {
    if (!canUndo || !currentQuestion || !sessionManager) {
      return;
    }

    try {
      const undone = await sessionManager.undoCurrentAnswer();
      if (!undone) {
        return;
      }

      undoCount++;
      userAnswer = null;
      hasSubmitted = false;
      currentSession = sessionManager.getCurrentSession();
      if (currentQuestion) {
        currentQuestion = {
          ...currentQuestion,
          userAnswer: null,
          isCorrect: null,
          timeSpent: 0,
          submittedAt: null,
        };
      }
      resetQuestionTimer();
    } catch (error) {
      handleOperationError(error, '撤销答案', t('study.questionBankUI.studyInterface.submitAnswerFailed'));
    }
  }

  // 收藏功能
  async function handleToggleFavorite() {
    if (!currentQuestion) return;

    const tags = currentQuestion.question.tags || [];
    const isFavorited = tags.includes(QUESTION_BANK_FAVORITE_TAG);

    if (isFavorited) {
      currentQuestion.question.tags = tags.filter(tag => tag !== QUESTION_BANK_FAVORITE_TAG);
      new Notice(t('study.questionBankUI.studyInterface.unfavoriteSuccess'));
    } else {
      currentQuestion.question.tags = [...tags, QUESTION_BANK_FAVORITE_TAG];
      new Notice(t('study.questionBankUI.studyInterface.favoriteSuccess'));
    }

    try {
      if (cardEditingDisabled) {
        await persistDocumentQuizAnnotationMeta(currentQuestion.question, {
          favorited: (currentQuestion.question.tags || []).includes(QUESTION_BANK_FAVORITE_TAG),
        });
      } else {
        await saveMemoryCard(plugin, currentQuestion.question, 'update');
      }
      currentQuestion = { ...currentQuestion };
    } catch (error) {
      handleOperationError(error, '保存收藏状态', t('study.questionBankUI.studyInterface.saveFailed'));
    }
  }

  /** 文档测验：收藏 / 优先级写入源笔记 weave-test-stats 注释 */
  async function persistDocumentQuizAnnotationMeta(
    card: Card,
    meta: { favorited?: boolean; priority?: number }
  ): Promise<void> {
    const sessionId = parseDocumentQuizSessionIdFromBankId(bankId);
    if (!sessionId) {
      throw new Error('document quiz session missing');
    }

    const sessionService = getDocumentQuizSessionService();
    const quizSession = sessionService.getSession(sessionId);
    const item = sessionService.findItemByCardUuid(sessionId, card.uuid);
    if (!quizSession || !item) {
      throw new Error('document quiz item missing');
    }

    const file = plugin.app.vault.getAbstractFileByPath(quizSession.filePath);
    if (!(file instanceof TFile)) {
      throw new Error('document quiz source file missing');
    }

    const writer = new DocumentQuizStatsWriter(plugin.app);
    const result = await writer.upsertAnnotationMeta({
      file,
      item,
      favorited: meta.favorited,
      priority: meta.priority,
      allItems: quizSession.items,
    });
    if (!result.success) {
      throw new Error(result.error || 'failed to write annotation meta');
    }

    if (result.blockId && !card.sourceBlock) {
      card.sourceBlock = result.blockId;
    }
  }

  // 编辑功能切换
  async function handleToggleEdit() {
    if (cardEditingDisabled) {
      return;
    }
    if (!currentQuestion) {
      logger.warn('[QuestionBankStudyInterface] No current question for editing');
      return;
    }

    if (!showEditModal) {
      await enterEditMode();
    } else {
      await exitEditMode();
    }
  }

  // 进入编辑模式
  async function enterEditMode() {
    if (cardEditingDisabled) {
      return;
    }
    tempFileUnavailable = false;
    // 必须在创建桥接 Markdown leaf 之前同步标记：否则 active-leaf-change 会把标签页当成离开而打乱界面
    syncHostEditMode(true);
    showEditModal = true;
    pushExamCountdownToHost();
    await tick();
  }

  // 退出编辑模式（保存并关闭）
  async function exitEditMode() {
    if (!editorPoolManager) {
      logger.error('[QuestionBankStudyInterface] Cannot save: editorPoolManager not available');
      showEditModal = false;
      syncHostEditMode(false);
      pushExamCountdownToHost();
      return;
    }

    try {
      const result = await saveCurrentCard();
      
      if (result.success && result.updatedCard) {
        new Notice(t('study.questionBankUI.studyInterface.cardSaved'));
        await handleEditorComplete(result.updatedCard);
      } else if (isMissingEditorSessionError(result.error)) {
        // 标签页下编辑器重建竞态：会话已丢，直接退出编辑态，避免空白卡住
        logger.warn('[QuestionBankStudyInterface] 编辑会话已失效，退出编辑态:', result.error);
        handleEditorCancel();
      } else {
        handleSaveFailure(result.error);
      }
    } catch (error) {
      if (isMissingEditorSessionError(error)) {
        logger.warn('[QuestionBankStudyInterface] 编辑会话已失效，退出编辑态:', error);
        handleEditorCancel();
        return;
      }
      handleSaveError(error);
    }
  }

  function isMissingEditorSessionError(error: unknown): boolean {
    const message =
      typeof error === 'string'
        ? error
        : error instanceof Error
          ? error.message
          : '';
    return message.includes('会话不存在');
  }

  // 保存当前编辑的卡片
  async function saveCurrentCard() {
    if (!editorPoolManager || !currentQuestion) {
      throw new Error('Editor or question not available');
    }

    const sessionCardId = editorSessionId;
    const actualCardId = currentQuestion.question.uuid;
    
    return await editorPoolManager.finishEditing(sessionCardId, true, {
      isStudySession: true,
      targetCardId: actualCardId
    });
  }

  // 处理保存失败
  function handleSaveFailure(error?: string) {
    handleOperationError(
      error || t('study.questionBankUI.studyInterface.unknownError'),
      '保存卡片（点击预览）',
      `${t('study.questionBankUI.studyInterface.saveFailed')}: ${error || t('study.questionBankUI.studyInterface.unknownError')}`
    );
    // 保持编辑模式，用户可以继续编辑或重试
  }

  // 处理保存异常
  function handleSaveError(error: unknown) {
    handleOperationError(error, '保存卡片（点击预览）', t('study.questionBankUI.studyInterface.saveFailed'));
    // 保持编辑模式
  }

  // 编辑器完成回调
  function syncEditedQuestionInMemory(updatedCard: Card) {
    const globalIndex = questions.findIndex((q) => q.uuid === updatedCard.uuid);
    if (globalIndex !== -1) {
      questions[globalIndex] = updatedCard;
      questions = [...questions];
    }

    if (sessionManager && currentSession) {
      const questionIndex = currentSession.questions.findIndex(
        (q) => q.questionId === updatedCard.uuid
      );
      if (questionIndex !== -1) {
        // $state 深代理：就地更新即可刷新 UI，并与 manager 内同一会话对象保持一致
        currentSession.questions[questionIndex].question = updatedCard;
      }
    }

    if (currentQuestion) {
      currentQuestion = {
        ...currentQuestion,
        question: updatedCard
      };
    }
  }

  async function handleEditorComplete(updatedCard: Card) {
    // Notice提示由调用者显示，避免重复
    
    // 四层数据同步，修正时序问题
    
    try {
      if (isStagingSession && !cardEditingDisabled) {
        await Promise.resolve(onStagingCardEdited?.(updatedCard));
        syncEditedQuestionInMemory(updatedCard);
      } else if (!isStagingSession) {
      // 0. 先保存到数据库
      const saveResult = await saveMemoryCard(plugin, updatedCard, 'update');
      if (!saveResult.success) {
        throw new Error(saveResult.error || t('study.questionBankUI.studyInterface.saveFailed'));
      }
      logger.debug('[QuestionBankStudyInterface] 卡片已保存到数据库:', updatedCard.uuid);
      
      // 1. 同步到会话层（最重要！确保切换题目后数据不丢失）
      if (sessionManager && currentSession) {
        const questionIndex = currentSession.questions.findIndex(
          q => q.questionId === updatedCard.uuid
        );
        if (questionIndex !== -1) {
          // 直接修改会话中的question对象
          currentSession.questions[questionIndex].question = updatedCard;
        }
      }
      
      // 2. 同步到全局questions数组
      const globalIndex = questions.findIndex(q => q.uuid === updatedCard.uuid);
      if (globalIndex !== -1) {
        questions[globalIndex] = updatedCard;
        questions = [...questions]; // 触发响应式更新
      }
      
      // 2.5 更新 QuestionBankService 的内存缓存
      // 否则 getCurrentQuestionWithRefresh 会从旧缓存加载数据
      if (plugin.questionBankService?.updateQuestion) {
        try {
          await plugin.questionBankService.updateQuestion(updatedCard.uuid, {
            content: updatedCard.content,
            modified: updatedCard.modified,
            metadata: updatedCard.metadata,
            tags: updatedCard.tags,
            priority: updatedCard.priority,
            stats: updatedCard.stats
          });
          logger.debug('[QuestionBankStudyInterface] QuestionBankService 缓存已更新');
        } catch (error) {
          logger.warn('[QuestionBankStudyInterface] 更新 QuestionBankService 缓存失败:', error);
        }
      }
      
      // 3. 更新界面层（currentQuestion）
      // 直接创建新对象，不要重新获取，避免时序问题
      if (currentQuestion) {
        // 创建新的 currentQuestion 对象，确保触发响应式
        currentQuestion = {
          ...currentQuestion,
          question: updatedCard  // 使用最新的卡片数据
        };
      }
      }
      
    } catch (error) {
      logger.error('[QuestionBankStudyInterface] 保存卡片到数据库失败:', error);
      new Notice(`${t('study.questionBankUI.studyInterface.saveFailed')}: ${error instanceof Error ? error.message : t('study.questionBankUI.studyInterface.unknownError')}`);
      // 发生错误时不退出编辑模式，让用户可以重试
      return;
    }
    
    // 退出编辑模式
    showEditModal = false;
    tempFileUnavailable = false;
    isClozeMode = false;
    syncHostEditMode(false);
    pushExamCountdownToHost();
  }

  // 编辑器取消回调
  function handleEditorCancel() {
    showEditModal = false;
    tempFileUnavailable = false;
    isClozeMode = false;
    syncHostEditMode(false);
    pushExamCountdownToHost();
  }

  // 挖空预览切换回调
  function handleToggleCloze() {
    isClozeMode = !isClozeMode;
  }

  function getCurrentQuestionPreview(): string {
    if (!currentQuestion) return '';
    return currentQuestion.question.content.slice(0, 30) || `ID: ${currentQuestion.question.uuid}`;
  }

  async function refreshCurrentQuestionAfterRemoval(): Promise<void> {
    if (!sessionManager) {
      currentQuestion = null;
      userAnswer = null;
      hasSubmitted = false;
      return;
    }

    currentQuestion = await sessionManager.getCurrentQuestionWithRefresh();
    if (currentQuestion) {
      userAnswer = mapStoredChoiceAnswerToDisplayed(currentQuestion.userAnswer || null);
      hasSubmitted =
        currentQuestion.isCorrect !== null && currentQuestion.isCorrect !== undefined;
    } else {
      userAnswer = null;
      hasSubmitted = false;
    }
    currentSession = sessionManager.getCurrentSession();
    resetQuestionTimer();
  }

  async function advanceAfterQuestionRemoved(removedCardId: string): Promise<'empty' | 'advanced'> {
    if (showEditModal) {
      showEditModal = false;
      tempFileUnavailable = false;
      isClozeMode = false;
    }

    questions = questions.filter((question) => question.uuid !== removedCardId);

    if (sessionManager) {
      const removalResult = await sessionManager.removeQuestionFromSession(removedCardId);
      if (removalResult === 'empty' || questions.length === 0) {
        return 'empty';
      }

      await refreshCurrentQuestionAfterRemoval();
      return 'advanced';
    }

    if (questions.length === 0) {
      return 'empty';
    }

    const nextCard = questions[0];
    currentQuestion = {
      questionId: nextCard.uuid,
      question: nextCard,
      userAnswer: null,
      correctAnswer: null,
      isCorrect: null,
      timeSpent: 0,
      submittedAt: null,
    };
    userAnswer = null;
    hasSubmitted = false;
    resetQuestionTimer();
    return 'advanced';
  }

  async function finalizeQuestionRemoval(
    removedCardId: string,
    successNoticeKey: string,
    options?: { stagingDiscard?: boolean }
  ): Promise<void> {
    if (options?.stagingDiscard) {
      onStagingDiscard?.(removedCardId);
    }

    const advanceResult = await advanceAfterQuestionRemoved(removedCardId);
    if (advanceResult === 'empty') {
      stopTimer();
      if (isStagingSession) {
        await handleCompleteTest({ skipConfirm: true });
        return;
      }

      new Notice(t('study.questionBankUI.studyInterface.allQuestionsDeleted'));
      if (sessionManager?.getCurrentSession()) {
        await handleCompleteTest({ skipConfirm: true });
      } else {
        onExit?.();
      }
      return;
    }

    plugin.app.workspace.trigger('Weave:data-changed');
    new Notice(t(successNoticeKey));
  }

  // 移除：仅从考试题组解除引用并清理考试测试数据，保留记忆牌组卡片
  async function handleRemoveCard(skipConfirm = false) {
    if (!currentQuestion) return;

    if (!skipConfirm && !enableDirectDelete) {
      const confirmed = await showObsidianConfirm(
        plugin.app,
        t('study.questionBankUI.studyInterface.confirmRemoveMessage', {
          content: getCurrentQuestionPreview(),
        }),
        {
          title: t('study.questionBankUI.studyInterface.confirmRemoveTitle'),
          confirmText: t('study.questionBankUI.studyInterface.confirmRemoveAction'),
          cancelText: t('study.questionBankUI.studyInterface.cancel'),
          confirmClass: 'mod-warning',
        }
      );
      if (!confirmed) return;
    }

    try {
      const removedCardId = currentQuestion.question.uuid;

      if (isStagingSession) {
        await finalizeQuestionRemoval(removedCardId, 'study.questionBankUI.studyInterface.cardRemoved', {
          stagingDiscard: true,
        });
        return;
      }

      if (!plugin.questionBankService?.removeQuestionsFromBank) {
        new Notice(t('study.questionBankUI.bankCollection.serviceNotReady'));
        return;
      }

      await plugin.questionBankService.removeQuestionsFromBank(bankId, [removedCardId]);
      await finalizeQuestionRemoval(removedCardId, 'study.questionBankUI.studyInterface.cardRemoved');
    } catch (error) {
      handleOperationError(
        error,
        '移除题目',
        t('study.questionBankUI.studyInterface.removeCardFailed')
      );
    }
  }

  // 删除：从记忆牌组与考试题组中彻底删除卡片
  async function handleDeleteCard(skipConfirm = false) {
    if (!currentQuestion) return;

    if (!skipConfirm && !enableDirectDelete) {
      const confirmed = await showObsidianConfirm(
        plugin.app,
        `${t('study.questionBankUI.studyInterface.confirmDeleteMessage', {
          content: getCurrentQuestionPreview(),
        })}\n${t('study.questionBankUI.studyInterface.deleteIrreversible')}`,
        {
          title: t('study.questionBankUI.studyInterface.confirmDeleteTitle'),
          confirmText: t('common.confirmDelete'),
          cancelText: t('study.questionBankUI.studyInterface.cancel'),
          confirmClass: 'mod-warning',
        }
      );
      if (!confirmed) return;
    }

    try {
      const deletedCardId = currentQuestion.question.uuid;

      if (isStagingSession) {
        await finalizeQuestionRemoval(deletedCardId, 'study.questionBankUI.studyInterface.cardDeleted', {
          stagingDiscard: true,
        });
        return;
      }

      const deleteResult = await deleteMemoryCard(plugin, deletedCardId);
      if (!deleteResult.success) {
        throw new Error(deleteResult.error || t('study.questionBankUI.studyInterface.deleteCardFailed'));
      }

      if (plugin.questionBankService?.cleanupDeletedMemoryCards) {
        await plugin.questionBankService.cleanupDeletedMemoryCards([deletedCardId]);
      }

      await finalizeQuestionRemoval(deletedCardId, 'study.questionBankUI.studyInterface.cardDeleted');
    } catch (error) {
      handleOperationError(
        error,
        '删除卡片',
        t('study.questionBankUI.studyInterface.deleteCardFailed')
      );
    }
  }

  // 重要程度功能
  function handleChangePriority(priority?: 1 | 2 | 3 | 4) {
    if (!currentQuestion) return;

    if (isCardPriorityLevel(priority)) {
      void confirmChangePriority(priority);
      return;
    }

    const currentPriority = (currentQuestion.question.priority || 1) as 1 | 2 | 3 | 4;
    selectedPriority = currentPriority;

    if (isMobile) {
      const menu = new Menu();

      const priorityOptions: Array<{
        value: 1 | 2 | 3 | 4;
        label: string;
        icon: string;
      }> = [
        { value: 1, label: t('study.questionBankUI.studyInterface.importanceLow'), icon: 'chevrons-down' },
        { value: 2, label: t('study.questionBankUI.studyInterface.importanceMedium'), icon: 'minus' },
        { value: 3, label: t('study.questionBankUI.studyInterface.importanceHigh'), icon: 'chevrons-up' },
        { value: 4, label: t('study.questionBankUI.studyInterface.importanceVeryHigh'), icon: 'flame' }
      ];

      priorityOptions.forEach((option) => {
        menu.addItem((item) => {
          const title = option.value === currentPriority
            ? t('study.questionBankUI.studyInterface.currentPrefix', { label: option.label })
            : t('study.questionBankUI.studyInterface.setToPrefix', { label: option.label });

          item
            .setTitle(title)
            .setIcon(option.value === currentPriority ? 'check' : option.icon)
            .onClick(() => {
              if (option.value !== currentPriority) {
                void confirmChangePriority(option.value);
              }
            });
        });
      });

      menu.showAtPosition({
        x: Math.round(window.innerWidth / 2),
        y: Math.round(window.innerHeight / 2)
      });
      return;
    }

    showPriorityModal = true;
  }

  async function confirmChangePriority(priority: 1 | 2 | 3 | 4) {
    if (!currentQuestion) return;

    try {
      const updatedCard = applyPriorityUpdateToCard(
        currentQuestion.question,
        priority,
        new Date().toISOString()
      );

      if (cardEditingDisabled) {
        await persistDocumentQuizAnnotationMeta(updatedCard, { priority });
        currentQuestion.question = {
          ...currentQuestion.question,
          priority,
          modified: updatedCard.modified,
        };
        currentQuestion = { ...currentQuestion };
      } else {
        // 保存卡片（we_priority 写入 YAML，避免重载后重要性丢失）
        const result = await saveMemoryCard(plugin, updatedCard, 'update');
        if (!result.success) {
          throw new Error(result.error || t('study.questionBankUI.studyInterface.updatePriorityFailed'));
        }
        const saved = result.data || updatedCard;
        currentQuestion.question = {
          ...currentQuestion.question,
          content: saved.content,
          priority: saved.priority ?? priority,
          modified: saved.modified || updatedCard.modified,
        };
        currentQuestion = { ...currentQuestion };
      }

      const priorityText = [
        '',
        t('study.questionBankUI.studyInterface.importanceLow'),
        t('study.questionBankUI.studyInterface.importanceMedium'),
        t('study.questionBankUI.studyInterface.importanceHigh'),
        t('study.questionBankUI.studyInterface.importanceVeryHigh')
      ][priority] || t('study.questionBankUI.studyInterface.importanceMedium');
      new Notice(t('study.questionBankUI.studyInterface.priorityUpdated', { label: priorityText }));
      showPriorityModal = false;
    } catch (error) {
      handleOperationError(error, '更新重要程度', t('study.questionBankUI.studyInterface.updatePriorityFailed'));
    }
  }

  // 处理题目学习顺序切换
  function handleQuestionOrderChange(newOrder: 'sequential' | 'random') {
    questionOrder = newOrder;
    void plugin.saveStudyInterfaceViewPreferences({ cardOrder: newOrder });
    
    // 提示用户：顺序将在下次学习时生效
    new Notice(t('study.questionBankUI.studyInterface.questionOrderChanged', {
      order: newOrder === 'random'
        ? t('study.questionBankUI.studyInterface.randomOrder')
        : t('study.questionBankUI.studyInterface.sequentialOrder')
    }));
  }

  function handleChoiceOptionOrderChange(newOrder: ChoiceOptionOrder) {
    const storedAnswer = currentQuestion?.userAnswer || null;
    choiceOptionOrder = newOrder;
    void plugin.saveStudyInterfaceViewPreferences({ choiceOptionOrder: newOrder });
    let noticeMessage = t('study.questionBankUI.studyInterface.optionOrderChanged', {
      order: newOrder === 'random'
        ? t('study.questionBankUI.studyInterface.randomOrder')
        : t('study.questionBankUI.studyInterface.sequentialOrder')
    });
    if (choiceQuestionDerived) {
      if (hasSubmitted) {
        const nextOrderedChoice = applyChoiceQuestionOptionOrder(
          choiceQuestionDerived,
          newOrder,
          buildChoiceOrderSeedSource(
            currentQuestion?.question ?? {},
            choiceQuestionDerived.question
          )
        );
        userAnswer = mapChoiceAnswerWithLabelMap(storedAnswer, nextOrderedChoice.originalToDisplayedLabelMap);
      } else {
        userAnswer = null;
        noticeMessage += t('study.questionBankUI.studyInterface.optionOrderReset');
      }
    }
    new Notice(noticeMessage);
  }

  // 处理导航列数模式切换
  function handleNavColumnModeChange(mode: 1 | 3) {
    navColumnMode = mode;
    new Notice(t('study.questionBankUI.studyInterface.navigationColumnsChanged', {
      mode: mode === 1
        ? t('study.questionBankUI.studyInterface.singleColumn')
        : t('study.questionBankUI.studyInterface.threeColumns')
    }));
    if (isMobile && mode === 1) {
      void scrollMobileNavCurrentIntoView();
    }
  }

  /** 移动端单行导航：把当前题号滚到可视区中间 */
  async function scrollMobileNavCurrentIntoView() {
    if (!isMobile || navColumnMode !== 1 || !showNavigator) {
      return;
    }
    await tick();
    const currentCell = mobileNavScrollEl?.querySelector<HTMLElement>(".mobile-nav-cell.current");
    currentCell?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }

  // 处理紧凑模式切换
  function handleCompactModeSettingChange(setting: 'auto' | 'fixed') {
    compactModeSetting = setting;
    
    if (setting === 'fixed') {
      compactMode = true;
      new Notice(t('study.questionBankUI.studyInterface.sidebarCompactFixed'));
    } else {
      compactMode = false;
      new Notice(t('study.questionBankUI.studyInterface.sidebarCompactAuto'));
    }
  }

  function checkSidebarCompactMode() {
    if (!sidebarContentEl) return;
    const toolbarEl = sidebarContentEl.querySelector('.weave-vertical-toolbar') as HTMLElement | null;
    if (!toolbarEl) return;
    const diff = toolbarEl.scrollHeight - toolbarEl.clientHeight;
    const nextCompact = diff > 8;
    // 相等不写，避免 ResizeObserver ↔ compactMode ↔ 布局抖振
    if (compactMode !== nextCompact) {
      compactMode = nextCompact;
    }
  }

  function bindSidebarCompactObserver(): void {
    sidebarResizeObserver?.disconnect();
    sidebarResizeObserver = null;
    if (!showSidebar || isMobile || isPureExamMode || compactModeSetting === 'fixed') {
      return;
    }
    if (!sidebarContentEl) return;
    const toolbarEl = sidebarContentEl.querySelector('.weave-vertical-toolbar') as HTMLElement | null;
    if (!toolbarEl) return;
    checkSidebarCompactMode();
    sidebarResizeObserver = new ResizeObserver(() => {
      checkSidebarCompactMode();
    });
    sidebarResizeObserver.observe(toolbarEl);
  }

  // 侧栏显隐 / 紧凑策略变化时重绑观察器；fixed 模式由设置回调写 compactMode，此处不读不写
  $effect(() => {
    void showSidebar;
    void compactModeSetting;
    void isPureExamMode;
    void sidebarContentEl;
    if (compactModeSetting === 'fixed') {
      sidebarResizeObserver?.disconnect();
      sidebarResizeObserver = null;
      return;
    }
    tick().then(() => {
      bindSidebarCompactObserver();
    });
    return () => {
      sidebarResizeObserver?.disconnect();
      sidebarResizeObserver = null;
    };
  });

  // 退出测试
  async function handleExit() {
    // 如果正在编辑，先保存再退出
    if (showEditModal && editorPoolManager) {
      //  使用 Obsidian Modal 代替原生确认框，避免焦点劫持问题
      const confirmExit = await showObsidianConfirm(
        plugin.app,
        t('study.questionBankUI.studyInterface.confirmExitEditing'),
        {
          title: t('study.questionBankUI.studyInterface.confirmExitTitle'),
          confirmText: t('study.questionBankUI.studyInterface.saveAndExit')
        }
      );
      if (!confirmExit) return;
      
      try {
        // 保存编辑内容
        await exitEditMode();
        logger.debug('[QuestionBankStudyInterface] 已保存编辑内容');
      } catch (error) {
        logger.error('[QuestionBankStudyInterface] 保存编辑内容失败:', error);
        new Notice(t('study.questionBankUI.studyInterface.saveFailedCancelExit'));
        return;
      }
    }
    
    //  使用 Obsidian Modal 代替原生确认框，避免焦点劫持问题
    const confirmed = await showObsidianConfirm(
      plugin.app,
      t('study.questionBankUI.studyInterface.confirmExitSession'),
      {
        title: t('study.questionBankUI.studyInterface.confirmExitTitle'),
        confirmText: t('study.questionBankUI.studyInterface.exit')
      }
    );
    if (!confirmed) return;

    if (sessionManager) {
      await sessionManager.cancelSession();
    }
    
    stopTimer();
    
    if (onExit) {
      onExit();
    }
  }

  // 跳转到指定题目
  async function handleJumpToQuestion(index: number) {
    if (!sessionManager) return;
    
    try {
      await sessionManager.jumpToQuestion(index);
      // 使用刷新方法从数据库加载最新数据
      currentQuestion = await sessionManager.getCurrentQuestionWithRefresh();
      
      // 统一答案状态判断逻辑
      if (currentQuestion) {
        userAnswer = mapStoredChoiceAnswerToDisplayed(currentQuestion.userAnswer || null);
        hasSubmitted = currentQuestion.isCorrect !== null && currentQuestion.isCorrect !== undefined;
      } else {
        userAnswer = null;
        hasSubmitted = false;
      }
      
      currentSession = sessionManager.getCurrentSession();
      resetQuestionTimer();
      void scrollMobileNavCurrentIntoView();
      
      //  调试日志：记录跳转后的状态
      logger.debug('[QuestionBankStudyInterface] 跳转到题目:', {
        index,
        hasSubmitted,
        isCorrect: currentQuestion?.isCorrect,
        userAnswer: currentQuestion?.userAnswer
      });
    } catch (error) {
      handleOperationError(error, '跳转题目', t('study.questionBankUI.studyInterface.jumpQuestionFailed'));
    }
  }

  function syncExamTimerUi() {
    examDuration = examTimer.getDurationMs();
    isPaused = examTimer.isPaused();
    remainingTime = examTimer.getRemainingMs();
    pushExamCountdownToHost();
  }

  /**
   * 命令式将考试倒计时推到官方顶栏（移动端标签页）。
   * 唯一推送点：由 tick / 暂停 / 编辑进出 / 交卷调用；禁止再用 $effect 订阅 remainingTime。
   *
   * 注意：编辑/交卷时会清掉顶栏芯片并把 examCountdownHosted=false。
   * 这不代表应回退到插件 Header 显示——Header 需同时用 showEditModal / isCompletingTest 隐藏。
   */
  function pushExamCountdownToHost() {
    try {
      const host = viewInstance;
      if (!host || typeof host.setExamCountdownState !== "function") {
        examCountdownHosted = false;
        return;
      }

      const visible =
        currentSession?.mode === "exam" &&
        examDuration > 0 &&
        !showEditModal &&
        !isCompletingTest;

      if (!visible) {
        host.setExamCountdownState(null, mobileHostOwnerToken);
        examCountdownHosted = false;
        return;
      }

      examCountdownHosted = Boolean(
        host.setExamCountdownState(
          {
            remainingMs: remainingTime,
            isPaused,
            visible: true,
            onTogglePause: handleTogglePause,
          },
          mobileHostOwnerToken
        )
      );
    } catch (error) {
      examCountdownHosted = false;
      logger.warn('[QuestionBankStudyInterface] 推送考试倒计时到宿主失败:', error);
    }
  }

  async function persistExamTimerState() {
    if (!sessionManager || !examTimer.isEnabled()) {
      return;
    }
    try {
      await sessionManager.updateExamTimerState(examTimer.getPersistedState());
      currentSession = sessionManager.getCurrentSession();
    } catch (error) {
      logger.warn('[QuestionBankStudyInterface] 持久化考试计时状态失败:', error);
    }
  }

  function syncQuestionTimerWithExamPause() {
    questionTimer.setPaused(examTimer.isPaused(), "exam");
    elapsedSeconds = Math.floor(questionTimer.getElapsedMs() / 1000);
  }

  function resetQuestionTimer() {
    questionTimer.reset();
    if (examTimer.isPaused()) {
      questionTimer.setPaused(true, "exam");
    }
    elapsedSeconds = 0;
  }

  // 暂停/继续倒计时（手动）
  function handleTogglePause() {
    if (!examTimer.isEnabled()) {
      return;
    }
    examTimer.toggleManual();
    syncExamTimerUi();
    syncQuestionTimerWithExamPause();
    void persistExamTimerState();
  }

  /** 视图失活：自动暂停倒计时（不覆盖手动暂停语义） */
  export function pause(): void {
    if (!examTimer.isEnabled() || isCompletingTest) {
      return;
    }
    examTimer.setPaused(true, "view");
    syncExamTimerUi();
    syncQuestionTimerWithExamPause();
    void persistExamTimerState();
  }

  /** 视图激活：仅解除视图暂停 */
  export function resume(): void {
    if (!examTimer.isEnabled() || isCompletingTest) {
      return;
    }
    examTimer.setPaused(false, "view");
    syncExamTimerUi();
    syncQuestionTimerWithExamPause();
    void persistExamTimerState();
  }

  // 初始化考试倒计时（examDuration === 0 表示不限时）
  function initExamTimer(fromRestore = false) {
    if (currentSession?.mode !== 'exam') {
      return;
    }

    const durationMs = resolveCurrentExamDurationMs();

    if (durationMs <= 0) {
      examTimer.configure(0);
      syncExamTimerUi();
      return;
    }

    if (fromRestore && currentSession.startTime) {
      const startTime = new Date(currentSession.startTime).getTime();
      const saved = currentSession.examTimerState;
      examTimer.restore({
        durationMs,
        startTime,
        totalPausedMs: saved?.totalPausedMs,
        pausedAt: saved?.pausedAt,
      });
    } else {
      examTimer.configure(durationMs, Date.now());
    }

    syncExamTimerUi();
    syncQuestionTimerWithExamPause();

    if (examTimer.isExpired()) {
      remainingTime = 0;
      void handleCompleteTest({ timedOut: true });
    }
  }

  // 考试倒计时 tick：更新本地 remainingTime，并命令式推送官方顶栏（不再经 $effect 订阅 remainingTime）
  $effect(() => {
    if (
      currentSession?.mode === 'exam'
      && examDuration > 0
      && examTimer.isEnabled()
      && !isPaused
      && !isCompletingTest
    ) {
      const interval = window.setInterval(() => {
        remainingTime = examTimer.getRemainingMs();
        pushExamCountdownToHost();

        if (remainingTime === 0) {
          window.clearInterval(interval);
          void handleCompleteTest({ timedOut: true });
        }
      }, EXAM_COUNTDOWN_TICK_MS);

      return () => window.clearInterval(interval);
    }
  });

  // 单题计时 UI 刷新（墙钟源）
  function startTimer() {
    stopTimer();
    resetQuestionTimer();
    timerInterval = window.setInterval(() => {
      elapsedSeconds = Math.floor(questionTimer.getElapsedMs() / 1000);
    }, 250);
  }

  function stopTimer() {
    if (timerInterval) {
      window.clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  // 处理单选答案（直接写入 $state，勿经代理服务实例）
  function handleSingleChoiceSelect(optionId: string) {
    if (hasSubmitted || !optionId) {
      return;
    }
    userAnswer = optionId;
  }

  // 处理多选答案
  function handleMultipleChoiceToggle(optionId: string) {
    if (hasSubmitted || !optionId) {
      return;
    }

    const current = Array.isArray(userAnswer) ? userAnswer : [];
    const index = current.indexOf(optionId);
    userAnswer =
      index > -1
        ? current.filter((id) => id !== optionId)
        : [...current, optionId];
  }

  // 进度/题号必须依赖 $state 的 currentSession（sessionManager 故意非响应式）
  const currentQuestionIndex = $derived(currentSession?.currentQuestionIndex ?? 0);
  const progress = $derived.by(() => {
    const session = currentSession;
    if (!session) {
      return {
        current: 1,
        total: questions.length,
        percentage: 0,
        answered: 0,
        unanswered: questions.length,
      };
    }
    const answered = session.correctCount + session.wrongCount;
    const total = session.totalQuestions || questions.length;
    return {
      current: session.currentQuestionIndex + 1,
      total,
      percentage: total > 0 ? (answered / total) * 100 : 0,
      answered,
      unanswered: Math.max(0, total - answered),
    };
  });

  // 获取统计信息
  const stats = $derived.by(() => {
    if (!currentSession) {
      return { correctCount: 0, wrongCount: 0, accuracy: 0 };
    }
    return {
      correctCount: currentSession.correctCount,
      wrongCount: currentSession.wrongCount,
      accuracy: currentSession.correctCount + currentSession.wrongCount > 0
        ? (currentSession.correctCount / (currentSession.correctCount + currentSession.wrongCount)) * 100
        : 0
    };
  });

  // 计算平均用时
  const averageTime = $derived.by(() => {
    if (!currentSession) {
      return 0;
    }

    const answeredQuestions = currentSession.questions.filter((record) => record.submittedAt);
    if (answeredQuestions.length === 0) {
      return 0;
    }

    const totalMs = answeredQuestions.reduce(
      (sum, record) => sum + (record.timeSpent || 0) * 1000,
      0
    );
    return totalMs / answeredQuestions.length;
  });


  /**
   * 组件实例化时同步建/恢复会话（restart / resume + 服务已就绪）：
   * 首屏即可交互，不经过「正在准备测试」门闩。
   */
  function trySyncBootAtInit(): boolean {
    if (!Array.isArray(questions) || questions.length === 0) {
      return false;
    }
    if (!plugin.examSessionStorage) {
      return false;
    }
    try {
      if (resumeBehavior === 'restart') {
        bootFreshSessionSync();
      } else if (resumeBehavior === 'resume' && persistedSession) {
        bootResumeSessionSync(persistedSession);
      } else {
        return false;
      }
      isLoading = false;
      initFailed = false;
      logger.debug('[QuestionBankStudyInterface] 同步开考/恢复完成，首屏可交互');
      return true;
    } catch (error) {
      logger.warn('[QuestionBankStudyInterface] 同步开考/恢复失败，将走异步 init:', error);
      return false;
    }
  }

  const didSyncBoot = trySyncBootAtInit();

  onMount(() => {
    if (!didSyncBoot) {
      void initSession();
    }

    setWeaveStudyActive(true);

    editorPoolManager = (plugin.editorPoolManager as EditorPoolManager | null | undefined) ?? null;
    if (!editorPoolManager) {
      tempFileUnavailable = true;
      logger.warn('[QuestionBankStudyInterface] plugin.editorPoolManager 不可用，回退纯文本编辑');
    } else {
      tempFileUnavailable = false;
    }

    if (viewInstance && typeof viewInstance.setExamTimerControls === 'function') {
      viewInstance.setExamTimerControls({ pause, resume }, mobileHostOwnerToken);
    }

    // 保存回调只登记一次（命令式），不再用 $effect 反复 setSaveCallback
    if (viewInstance && typeof viewInstance.setSaveCallback === 'function') {
      if (cardEditingDisabled) {
        viewInstance.setSaveCallback(async () => {}, mobileHostOwnerToken);
      } else {
        viewInstance.setSaveCallback(async () => {
          await handleToggleEdit();
        }, mobileHostOwnerToken);
      }
    }

    if (isMobile && viewInstance) {
      viewInstance.setPopulatePaneMenuCallback?.(populateQuestionBankPaneMenu, mobileHostOwnerToken);
      viewInstance.setMobilePanelStateGetter?.(
        () => ({
          showStatsBar: showMobileStatsBar,
          showNavigator,
        }),
        mobileHostOwnerToken
      );
      viewInstance.setToggleStatsBarCallback?.(toggleMobileStatsBar, mobileHostOwnerToken);
      viewInstance.setToggleNavigatorCallback?.(toggleNavigatorPanel, mobileHostOwnerToken);
      logger.debug('[QuestionBankStudyInterface] 移动端回调已设置');
    }

    // 首屏挂载后补推一次倒计时（同步开考时 view-actions 可能尚未就绪）
    pushExamCountdownToHost();
  });

  // 清理：一律带 ownerToken，旧实例不得清掉新实例的菜单/计时/倒计时/编辑态
  onDestroy(() => {
    const owner = mobileHostOwnerToken;
    if (viewInstance && typeof viewInstance.setExamTimerControls === 'function') {
      viewInstance.setExamTimerControls(null, owner);
    }
    if (typeof viewInstance?.setExamCountdownState === "function") {
      viewInstance.setExamCountdownState(null, owner);
      examCountdownHosted = false;
    }
    if (viewInstance && typeof viewInstance.setPopulatePaneMenuCallback === 'function') {
      viewInstance.setPopulatePaneMenuCallback(null, owner);
    }
    if (viewInstance && typeof viewInstance.setMobilePanelStateGetter === 'function') {
      viewInstance.setMobilePanelStateGetter(null, owner);
    }
    if (viewInstance && typeof viewInstance.setToggleStatsBarCallback === 'function') {
      viewInstance.setToggleStatsBarCallback(null, owner);
    }
    if (viewInstance && typeof viewInstance.setToggleNavigatorCallback === 'function') {
      viewInstance.setToggleNavigatorCallback(null, owner);
    }
    if (viewInstance && typeof viewInstance.setSaveCallback === 'function') {
      viewInstance.setSaveCallback(null, owner);
    }
    if (viewInstance && typeof viewInstance.updateEditMode === 'function') {
      viewInstance.updateEditMode(false, owner);
    }
    setWeaveStudyActive(false);
    void persistExamTimerState();
    stopTimer();
  });

  // 移动端编辑：与记忆学习共用 weave-edit-active（仅编辑态 acquire，避免 false 时误 release）
  $effect(() => {
    if (!showEditModal) {
      return;
    }
    setWeaveEditActive(true);
    return () => setWeaveEditActive(false);
  });

  // 移动端单行导航：题号变化时保持当前格可见
  $effect(() => {
    if (!isMobile || !showNavigator || navColumnMode !== 1) {
      return;
    }
    void currentQuestionIndex;
    void scrollMobileNavCurrentIntoView();
  });

  function toggleMobileStatsBar() {
    const nextExpanded = !showMobileStatsBar;
    showMobileStatsBar = nextExpanded;

    // 移动端互斥：展开统计栏时，收起题目导航
    if (isMobile && nextExpanded) {
      showNavigator = false;
    }
  }

  function toggleNavigatorPanel() {
    const nextExpanded = !showNavigator;
    showNavigator = nextExpanded;

    // 移动端互斥：展开题目导航时，收起统计栏
    if (isMobile && nextExpanded) {
      showMobileStatsBar = false;
      void scrollMobileNavCurrentIntoView();
    }
  }

  function resolveNavigatorCellStatus(
    index: number,
    record: { isCorrect?: boolean | null; userAnswer?: string | string[] | null }
  ): 'unanswered' | 'answered' | 'correct' | 'wrong' | 'current' {
    if (index === currentQuestionIndex) {
      return 'current';
    }
    const answered =
      (record.isCorrect !== undefined && record.isCorrect !== null) ||
      (Array.isArray(record.userAnswer)
        ? record.userAnswer.length > 0
        : typeof record.userAnswer === 'string'
          ? record.userAnswer.trim().length > 0
          : false);
    if (!answered) {
      return 'unanswered';
    }
    if (isPureExamMode) {
      return 'answered';
    }
    if (record.isCorrect === true) {
      return 'correct';
    }
    if (record.isCorrect === false) {
      return 'wrong';
    }
    return 'answered';
  }

  async function handleStudySessionDisplayModeChange(nextMode: StudySessionDisplayMode) {
    if (!isDesktopStudySessionDisplayModeSwitchEnabled(Platform.isMobile)) {
      return;
    }

    const normalized = normalizeStudySessionDisplayMode(nextMode);
    if (normalized === activeSessionDisplayMode) {
      return;
    }

    const switchParams = {
      displayMode: normalized,
      bankId,
      bankName: displayBankName,
      mode,
      config,
      questions,
    };

    // Obsidian 菜单/下拉回调内不宜同步 detach 当前 leaf，延后到下一轮事件循环（与记忆学习 switch 内 40ms 等待同理）
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 0);
    });

    try {
      await plugin.switchQuestionBankSessionDisplayMode(switchParams);
    } catch (error) {
      logger.error('[QuestionBankStudyInterface] 切换展示方式失败:', error);
      new Notice(t('study.switchDisplayModeFailed'));
    }
  }

  function populateQuestionBankPaneMenu(menu: Menu): void {
    if (!currentQuestion) {
      return;
    }

    const menuCallbacks: QuestionBankMenuCallbacks = {
      onToggleEdit: handleToggleEdit,
      onRemove: handleRemoveCard,
      onDelete: handleDeleteCard,
      onToggleFavorite: handleToggleFavorite,
      onChangePriority: (priority?: number) =>
        handleChangePriority(priority as 1 | 2 | 3 | 4 | undefined),
      onToggleStatsBar: toggleMobileStatsBar,
      onToggleNavigator: toggleNavigatorPanel,
      onQuestionOrderChange: handleQuestionOrderChange,
      onChoiceOptionOrderChange: handleChoiceOptionOrderChange,
      onNavColumnModeChange: handleNavColumnModeChange,
      onDirectDeleteToggle: (enabled) => {
        enableDirectDelete = enabled;
      },
      onStudyTimersToggle: handleStudyTimersToggle,
      onStudySectionLabelsToggle: handleStudySectionLabelsToggle,
      onImportanceIndicatorToggle: handleImportanceIndicatorToggle,
      onStudySessionDisplayModeChange: handleStudySessionDisplayModeChange,
    };

    populateQuestionBankMenuSession(menu, {
      card: currentQuestion.question,
      isEditing: showEditModal,
      disableCardEditing: cardEditingDisabled,
      hasSourceFile: !!currentQuestion.question.sourceFile,
      currentPriority: currentQuestion.question.priority || 1,
      enableDirectDelete,
      showStatsBar: showMobileStatsBar,
      questionOrder,
      choiceOptionOrder,
      navColumnMode,
      showNavigator,
      showStudyTimers,
      showStudySectionLabels,
      showImportanceIndicator,
      studySessionDisplayMode: activeSessionDisplayMode,
      callbacks: menuCallbacks,
    });
  }
</script>

<div
  class="question-bank-study-interface-overlay"
  class:weave-exam-mobile-layout={isMobile}
  bind:this={questionBankOverlayEl}
>
  <div class="question-bank-study-interface-content" bind:this={modalRef}>
    {#if isLoading}
      <!-- 加载状态 -->
      <div class="loading-state">
        <div class="spinner"></div>
        <p>{t('study.questionBankUI.studyInterface.loadingPreparing')}</p>
      </div>
    {:else if initFailed}
      <div class="loading-state">
        <p>{t('study.questionBankUI.studyInterface.startupFailed')}</p>
        <div class="init-failed-actions">
          <button type="button" class="mod-cta" onclick={() => void initSession()}>
            {t('study.questionBankUI.studyInterface.restart')}
          </button>
          {#if onExit}
            <button type="button" onclick={() => onExit?.()}>
              {t('study.questionBankUI.studyInterface.exit')}
            </button>
          {/if}
        </div>
      </div>
    {:else if currentSession && currentQuestion}
      <!-- 头部工具栏：学习/编辑态均保留 -->
      <QuestionBankHeader
        bankName={displayBankName}
        currentIndex={progress.current}
        totalQuestions={progress.total}
        {statsCollapsed}
        showSidebar={showSidebar && !isPureExamMode}
        showSidebarToggle={!isPureExamMode}
        showStatsToggle={!isPureExamMode}
        {showNavigator}
        showNavigatorToggle={false}
        onToggleStats={() => statsCollapsed = !statsCollapsed}
        onToggleSidebar={() => {
          if (!isPureExamMode) {
            showSidebar = !showSidebar;
          }
        }}
        onToggleNavigator={toggleNavigatorPanel}
        mode={currentSession.mode}
        {remainingTime}
        {examDuration}
        {isPaused}
        hideExamCountdown={examCountdownHosted || showEditModal || isCompletingTest}
        onTogglePause={
          examDuration > 0 && !examCountdownHosted && !showEditModal && !isCompletingTest
            ? handleTogglePause
            : undefined
        }
        showPinButton={showHeaderPinButton}
        isPinned={isStudyModalPinned}
        onTogglePin={onToggleStudyModalPin}
        onClose={showHeaderCloseButton ? onExit : undefined}
      />

      <!--  移动端答题情况信息栏 -->
      {#if isMobile && !isPureExamMode && !showEditModal}
        <MobileQuestionStatsBar
          expanded={showMobileStatsBar}
          correctCount={currentSession.correctCount}
          wrongCount={currentSession.wrongCount}
          accuracy={stats.accuracy}
          currentTime={elapsedSeconds}
          totalQuestions={currentSession.totalQuestions}
          completedQuestions={currentSession.completedQuestions}
        />
      {/if}

      <!--  移动端题目导航：单列→单行横滑；三列→三列网格（纯考试也保留跳题） -->
      {#if isMobile && showNavigator && currentSession}
        <div
          class="mobile-navigator-dropdown"
          class:is-row={navColumnMode === 1}
          role="region"
          aria-label={t('study.questionBankUI.studyInterface.navigatorAria')}
        >
          <div class="mobile-nav-dropdown-panel">
            <div
              class="mobile-nav-grid-scroll"
              class:is-row={navColumnMode === 1}
              bind:this={mobileNavScrollEl}
            >
              <div
                class="mobile-nav-grid"
                class:is-row={navColumnMode === 1}
                class:is-columns={navColumnMode === 3}
              >
                {#each currentSession.questions as record, index}
                  {@const status = resolveNavigatorCellStatus(index, record)}
                  <button
                    type="button"
                    class="mobile-nav-cell {status}"
                    aria-current={status === 'current' ? 'true' : undefined}
                    aria-label={t('study.questionBankUI.navigator.questionTitle', { index: index + 1 })}
                    onclick={() => { void handleJumpToQuestion(index); }}
                  >
                    {index + 1}
                  </button>
                {/each}
              </div>
            </div>
          </div>
        </div>
      {/if}

      <!-- 主要内容区域 -->
      <div class="study-content" class:with-navigator={!isMobile && showNavigator} class:with-sidebar={!isMobile && showSidebar && !isPureExamMode}>
      
      <!-- 左侧题目导航栏（桌面；移动端用上方下拉网格，避免双挂载） -->
      {#if !isMobile && showNavigator && currentSession}
        <div class="navigator-sidebar">
          <QuestionNavigator
            questions={currentSession.questions}
            currentIndex={currentQuestionIndex}
            onJumpToQuestion={handleJumpToQuestion}
            columnMode={navColumnMode}
            hideAnswerResult={isPureExamMode}
          />
        </div>
      {/if}
      
      <!-- 主学习区域 -->
      <div class="main-study-area">
        <!-- 统计卡片（可折叠）-  移动端隐藏，使用MobileQuestionStatsBar代替 -->
        {#if !statsCollapsed && !isMobile && !isPureExamMode}
          <QuestionBankStatsCards 
            session={currentSession} 
            currentQuestion={currentQuestion} 
          />
        {/if}

        <!-- 题目学习区域 -->
        <div class="card-study-container">
          <div class="card-container" class:editing={showEditModal}>
            <!-- 重要程度贴纸：偏好开启且优先级≥2 时显示（1 为默认态，不贴） -->
            {#if showImportanceIndicator && (currentQuestion?.question?.priority ?? 1) >= 2 && !showEditModal}
              <ImportanceIndicator 
                importance={currentQuestion.question.priority ?? 1}
                sticky={true}
              />
            {/if}
            
            <QuestionBankQuestionPane
              {plugin}
              questionRecord={currentQuestion}
              choiceQuestion={choiceQuestionDerived}
              questionTypeLabel={currentQuestionTypeLabel}
              {isInputClozeQuestion}
              {isFreeTextQuestion}
              freeTextStem={shortAnswerParts.stem}
              {shortAnswerReference}
              {choiceOptionOrder}
              {userAnswer}
              {hasSubmitted}
              {showAnswerFeedback}
              {isPureExamMode}
              clozeMode={currentQuestionClozeMode}
              {clozeUserAnswers}
              showSectionLabels={showStudySectionLabels}
              onQuestionContentElChange={(el) => { questionContentEl = el; }}
              onQuestionContentInput={handleQuestionContentInput}
              onRenderComplete={handleQuestionRenderComplete}
              onSingleSelect={handleSingleChoiceSelect}
              onMultipleToggle={handleMultipleChoiceToggle}
              onFreeTextInput={(value) => { userAnswer = value; }}
            />
          </div>

          {#if !isMobile}
            <div class="content-bottom-controls">
              <button
                type="button"
                class="content-nav-btn clickable-icon"
                class:active={showNavigator}
                onclick={toggleNavigatorPanel}
                aria-label={showNavigator ? t('study.questionBankUI.header.hideNavigator') : t('study.questionBankUI.header.showNavigator')}
                title={showNavigator ? t('study.questionBankUI.header.hideNavigator') : t('study.questionBankUI.header.showNavigator')}
              >
                <ObsidianIcon name="panel-left" size={16} />
              </button>

            {#if !isPureExamMode}
              <button
                type="button"
                class="content-undo-btn clickable-icon"
                onclick={canUndo ? handleUndoAnswer : undefined}
                disabled={!canUndo}
                aria-label={canUndo ? t('study.questionBankUI.studyInterface.undoRemainingAria', { count: maxUndoCount - undoCount }) : t('study.questionBankUI.studyInterface.cannotUndo')}
                title={canUndo ? t('study.questionBankUI.studyInterface.undoRemainingTitle', { count: maxUndoCount - undoCount }) : t('study.questionBankUI.studyInterface.cannotUndoPlain')}
              >
                <ObsidianIcon name="rotate-ccw" size={16} />
                {#if maxUndoCount > 0 && (maxUndoCount - undoCount) > 0}
                  <span class="content-undo-badge">{maxUndoCount - undoCount}</span>
                {/if}
              </button>
            {/if}
            </div>
          {/if}
        </div>
      </div>

      <!-- 右侧垂直工具栏 -->
      {#if showSidebar && !isPureExamMode && !isMobile}
        <div class="sidebar-content" bind:this={sidebarContentEl}>
          <QuestionBankVerticalToolbar
            card={currentQuestion.question}
            currentCardTime={elapsedSeconds * 1000}
            averageTime={averageTime}
            {navColumnMode}
            onNavColumnModeChange={handleNavColumnModeChange}
            {questionOrder}
            onQuestionOrderChange={handleQuestionOrderChange}
            {choiceOptionOrder}
            onChoiceOptionOrderChange={handleChoiceOptionOrderChange}
            {compactMode}
            {compactModeSetting}
            onCompactModeSettingChange={handleCompactModeSettingChange}
            {plugin}
            disableCardEditing={cardEditingDisabled}
            onToggleEdit={cardEditingDisabled ? undefined : handleToggleEdit}
            isEditing={showEditModal}
            onRemove={handleRemoveCard}
            onDelete={handleDeleteCard}
            onToggleFavorite={handleToggleFavorite}
            onChangePriority={handleChangePriority}
            onPriorityAnchorChange={(element) => priorityAnchorElement = element}
            {enableDirectDelete}
            onDirectDeleteToggle={(enabled) => enableDirectDelete = enabled}
            {showStudyTimers}
            onStudyTimersToggle={handleStudyTimersToggle}
            {showStudySectionLabels}
            onStudySectionLabelsToggle={handleStudySectionLabelsToggle}
            {showImportanceIndicator}
            onImportanceIndicatorToggle={handleImportanceIndicatorToggle}
            studySessionDisplayMode={activeSessionDisplayMode}
            onStudySessionDisplayModeChange={handleStudySessionDisplayModeChange}
          />
        </div>
      {/if}

      <!-- 底部功能栏（编辑模式隐藏；纯考试模式仅保留提交；移动端左侧导航/撤销改由菜单与 ActionSection） -->
      {#if !showEditModal}
        <div class="study-footer" class:is-pure-exam={isPureExamMode}>
          <div class="footer-actions">
            {#if !isMobile}
              <div class="footer-left-actions">
                <!-- 题目导航折叠按钮（纯考试也保留，便于跳题） -->
                <button
                  class="nav-toggle-btn"
                  onclick={toggleNavigatorPanel}
                  title={showNavigator ? t('study.questionBankUI.header.hideNavigator') : t('study.questionBankUI.header.showNavigator')}
                >
                  <EnhancedIcon name={showNavigator ? 'panel-left-close' : 'panel-left-open'} size={20} />
                </button>

                {#if !isPureExamMode}
                  <!-- 撤销按钮 -->
                  <button
                    class="undo-btn"
                    onclick={handleUndoAnswer}
                    disabled={!canUndo}
                    title={canUndo ? t('study.questionBankUI.studyInterface.undoRemainingTitle', { count: maxUndoCount - undoCount }) : t('study.questionBankUI.studyInterface.cannotUndoPlain')}
                  >
                    <EnhancedIcon name="undo" size={20} />
                    {#if maxUndoCount > 0 && (maxUndoCount - undoCount) > 0}
                      <span class="undo-badge">{maxUndoCount - undoCount}</span>
                    {/if}
                  </button>
                {/if}
              </div>
            {/if}

            <div class="footer-center-actions">
              <QuestionBankActionSection
                hasSubmitted={hasSubmitted}
                hasAnswer={hasAnswerForSubmit}
                isLastQuestion={progress.current === progress.total}
                onSubmit={handleSubmitAnswer}
                onNext={handleNextQuestion}
                canUndo={isPureExamMode ? false : canUndo}
                undoRemaining={maxUndoCount - undoCount}
                onUndo={isPureExamMode ? undefined : handleUndoAnswer}
                suppressPostSubmitActions={isPureExamMode && progress.current !== progress.total}
              />
            </div>
          </div>
        </div>
      {/if}
      </div>
    {/if}
    </div>
  </div>

<PriorityPickerPopover
  bind:show={showPriorityModal}
  anchor={priorityAnchorElement}
  currentPriority={selectedPriority}
  variant="importance"
  onSelect={(priority) => void confirmChangePriority(priority)}
  onClose={() => showPriorityModal = false}
/>

<style>
  .question-bank-study-interface-overlay {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(17, 17, 17, 0.88);
    backdrop-filter: blur(8px);
    z-index: var(--weave-z-float);
    pointer-events: auto;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: var(--weave-study-view-spacing, 12px);
  }

  .question-bank-study-interface-content {
    --weave-question-bank-page-bg: var(--weave-surface-background, var(--background-primary));
    --weave-question-bank-panel-bg: var(--weave-elevated-background, var(--background-secondary));
    --weave-question-bank-panel-alt-bg: color-mix(
      in srgb,
      var(--weave-question-bank-panel-bg) 88%,
      var(--weave-question-bank-page-bg)
    );
    background: var(--weave-question-bank-page-bg);
    border-radius: var(--radius-l, 12px);
    width: 100%;
    max-width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    box-shadow: var(--weave-shadow-xl);
    border: 1px solid var(--background-modifier-border);
    overflow: hidden;
    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
    position: relative;
  }

  /* 加载状态 */
  .loading-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 100%;
    gap: 1rem;
    padding: 1.5rem;
    text-align: center;
    color: var(--text-muted);
  }

  .init-failed-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    justify-content: center;
  }

  .spinner {
    width: 40px;
    height: 40px;
    border: 3px solid var(--background-modifier-border);
    border-top-color: var(--interactive-accent);
    border-radius: 50%;
    animation: spin 1s linear infinite;
  }

  @keyframes spin {
    to { transform: rotate(360deg); }
  }

  /* 主要内容区域 - Grid布局 */
  .study-content {
    flex: 1;
    display: grid;
    grid-template-columns: 1fr; /* 默认单列布局 */
    grid-template-rows: 1fr auto; /* 内容区自适应 + 底部栏 */
    overflow: hidden;
    transition: all 0.3s ease;
    min-height: 0;
  }

  /* 左侧导航栏显示 */
  .study-content.with-navigator {
    grid-template-columns: auto 1fr; /* 导航栏自适应 + 主内容 */
  }

  /* 右侧工具栏显示 */
  .study-content.with-sidebar {
    grid-template-columns: 1fr auto; /* 主内容 + 工具栏 */
  }

  /* 三列布局：导航栏 + 主内容 + 工具栏 */
  .study-content.with-navigator.with-sidebar {
    grid-template-columns: auto 1fr auto;
  }

  /* 左侧导航栏容器 */
  .navigator-sidebar {
    grid-column: 1;
    grid-row: 1;
    border-right: 1px solid var(--background-modifier-border);
    background: var(--weave-question-bank-panel-bg);
    height: 100%;
    overflow: hidden;
  }

  /* 主学习区域 */
  .main-study-area {
    grid-column: 1;
    grid-row: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
  }

  /* 有导航栏时，主区域在第二列 */
  .study-content.with-navigator .main-study-area {
    grid-column: 2;
  }

  /* 有导航栏+工具栏时，主区域还是第二列 */
  .study-content.with-navigator.with-sidebar .main-study-area {
    grid-column: 2;
  }

  /* 侧边栏内容容器 */
  .sidebar-content {
    grid-column: 2;
    grid-row: 1;
    display: flex;
    flex-direction: column;
    width: 70px;
    flex-shrink: 0;
    height: 100%;
    overflow: hidden;
  }

  /* 有导航栏时，工具栏在第三列 */
  .study-content.with-navigator .sidebar-content {
    grid-column: 3;
  }

  /* 卡片学习容器 */
  .card-study-container {
    flex: 1;
    padding: 0 var(--weave-space-md, 1rem) var(--weave-space-md, 1rem);
    overflow: visible;
    display: flex;
    align-items: stretch;
    justify-content: center;
    min-height: 0;
    position: relative;
  }

  .card-container {
    position: relative;
    width: min(100%, 1300px);
    max-width: 100%;
    height: 100%;
    border: none;
    border-radius: 0;
    padding: 0 var(--weave-space-md) var(--weave-space-md);
    background: transparent;
    box-shadow: none;
    display: flex;
    flex-direction: column;
    gap: 0;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
  }

  .card-container.editing {
    padding: 0;
    overflow: hidden;
  }

  .content-bottom-controls {
    position: absolute;
    left: clamp(10px, 1vw + 6px, 18px);
    bottom: clamp(10px, 1vw + 6px, 18px);
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    z-index: 3;
  }

  .content-nav-btn,
  .content-undo-btn {
    width: 34px;
    height: 34px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid color-mix(in srgb, var(--background-modifier-border) 78%, transparent);
    border-radius: 8px;
    background: color-mix(in srgb, var(--weave-question-bank-page-bg) 84%, var(--weave-question-bank-panel-bg) 16%);
    color: var(--icon-color);
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
  }

  .content-nav-btn:hover:not(:disabled),
  .content-undo-btn:hover:not(:disabled) {
    background: var(--background-modifier-hover);
    color: var(--icon-color-hover, var(--text-normal));
    border-color: color-mix(in srgb, var(--interactive-accent) 28%, var(--background-modifier-border));
  }

  .content-nav-btn:focus-visible,
  .content-undo-btn:focus-visible {
    outline: 2px solid var(--interactive-accent);
    outline-offset: 2px;
  }

  .content-nav-btn.active {
    background: color-mix(in srgb, var(--interactive-accent) 14%, transparent);
    color: var(--interactive-accent);
    border-color: color-mix(in srgb, var(--interactive-accent) 40%, var(--background-modifier-border));
  }

  .content-nav-btn:disabled,
  .content-undo-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .content-undo-badge {
    position: absolute;
    top: -5px;
    right: -5px;
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--interactive-accent) 88%, #ffffff 12%);
    color: var(--text-on-accent, #fff);
    font-size: 10px;
    font-weight: 700;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--background-primary);
    pointer-events: none;
  }

  /* 底部功能栏 - 桌面端样式 */
  .study-footer {
    grid-column: 1 / -1; /* 跨越所有列 */
    grid-row: 2;
    padding: 1rem 1.5rem 1.25rem;
  }

  /* 桌面端：有背景和边框（与 isWeaveMobileLayout / weave-exam-mobile-layout 对齐） */
  .question-bank-study-interface-overlay:not(.weave-exam-mobile-layout) .study-footer {
    background: var(--weave-question-bank-page-bg);
    border-top: 1px solid var(--background-modifier-border);
  }

  /* 移动端：透明无边框 */
  .weave-exam-mobile-layout .study-footer {
    background: var(--weave-question-bank-page-bg);
    border: none;
  }

  /* 有导航栏时，底部栏依然横跨所有列，保持左侧零边距 */
  .study-content.with-navigator .study-footer {
    grid-column: 1 / -1;
  }

  .footer-actions {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 1rem;
    width: 100%;
    max-width: none;
    margin: 0;
    position: static;
  }

  .footer-left-actions {
    display: none;
  }

  .footer-center-actions {
    flex: 1;
    display: flex;
    justify-content: center;
  }

  /* 导航切换按钮 */
  .nav-toggle-btn {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 2.5rem;
    height: 2.5rem;
    padding: 0.5rem;
    background: transparent;
    border: none;
    outline: none;
    border-radius: 8px;
    color: var(--text-normal);
    cursor: pointer;
    transition: all 0.3s ease;
  }

  .nav-toggle-btn:hover {
    background: var(--background-modifier-hover);
    color: var(--interactive-accent);
    transform: translateY(-2px);
  }
  
  .nav-toggle-btn:focus {
    outline: none;
    border: none;
  }
  
  .nav-toggle-btn:active {
    border: none;
  }

  /* 撤销按钮 - 渐变紫色角标 */
  .undo-btn {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    width: 2.5rem;
    height: 2.5rem;
    padding: 0.5rem;
    background: transparent;
    border: none;
    outline: none;
    border-radius: 8px;
    color: var(--text-normal);
    cursor: pointer;
    transition: all 0.3s ease;
  }

  .undo-btn:hover:not(:disabled) {
    background: var(--background-modifier-hover);
    color: var(--interactive-accent);
    transform: translateY(-2px);
  }
  
  .undo-btn:focus {
    outline: none;
    border: none;
  }
  
  .undo-btn:active {
    border: none;
  }

  .undo-btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  /* 渐变紫色角标 */
  .undo-badge {
    position: absolute;
    top: -6px;
    right: -6px;
    min-width: 22px;
    height: 22px;
    padding: 0 6px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
    color: white;
    border-radius: 11px;
    font-size: 12px;
    font-weight: 700;
    box-shadow: 0 2px 12px rgba(102, 126, 234, 0.5);
    border: 2px solid var(--background-primary);
    pointer-events: none;
  }

  .undo-btn:disabled .undo-badge {
    opacity: 0.5;
    background: linear-gradient(135deg, #888 0%, #666 100%);
    box-shadow: none;
  }

  /* ==================== 移动端适配：以 JS isWeaveMobileLayout → weave-exam-mobile-layout 为准 ==================== */

  .question-bank-study-interface-overlay.weave-exam-mobile-layout {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: var(
      --weave-workspace-bottom-offset,
      var(--weave-modal-bottom, env(safe-area-inset-bottom, 0px))
    );
    width: 100%;
    height: auto;
    padding: 0;
    background: transparent;
    backdrop-filter: none;
    z-index: 1;
    /* clip：勿用 hidden，避免 Android 键盘弹出时祖先被 scrollIntoView 二次顶走 */
    overflow: clip;
    display: flex;
    flex-direction: column;
  }

  /* 移动端编辑布局：见 study-view-layout.css（body.weave-edit-active） */

  .weave-exam-mobile-layout .question-bank-study-interface-content {
    height: 100%;
    max-width: 100%;
    width: 100%;
    border-radius: 0;
    margin: 0;
    border: none;
    box-shadow: none;
    display: flex;
    flex-direction: column;
  }

  .weave-exam-mobile-layout .study-content {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    grid-template-columns: 1fr;
  }

  .weave-exam-mobile-layout .card-study-container {
    padding: 0;
    flex: 1;
    min-height: 0;
  }

  .weave-exam-mobile-layout .card-container {
    width: 100%;
    max-width: 100%;
    border-radius: 0;
    padding: 0.25rem 0;
    margin: 0;
    border: none;
    box-shadow: none;
    /* 移动端唯一滚动层（题区内层已改为 overflow:visible） */
    overflow-y: auto;
    overflow-x: hidden;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior: contain;
  }

  .weave-exam-mobile-layout .study-footer {
    background: var(--weave-question-bank-page-bg) !important;
    padding: 0.5rem 0;
    margin: 0;
    border: none !important;
  }

  .weave-exam-mobile-layout .footer-actions {
    background: transparent;
  }

  .weave-exam-mobile-layout .footer-center-actions {
    width: 100%;
  }

  .weave-exam-mobile-layout .main-study-area {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
  }

  /* 移动端题目导航：顶部条（侧栏下沉后的适配） */
  .mobile-navigator-dropdown {
    margin: 8px 12px;
    animation: mobileNavigatorDropdownIn 0.2s ease-out;
    flex-shrink: 0;
  }

  .mobile-navigator-dropdown.is-row {
    margin-top: 4px;
    margin-bottom: 4px;
  }

  .mobile-nav-dropdown-panel {
    background: var(--background-primary);
    border: 1px solid var(--background-modifier-border);
    border-radius: var(--radius-m, 12px);
    overflow: hidden;
  }

  @keyframes mobileNavigatorDropdownIn {
    from {
      opacity: 0;
      transform: translateY(-8px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  .mobile-nav-grid-scroll {
    overflow-y: auto;
    padding: 0.75rem;
    max-height: 220px;
  }

  /* 单列 → 单行横滑，尽量少占纵向空间 */
  .mobile-nav-grid-scroll.is-row {
    overflow-x: auto;
    overflow-y: hidden;
    max-height: none;
    padding: 0.5rem 0.75rem;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior-x: contain;
    scrollbar-width: thin;
  }

  .mobile-nav-grid {
    display: grid;
    gap: 6px;
  }

  .mobile-nav-grid.is-columns {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .mobile-nav-grid.is-row {
    display: flex;
    flex-wrap: nowrap;
    width: max-content;
    min-width: 100%;
  }

  .mobile-nav-cell {
    aspect-ratio: 1 / 1;
    min-width: var(--weave-mobile-touch-min, 44px);
    min-height: var(--weave-mobile-touch-min, 44px);
    border-radius: var(--radius-s, 6px);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    transition: transform var(--anim-duration-fast, 0.15s) ease;
    border: none;
    padding: 0;
  }

  .mobile-nav-grid.is-row .mobile-nav-cell {
    flex: 0 0 var(--weave-mobile-touch-min, 44px);
    width: var(--weave-mobile-touch-min, 44px);
    height: var(--weave-mobile-touch-min, 44px);
    aspect-ratio: auto;
  }

  .mobile-nav-cell.unanswered {
    background: var(--background-modifier-border);
    color: var(--text-muted);
  }

  .mobile-nav-cell.unanswered:active {
    transform: scale(0.95);
  }

  .mobile-nav-cell.answered {
    background: var(--interactive-normal, var(--background-modifier-hover));
    color: var(--text-normal);
    box-shadow: inset 0 0 0 1px var(--background-modifier-border);
  }

  .mobile-nav-cell.correct {
    background: var(--color-green, var(--interactive-success, #22c55e));
    color: var(--text-on-accent, var(--text-on-accent-inverted, #fff));
  }

  .mobile-nav-cell.wrong {
    background: var(--text-error, #ef4444);
    color: var(--text-on-accent, var(--text-on-accent-inverted, #fff));
  }

  .mobile-nav-cell.current {
    background: var(--interactive-accent);
    color: var(--text-on-accent);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--interactive-accent) 40%, transparent);
  }
</style>
