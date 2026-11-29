<script lang="ts">
/**
 * 考试模式配置内容（仅嵌入 Obsidian Modal）。
 * 步骤：1 核心配置 → 2 高级选项。禁止再以自绘遮罩独立挂载。
 */

import type { Card } from "../../data/types";
import type { QuestionBankModeConfig } from "../../types/question-bank-types";
import { Notice } from "obsidian";
import { tr } from "../../utils/i18n";
import {
  countQuestionsForQuestionSource,
} from "../../utils/question-bank/apply-question-bank-session-filters";
import {
  createDefaultQuestionBankModeConfig,
  normalizeQuestionBankModeConfig,
} from "../../utils/question-bank/normalize-question-bank-mode-config";

interface Props {
  open: boolean;
  bankName: string;
  totalQuestions: number;
  /** 带考试统计的题目列表；用于按「题目来源」实时预估题数 */
  questions?: Card[];
  /** 题组上次保存的考试配置；打开时回填 */
  initialConfig?: QuestionBankModeConfig | null;
  onSelect: (mode: 'exam', config?: QuestionBankModeConfig) => void;
  onCancel: () => void;
  /** @deprecated 始终按嵌入 Obsidian Modal 渲染；保留参数以免旧调用方报错 */
  embedded?: boolean;
}

const COUNT_PRESETS = [20, 30, 50] as const;

// bankName 保留给调用方兼容；标题已由 Obsidian Modal 提供，界面内不再重复展示
let {
  open,
  bankName: _bankName,
  totalQuestions,
  questions = [],
  initialConfig = null,
  onSelect,
  onCancel,
}: Props = $props();
let t = $derived($tr);

let currentStep = $state(1);
const maxStep = 2;
let config = $state<QuestionBankModeConfig>(createDefaultQuestionBankModeConfig());
let hydratedOpen = $state(false);

function cloneConfig(source: QuestionBankModeConfig): QuestionBankModeConfig {
  const normalized = normalizeQuestionBankModeConfig(source);
  return {
    ...normalized,
    questionTypeRatio: { ...(normalized.questionTypeRatio ?? {}) },
    difficultyDistribution: { ...(normalized.difficultyDistribution ?? {}) },
    customQuestionCount: { ...(normalized.customQuestionCount ?? {}) },
    examTimeLimit: { ...(normalized.examTimeLimit ?? {}) },
    options: {
      shuffleQuestions: normalized.options?.shuffleQuestions ?? true,
      shuffleOptions: normalized.options?.shuffleOptions ?? true,
      pureExamMode: normalized.options?.pureExamMode ?? false,
    },
  };
}

function hydrateConfigFromProps(): void {
  currentStep = 1;
  config = cloneConfig(initialConfig ?? createDefaultQuestionBankModeConfig());
  clampQuestionCountToSource();
}

$effect(() => {
  if (open && !hydratedOpen) {
    hydrateConfigFromProps();
    hydratedOpen = true;
  } else if (!open && hydratedOpen) {
    hydratedOpen = false;
  }
});

function getSourceAvailableCount(
  source: QuestionBankModeConfig["questionSource"] = config.questionSource
): number {
  if (questions.length > 0) {
    return countQuestionsForQuestionSource(questions, source);
  }
  return source && source !== "all" ? 0 : totalQuestions;
}

function clampQuestionCountToSource(): void {
  const available = getSourceAvailableCount();
  const currentCount = config.customQuestionCount?.exam;
  if (typeof currentCount === "number" && currentCount > available) {
    config.customQuestionCount = {
      ...config.customQuestionCount,
      exam: available > 0 ? available : null,
    };
  }
}

function setQuestionSource(source: NonNullable<QuestionBankModeConfig["questionSource"]>): void {
  config.questionSource = source;
  clampQuestionCountToSource();
}

function setQuestionCount(count: number | null): void {
  if (count === null) {
    config.customQuestionCount = { ...config.customQuestionCount, exam: null };
    return;
  }
  const available = getSourceAvailableCount();
  if (available <= 0) {
    config.customQuestionCount = { ...config.customQuestionCount, exam: null };
    return;
  }
  config.customQuestionCount = {
    ...config.customQuestionCount,
    exam: Math.min(count, available),
  };
}

function isCountPresetActive(preset: number): boolean {
  const available = getSourceAvailableCount();
  if (available < preset) {
    return false;
  }
  return config.customQuestionCount?.exam === preset;
}

function formatSourceLabel(
  source: NonNullable<QuestionBankModeConfig["questionSource"]>,
  labelKey: string
): string {
  const label = t(labelKey);
  if (questions.length === 0) {
    return label;
  }
  return `${label} (${getSourceAvailableCount(source)})`;
}

function getTypeRatioTotal(): number {
  const ratio = config.questionTypeRatio;
  return (
    (ratio?.single_choice || 0) +
    (ratio?.multiple_choice || 0) +
    (ratio?.cloze || 0) +
    (ratio?.short_answer || 0)
  );
}

function getDifficultyRatioTotal(): number {
  const ratio = config.difficultyDistribution;
  return (ratio?.easy || 0) + (ratio?.medium || 0) + (ratio?.hard || 0);
}

function nextStep() {
  if (currentStep === 1 && getSourceAvailableCount() <= 0) {
    new Notice(t('study.questionBankUI.bankCollection.noFilteredQuestions'));
    return;
  }
  if (currentStep < maxStep) {
    currentStep++;
    return;
  }
  handleComplete();
}

function prevStep() {
  if (currentStep > 1) {
    currentStep--;
  }
}

function handleComplete() {
  const available = getSourceAvailableCount();
  if (available <= 0) {
    new Notice(t('study.questionBankUI.bankCollection.noFilteredQuestions'));
    return;
  }

  clampQuestionCountToSource();
  const normalizedConfig = normalizeQuestionBankModeConfig({
    ...config,
    shuffleQuestions: config.options?.shuffleQuestions ?? config.shuffleQuestions,
    shuffleOptions: config.options?.shuffleOptions ?? config.shuffleOptions,
    options: {
      shuffleQuestions: config.options?.shuffleQuestions ?? true,
      shuffleOptions: config.options?.shuffleOptions ?? true,
      pureExamMode: config.options?.pureExamMode ?? false,
    },
  });

  onSelect('exam', normalizedConfig);
  new Notice(t('study.questionBankUI.configModal.applied'));
}

function handleCancel() {
  if (typeof onCancel === 'function') {
    onCancel();
  }
}

function getEstimatedCount(): number {
  const available = getSourceAvailableCount();
  const modeCount = config.customQuestionCount?.exam;
  if (modeCount === null || modeCount === undefined) {
    return available;
  }
  return Math.min(modeCount, available);
}

/** 预览展示「考试限时」，与倒计时配置一致，不再用每题 1.5 分钟粗估。 */
function getExamTimeLimitLabel(): string {
  const minutes = config.examTimeLimit?.exam;
  if (typeof minutes !== "number" || minutes <= 0) {
    return t('study.questionBankUI.configModal.unlimited');
  }
  return t('study.questionBankUI.configModal.minutesUnit', { count: minutes });
}
</script>

{#if open}
<div class="weave-exam-config-root is-embedded" role="presentation" tabindex="-1">
  <div class="weave-exam-config-panel is-embedded" role="presentation">
    <!-- 主内容区域：避免使用 modal-content，防止与 Obsidian 官方类冲突 -->
    <main class="weave-exam-config-body">

      <!-- 第一步：核心配置 -->
      {#if currentStep === 1}
      <section class="config-step active">
        <div class="config-grid">
          <div class="config-group config-section question-count">
            <div class="section-header">
              <h3 class="section-title weave-with-accent-bar weave-accent-purple">{t('study.questionBankUI.configModal.questionCount')}</h3>
            </div>
            <div class="option-buttons">
              <button type="button" class="option-btn" class:active={config.customQuestionCount?.exam === null} onclick={() => setQuestionCount(null)}>{t('study.questionBankUI.configModal.smartRecommended')}</button>
              {#each COUNT_PRESETS as preset (preset)}
                <button
                  type="button"
                  class="option-btn"
                  class:active={isCountPresetActive(preset)}
                  disabled={getSourceAvailableCount() < preset}
                  onclick={() => setQuestionCount(preset)}
                >
                  {preset}{t('study.questionBankUI.configModal.questionsUnit')}
                </button>
              {/each}
            </div>
          </div>

          <div class="config-group config-section question-source">
            <div class="section-header">
              <h3 class="section-title weave-with-accent-bar weave-accent-pink">{t('study.questionBankUI.configModal.questionSource')}</h3>
            </div>
            <div class="option-buttons">
              <button type="button" class="option-btn" class:active={config.questionSource === 'all'} onclick={() => setQuestionSource('all')}>{formatSourceLabel('all', 'study.questionBankUI.configModal.allQuestions')}</button>
              <button type="button" class="option-btn" class:active={config.questionSource === 'untested'} onclick={() => setQuestionSource('untested')}>{formatSourceLabel('untested', 'study.questionBankUI.configModal.untested')}</button>
              <button type="button" class="option-btn" class:active={config.questionSource === 'incorrect'} onclick={() => setQuestionSource('incorrect')}>{formatSourceLabel('incorrect', 'study.questionBankUI.configModal.incorrect')}</button>
              <button type="button" class="option-btn" class:active={config.questionSource === 'marked'} onclick={() => setQuestionSource('marked')}>{formatSourceLabel('marked', 'study.questionBankUI.configModal.marked')}</button>
            </div>
          </div>

          <div class="config-group config-section time-limit">
            <div class="section-header">
              <h3 class="section-title weave-with-accent-bar weave-accent-green">{t('study.questionBankUI.configModal.timeLimit')}</h3>
            </div>
            <div class="option-buttons">
              <button type="button" class="option-btn" class:active={!config.examTimeLimit?.exam} onclick={() => config.examTimeLimit = {...config.examTimeLimit, exam: undefined}}>{t('study.questionBankUI.configModal.unlimited')}</button>
              <button type="button" class="option-btn" class:active={config.examTimeLimit?.exam === 15} onclick={() => config.examTimeLimit = {...config.examTimeLimit, exam: 15}}>{t('study.questionBankUI.configModal.minutesUnit', { count: 15 })}</button>
              <button type="button" class="option-btn" class:active={config.examTimeLimit?.exam === 30} onclick={() => config.examTimeLimit = {...config.examTimeLimit, exam: 30}}>{t('study.questionBankUI.configModal.minutesUnit', { count: 30 })}</button>
              <button type="button" class="option-btn" class:active={config.examTimeLimit?.exam === 60} onclick={() => config.examTimeLimit = {...config.examTimeLimit, exam: 60}}>{t('study.questionBankUI.configModal.minutesUnit', { count: 60 })}</button>
            </div>
          </div>
        </div>

        <div class="config-preview">
          <div class="preview-stats">
            <div class="stat-item">
              <span class="stat-label">{t('study.questionBankUI.configModal.estimatedCount')}</span>
              <span class="stat-value">{getEstimatedCount()}{t('study.questionBankUI.configModal.questionsUnit')}</span>
            </div>
            <div class="stat-item">
              <span class="stat-label">{t('study.questionBankUI.configModal.estimatedTime')}</span>
              <span class="stat-value">{getExamTimeLimitLabel()}</span>
            </div>
          </div>
        </div>
      </section>
      {/if}

      <!-- 第二步：高级选项 -->
      {#if currentStep === 2}
      <section class="config-step active">
        <div class="advanced-config">
          <div class="config-section question-type">
            <div class="section-header">
              <h3 class="section-title weave-with-accent-bar weave-accent-blue">{t('study.questionBankUI.configModal.questionTypeDistribution')}</h3>
              <span class="ratio-total" class:is-over={getTypeRatioTotal() !== 100}>
                {t('study.questionBankUI.configModal.typeRatioTotal', { total: getTypeRatioTotal() })}
              </span>
            </div>
            <div class="slider-group">
              <div class="slider-item">
                <div class="slider-header">
                  <span class="slider-label">{t('study.questionBankUI.configModal.singleChoice')}</span>
                  <span class="slider-value">{config.questionTypeRatio?.single_choice || 40}%</span>
                </div>
                <input type="range" class="config-slider" min="0" max="100" value={config.questionTypeRatio?.single_choice || 40} step="5" oninput={(e) => config.questionTypeRatio = {...config.questionTypeRatio, single_choice: parseInt(e.currentTarget.value)}}>
              </div>
              <div class="slider-item">
                <div class="slider-header">
                  <span class="slider-label">{t('study.questionBankUI.configModal.multipleChoice')}</span>
                  <span class="slider-value">{config.questionTypeRatio?.multiple_choice || 30}%</span>
                </div>
                <input type="range" class="config-slider" min="0" max="100" value={config.questionTypeRatio?.multiple_choice || 30} step="5" oninput={(e) => config.questionTypeRatio = {...config.questionTypeRatio, multiple_choice: parseInt(e.currentTarget.value)}}>
              </div>
              <div class="slider-item">
                <div class="slider-header">
                  <span class="slider-label">{t('study.questionBankUI.configModal.cloze')}</span>
                  <span class="slider-value">{config.questionTypeRatio?.cloze || 20}%</span>
                </div>
                <input type="range" class="config-slider" min="0" max="100" value={config.questionTypeRatio?.cloze || 20} step="5" oninput={(e) => config.questionTypeRatio = {...config.questionTypeRatio, cloze: parseInt(e.currentTarget.value)}}>
              </div>
              <div class="slider-item">
                <div class="slider-header">
                  <span class="slider-label">{t('study.questionBankUI.configModal.shortAnswer')}</span>
                  <span class="slider-value">{config.questionTypeRatio?.short_answer || 10}%</span>
                </div>
                <input type="range" class="config-slider" min="0" max="100" value={config.questionTypeRatio?.short_answer || 10} step="5" oninput={(e) => config.questionTypeRatio = {...config.questionTypeRatio, short_answer: parseInt(e.currentTarget.value)}}>
              </div>
            </div>
          </div>

          <div class="config-section difficulty">
            <div class="section-header">
              <h3 class="section-title weave-with-accent-bar weave-accent-orange">{t('study.questionBankUI.configModal.difficultyDistribution')}</h3>
              <span class="ratio-total" class:is-over={getDifficultyRatioTotal() !== 100}>
                {t('study.questionBankUI.configModal.difficultyRatioTotal', { total: getDifficultyRatioTotal() })}
              </span>
            </div>
            <div class="slider-group">
              <div class="slider-item">
                <div class="slider-header">
                  <span class="slider-label">{t('study.questionBankUI.configModal.easy')}</span>
                  <span class="slider-value">{config.difficultyDistribution?.easy || 20}%</span>
                </div>
                <input type="range" class="config-slider" min="0" max="100" value={config.difficultyDistribution?.easy || 20} step="5" oninput={(e) => config.difficultyDistribution = {...config.difficultyDistribution, easy: parseInt(e.currentTarget.value)}}>
              </div>
              <div class="slider-item">
                <div class="slider-header">
                  <span class="slider-label">{t('study.questionBankUI.configModal.medium')}</span>
                  <span class="slider-value">{config.difficultyDistribution?.medium || 50}%</span>
                </div>
                <input type="range" class="config-slider" min="0" max="100" value={config.difficultyDistribution?.medium || 50} step="5" oninput={(e) => config.difficultyDistribution = {...config.difficultyDistribution, medium: parseInt(e.currentTarget.value)}}>
              </div>
              <div class="slider-item">
                <div class="slider-header">
                  <span class="slider-label">{t('study.questionBankUI.configModal.hard')}</span>
                  <span class="slider-value">{config.difficultyDistribution?.hard || 30}%</span>
                </div>
                <input type="range" class="config-slider" min="0" max="100" value={config.difficultyDistribution?.hard || 30} step="5" oninput={(e) => config.difficultyDistribution = {...config.difficultyDistribution, hard: parseInt(e.currentTarget.value)}}>
              </div>
            </div>
          </div>

          <div class="config-section advanced-options">
            <div class="section-header">
              <h3 class="section-title weave-with-accent-bar weave-accent-green">{t('study.questionBankUI.configModal.otherOptions')}</h3>
            </div>
            <div class="checkbox-group">
              <label class="checkbox-item">
                <input type="checkbox" class="config-checkbox" bind:checked={config.options!.shuffleQuestions}>
                <span class="checkbox-custom"></span>
                <div class="checkbox-content">
                  <span class="checkbox-title">{t('study.questionBankUI.configModal.shuffleQuestions')}</span>
                  <span class="checkbox-desc">{t('study.questionBankUI.configModal.shuffleQuestionsDesc')}</span>
                </div>
              </label>
              <label class="checkbox-item">
                <input type="checkbox" class="config-checkbox" bind:checked={config.options!.shuffleOptions}>
                <span class="checkbox-custom"></span>
                <div class="checkbox-content">
                  <span class="checkbox-title">{t('study.questionBankUI.configModal.shuffleOptions')}</span>
                  <span class="checkbox-desc">{t('study.questionBankUI.configModal.shuffleOptionsDesc')}</span>
                </div>
              </label>
              <label class="checkbox-item">
                <input type="checkbox" class="config-checkbox" bind:checked={config.options!.pureExamMode}>
                <span class="checkbox-custom"></span>
                <div class="checkbox-content">
                  <span class="checkbox-title">{t('study.questionBankUI.configModal.pureExamMode')}</span>
                  <span class="checkbox-desc">{t('study.questionBankUI.configModal.pureExamModeDesc')}</span>
                </div>
              </label>
            </div>
          </div>
        </div>
      </section>
      {/if}

    </main>

    <footer class="weave-exam-config-footer">
      <button type="button" class="weave-exam-config-btn secondary" onclick={prevStep} disabled={currentStep <= 1}>{t('study.questionBankUI.configModal.prevStep')}</button>
      <button type="button" class="weave-exam-config-btn primary" onclick={nextStep}>
        {currentStep === maxStep ? t('study.questionBankUI.configModal.startExam') : t('study.questionBankUI.configModal.nextStep')}
      </button>
    </footer>

  </div>
</div>
{/if}

<style>
/* 设计令牌挂在根节点：嵌入 / 独立遮罩两种模式都生效 */
.weave-exam-config-root {
  --color-primary: var(--interactive-accent, #4f94f4);
  --color-primary-hover: var(--interactive-accent-hover, #6ba6f7);
  --color-primary-light: color-mix(in srgb, var(--interactive-accent, #4f94f4) 12%, transparent);
  --color-secondary: var(--text-muted);
  --bg-primary: var(--background-primary);
  --bg-secondary: var(--background-secondary);
  --bg-tertiary: var(--background-secondary-alt);
  --bg-overlay: rgba(0, 0, 0, 0.85);
  --bg-card: var(--background-secondary);
  --bg-hover: var(--background-modifier-hover);
  --bg-modal: var(--background-primary);
  --text-primary: var(--text-normal);
  --text-secondary: var(--text-muted);
  --text-muted: var(--text-faint);
  --border-color: var(--background-modifier-border);
  --border-light: var(--background-modifier-border-hover);
  --space-xs: 0.25rem;
  --space-sm: 0.5rem;
  --space-md: 1rem;
  --space-lg: 1.5rem;
  --space-xl: 2rem;
  --space-2xl: 3rem;
  --radius-sm: var(--radius-s, 4px);
  --radius-md: var(--radius-m, 8px);
  --radius-lg: var(--radius-l, 12px);
  --radius-xl: 16px;
  --transition-fast: 150ms cubic-bezier(0.4, 0, 0.2, 1);
  --transition-base: 200ms cubic-bezier(0.4, 0, 0.2, 1);
  box-sizing: border-box;
}

.weave-exam-config-root *,
.weave-exam-config-root *::before,
.weave-exam-config-root *::after {
  box-sizing: border-box;
}

.weave-exam-config-root.is-embedded,
.weave-exam-config-panel.is-embedded {
  position: relative;
  inset: auto;
  width: 100%;
  max-width: none;
  min-width: 0;
  max-height: none;
  height: auto;
  min-height: 0;
  margin: 0;
  padding: 0;
  border: none;
  border-radius: 0;
  box-shadow: none;
  background: transparent;
  animation: none;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.weave-exam-config-root.is-embedded {
  flex: 1 1 auto;
  min-height: 0;
}

.weave-exam-config-panel.is-embedded {
  flex: 1 1 auto;
  min-height: 0;
}

/* 独立模式下的面板；嵌入模式由 .is-embedded 覆盖宽度约束 */
.weave-exam-config-panel {
  background: var(--bg-modal);
  border-radius: var(--radius-lg);
  width: 100%;
  max-width: 800px;
  max-height: 90vh;
  overflow: hidden;
  box-shadow: var(--shadow-l);
  border: 1px solid var(--border-color);
  animation: slideUp var(--transition-base);
  display: flex;
  flex-direction: column;
  position: relative;
  min-width: 0;
}


@keyframes slideUp {
  from {
    opacity: 0;
    transform: translateY(20px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}









/* 主内容区域 */
.weave-exam-config-body {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  padding: var(--space-lg) var(--space-xl);
  width: 100%;
}

.weave-exam-config-body::-webkit-scrollbar {
  width: 6px;
}

.weave-exam-config-body::-webkit-scrollbar-track {
  background: transparent;
}

.weave-exam-config-body::-webkit-scrollbar-thumb {
  background: var(--border-color);
  border-radius: 3px;
}

/* 配置步骤 */
.config-step {
  animation: fadeInStep var(--transition-base);
}


/* 配置网格 */
.config-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-lg);
  margin: 0 auto var(--space-lg);
  max-width: 900px;
  width: 100%;
}

.config-group {
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  padding: var(--space-md);
  min-width: 0;
  width: 100%;
}

.section-header {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  margin-bottom: var(--space-md);
}

.section-title {
  flex: 1;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--text-primary);
  margin: 0;
}

.ratio-total {
  font-size: 0.75rem;
  color: var(--text-muted);
  white-space: nowrap;
}

.ratio-total.is-over {
  color: var(--text-error, var(--color-red));
}

.option-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* 选项按钮 */
.option-buttons {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: var(--space-sm);
  width: 100%;
  min-width: 0;
}

.option-btn {
  flex: 0 1 auto;
  position: relative;
  padding: 0.65rem 1rem;
  border: 1px solid var(--border-color);
  background: var(--bg-primary);
  color: var(--text-secondary);
  border-radius: var(--radius-md);
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  transition: background-color var(--transition-fast), border-color var(--transition-fast), color var(--transition-fast);
  white-space: nowrap;
  line-height: 1.3;
}

.option-btn:hover {
  border-color: var(--color-primary);
  background: var(--color-primary-light);
  color: var(--color-primary);
}

.option-btn.active {
  border-color: var(--interactive-accent);
  background: color-mix(in srgb, var(--interactive-accent) 16%, var(--background-primary));
  color: var(--text-normal);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--interactive-accent) 35%, transparent);
}

/* 配置预览 */
.config-preview {
  background: var(--bg-secondary);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  padding: var(--space-md);
  margin-top: var(--space-lg);
}

.preview-stats {
  display: flex;
  justify-content: center;
  gap: var(--space-2xl);
}

.stat-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.stat-label {
  font-size: 0.75rem;
  color: var(--text-muted);
  margin-bottom: var(--space-xs);
  text-transform: uppercase;
  letter-spacing: 0.025em;
  font-weight: 500;
}

.stat-value {
  font-size: 1.25rem;
  font-weight: 600;
  color: var(--color-primary);
}

/* 高级配置 */
.advanced-config {
  display: grid;
  gap: var(--space-lg);
  max-width: 900px;
  margin: 0 auto;
  width: 100%;
}

.config-section {
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  padding: var(--space-md);
}

/* 滑块组 */
.slider-group {
  display: grid;
  gap: var(--space-md);
}

.slider-item {
  display: grid;
  gap: var(--space-sm);
}

.slider-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.slider-label {
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--text-primary);
}

.slider-value {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-primary);
  min-width: 3rem;
  text-align: right;
}

.config-slider {
  width: 100%;
  height: 6px;
  -webkit-appearance: none;
  appearance: none;
  background: #484f58;
  border-radius: 3px;
  outline: none;
  cursor: pointer;
  position: relative;
}

.config-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--color-primary);
  cursor: pointer;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4);
  transition: all var(--transition-fast);
  border: 2px solid var(--bg-modal);
}

.config-slider::-webkit-slider-thumb:hover {
  transform: scale(1.1);
  box-shadow: 0 4px 8px rgba(79, 148, 244, 0.4);
}

.config-slider::-moz-range-thumb {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--color-primary);
  border: 2px solid var(--bg-modal);
  cursor: pointer;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4);
}

/* 复选框组 - 单行布局 */
.checkbox-group {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-lg);
}

.checkbox-item {
  display: flex;
  align-items: flex-start;
  gap: var(--space-md);
  cursor: pointer;
  padding: var(--space-md);
  border-radius: var(--radius-md);
  transition: background-color var(--transition-fast);
  flex: 1;
  min-width: 200px;
}

.checkbox-item:hover {
  background: var(--bg-hover);
}

.config-checkbox {
  display: none;
}

.checkbox-custom {
  width: 1.25rem;
  height: 1.25rem;
  border: 2px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--bg-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: all var(--transition-fast);
  position: relative;
}

.config-checkbox:checked + .checkbox-custom {
  background: var(--color-primary);
  border-color: var(--color-primary);
}

.config-checkbox:checked + .checkbox-custom::after {
  content: '✓';
  color: white;
  font-size: 0.875rem;
  font-weight: 600;
}

.checkbox-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  flex: 1;
}

.checkbox-title {
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--text-primary);
}

.checkbox-desc {
  font-size: 0.75rem;
  color: var(--text-secondary);
  line-height: 1.4;
}

/* 模态窗底部 */
.weave-exam-config-footer {
  padding: var(--space-md) var(--space-xl);
  border-top: 1px solid var(--border-color);
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: var(--space-sm);
  flex-shrink: 0;
  background: var(--bg-modal);
}

/* 底部操作按钮（不用 mod-cta / btn-primary，避免与宿主主题互相覆盖） */
.weave-exam-config-btn {
  padding: var(--space-md) var(--space-xl);
  border-radius: var(--radius-md);
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  transition: all var(--transition-fast);
  border: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-sm);
  min-width: 6.5rem;
}

.weave-exam-config-btn.primary {
  background: var(--interactive-accent);
  color: var(--text-on-accent);
}

.weave-exam-config-btn.primary:hover:not(:disabled) {
  background: var(--interactive-accent-hover, var(--color-primary-hover));
}

.weave-exam-config-btn.secondary {
  background: var(--bg-primary);
  color: var(--text-secondary);
  border: 1px solid var(--border-color);
}

.weave-exam-config-btn.secondary:hover:not(:disabled) {
  background: var(--bg-hover);
  color: var(--text-primary);
  border-color: var(--interactive-accent);
}

.weave-exam-config-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
  transform: none;
}

@media (max-width: 900px) {
  
  
}

/* 响应式设计 */
@media (max-width: 768px) {
  
  
  
  
  
  .checkbox-group {
    flex-direction: column;
  }
  
  .checkbox-item {
    min-width: auto;
  }
  
  .preview-stats {
    flex-direction: column;
    gap: var(--space-md);
  }
}

@media (max-width: 480px) {
  
  
  
  .config-group {
    padding: var(--space-md);
  }
  
  .config-section {
    padding: var(--space-md);
  }
  
  .checkbox-item {
    padding: var(--space-sm);
  }
}

/* ==================== Obsidian 移动端适配 ==================== */



:global(body.is-mobile) .header-left {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  position: relative;
  padding-left: var(--space-md);
}

/* 标题多彩侧边条 - 使用插件统一风格的渐变色 */
:global(body.is-mobile) .header-left::before {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 4px;
  height: 1.4em;
  border-radius: 2px;
  background: linear-gradient(135deg, rgba(79, 148, 244, 0.9), rgba(59, 130, 246, 0.7));
}

:global(body.is-mobile) .header-center {
  display: flex;
  align-items: center;
  justify-content: center;
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  width: calc(100% - 112px);
  min-width: 0;
  pointer-events: none;
}

:global(body.is-mobile) .header-right {
  position: absolute;
  top: 50%;
  right: var(--space-md);
  transform: translateY(-50%);
}


:global(body.is-mobile) .bank-name {
  font-size: 0.875rem;
  color: var(--text-muted);
  text-align: center;
  margin: 0 auto;
  display: block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}



/* 移动端内容区域统一样式 */
:global(body.is-mobile) .weave-exam-config-body {
  padding: var(--space-md);
  flex: 1 1 auto;
  min-height: 0; /* 关键：允许flex子元素收缩 */
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  width: 100%;
  box-sizing: border-box;
}

/* 所有步骤容器统一占满宽度 */
:global(body.is-mobile) .config-step {
  width: 100%;
  box-sizing: border-box;
}

/* 第二步：配置网格移动端适配 */
:global(body.is-mobile) .config-grid {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  width: 100%;
  max-width: none;
  padding: 0;
  margin: 0;
  box-sizing: border-box;
}

/* 第三步：高级配置移动端适配 */
:global(body.is-mobile) .advanced-config {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  width: 100%;
  max-width: none;
  padding: 0;
  margin: 0;
  box-sizing: border-box;
}

/* 统一配置区块样式 */
:global(body.is-mobile) .config-group,
:global(body.is-mobile) .config-section {
  width: 100%;
  padding: var(--space-md);
  margin: 0;
  border-radius: var(--radius-md);
  box-sizing: border-box;
}

:global(body.is-mobile) .section-header {
  padding-left: var(--space-md);
  margin-bottom: var(--space-sm);
}

:global(body.is-mobile) .section-title {
  font-size: 0.9rem;
}

/* 选项按钮移动端适配 - 更紧凑的布局 */
:global(body.is-mobile) .option-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
  width: 100%;
}

:global(body.is-mobile) .option-btn {
  padding: var(--space-sm) var(--space-md);
  font-size: 0.8125rem;
  flex: 1;
  min-width: 0;
  text-align: center;
}

/* 配置预览移动端适配 */
:global(body.is-mobile) .config-preview {
  width: 100%;
  padding: var(--space-sm) var(--space-md);
  margin-top: var(--space-md);
  box-sizing: border-box;
}

:global(body.is-mobile) .preview-stats {
  flex-direction: row;
  gap: var(--space-lg);
}

:global(body.is-mobile) .stat-label {
  font-size: 0.6875rem;
}

:global(body.is-mobile) .stat-value {
  font-size: 1.1rem;
}

/* 滑块组移动端适配 */
:global(body.is-mobile) .slider-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  width: 100%;
  box-sizing: border-box;
}

:global(body.is-mobile) .slider-item {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  width: 100%;
  box-sizing: border-box;
}

:global(body.is-mobile) .slider-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  margin-bottom: var(--space-xs);
  padding: 0;
}

:global(body.is-mobile) .slider-label {
  font-size: 0.875rem;
}

:global(body.is-mobile) .slider-value {
  font-size: 0.875rem;
  min-width: 2.5rem;
}

:global(body.is-mobile) .config-slider {
  display: block;
  width: 100%;
  height: 8px;
  margin: 0;
  box-sizing: border-box;
}

:global(body.is-mobile) .config-slider::-webkit-slider-thumb {
  width: 24px;
  height: 24px;
}

:global(body.is-mobile) .config-slider::-moz-range-thumb {
  width: 24px;
  height: 24px;
}

/* 复选框移动端适配 */
:global(body.is-mobile) .checkbox-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  width: 100%;
  box-sizing: border-box;
}

:global(body.is-mobile) .checkbox-item {
  display: flex;
  align-items: flex-start;
  gap: var(--space-md);
  width: 100%;
  min-width: auto;
  padding: var(--space-sm) var(--space-md);
  min-height: 48px;
  background: var(--bg-primary);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-color);
  box-sizing: border-box;
}

:global(body.is-mobile) .checkbox-item:active {
  background: var(--bg-hover);
}

:global(body.is-mobile) .checkbox-custom {
  width: 1.5rem;
  height: 1.5rem;
  flex-shrink: 0;
}

:global(body.is-mobile) .checkbox-content {
  flex: 1;
  min-width: 0;
}

:global(body.is-mobile) .checkbox-title {
  font-size: 0.875rem;
}

:global(body.is-mobile) .checkbox-desc {
  font-size: 0.75rem;
  line-height: 1.3;
}

/* 底部按钮移动端适配 */
:global(body.is-mobile) .weave-exam-config-footer {
  padding: var(--space-md);
  gap: var(--space-sm);
  flex-shrink: 0;
  box-sizing: border-box;
}

:global(body.is-mobile) .weave-exam-config-btn {
  padding: var(--space-md) var(--space-lg);
  font-size: 0.875rem;
  min-height: 44px;
  flex: 1;
  justify-content: center;
}
</style>
