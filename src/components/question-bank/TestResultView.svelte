<script lang="ts">
  import { logger } from '../../utils/logger';

  import { onMount } from "svelte";
  import type { TestSession } from "../../types/question-bank-types";
  import { TestScoringEngine } from "../../services/question-bank";
  import ConfettiEffect from "../celebration/ConfettiEffect.svelte";
  import { getCelebrationSound } from "../../services/audio/CelebrationSound";
  import type WeavePlugin from "../../main";
  import { tr } from '../../utils/i18n';
  import { portalToBody } from '../../utils/dom-portal';

  interface Props {
    session: TestSession;
    plugin: WeavePlugin;
    soundEnabled?: boolean;
    soundVolume?: number;
    onBackToBank?: () => void;
  }

  let { 
    session,
    soundEnabled = true,
    soundVolume = 0.5,
    onBackToBank 
  }: Props = $props();
  let t = $derived($tr);

  // 计算得分
  const sessionScore = $derived.by(() => TestScoringEngine.scoreSession(session));

  // 格式化时间
  function formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    
    if (mins === 0) return t('study.questionBankUI.result.seconds', { count: secs });
    if (mins < 60) return t('study.questionBankUI.result.minutes', { count: mins });
    
    const hours = Math.floor(mins / 60);
    const remainMins = mins % 60;
    return t('study.questionBankUI.result.hoursMinutes', { hours, minutes: remainMins });
  }

  // 获取成绩标题
  function getGradeTitle(grade: string): string {
    const titleMap: Record<string, string> = {
      'A+': t('study.questionBankUI.result.gradeAPlus'),
      'A': t('study.questionBankUI.result.gradeA'),
      'B+': t('study.questionBankUI.result.gradeBPlus'),
      'B': t('study.questionBankUI.result.gradeB'),
      'C': t('study.questionBankUI.result.gradeC'),
      'D': t('study.questionBankUI.result.gradeD'),
      'F': t('study.questionBankUI.result.gradeF')
    };
    return titleMap[grade] || t('study.questionBankUI.result.titleDefault');
  }

  // 动画状态
  let showContent = $state(false);
  let closeButtonEl = $state<HTMLButtonElement | null>(null);
  let hasClosed = false;

  function closeResultView(): void {
    if (hasClosed) return;
    hasClosed = true;
    onBackToBank?.();
  }

  onMount(() => {
    // 成绩达标时播放庆祝音效
    if (soundEnabled && sessionScore.totalScore >= 60) {
      const sound = getCelebrationSound();
      sound.play(soundVolume).catch(err => {
        logger.error('[TestResultView] 音效播放失败:', err);
      });
    }

    // 延迟显示内容（等待礼花动画），并聚焦关闭按钮：
    // 空格/回车只在结果对话框焦点内生效，避免挂到 activeDocument 后在其它编辑器里继续劫持按键。
    let focusTimer: number | undefined;
    const revealTimer = window.setTimeout(() => {
      showContent = true;
      focusTimer = window.setTimeout(() => closeButtonEl?.focus(), 80);
    }, 300);

    return () => {
      window.clearTimeout(revealTimer);
      if (focusTimer !== undefined) {
        window.clearTimeout(focusTimer);
      }
    };
  });
</script>

<!-- 结算遮罩 portal 到 body，与 CelebrationModal 一致；避免嵌在学习窗口里留下空白底板 -->
<div 
  class="test-result-backdrop"
  use:portalToBody
  onclick={(event) => {
    if (event.target === event.currentTarget) {
      closeResultView();
    }
  }}
  onkeydown={(event) => {
    if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
      closeResultView();
    }
  }}
  role="presentation"
>
  <!-- 遮罩已铺满整窗；礼花留在遮罩内即可覆盖全窗，并保证卡片叠在其上 -->
  <ConfettiEffect attachToBody={false} />
  
  <!-- 内容卡片 -->
  <div 
  class="test-result-card"
  class:show={showContent}
  role="dialog"
  tabindex="-1"
    aria-labelledby="result-title"
    aria-modal="true"
  >
    <div class="test-result-card-scroll">
    <!-- 简洁成绩展示 -->
    <div class="score-header-simple">
      <!-- 成绩环和等级 -->
      <div class="score-badge" style="color: {TestScoringEngine.getGradeColor(sessionScore.grade)}">
        <div class="score-ring">
          <svg viewBox="0 0 100 100">
            <circle
              cx="50"
              cy="50"
              r="45"
              fill="none"
              stroke="currentColor"
              stroke-width="8"
              opacity="0.2"
            />
            <circle
              cx="50"
              cy="50"
              r="45"
              fill="none"
              stroke="currentColor"
              stroke-width="8"
              stroke-dasharray="283"
              stroke-dashoffset={283 - (283 * sessionScore.totalScore / 100)}
              transform="rotate(-90 50 50)"
              class="progress-ring"
            />
          </svg>
          <div class="score-text">
            <div class="score-letter">{sessionScore.grade}</div>
          </div>
        </div>
      </div>
      
      <!-- 标题 -->
      <h2 id="result-title" class="result-title-simple">
        {getGradeTitle(sessionScore.grade)}
      </h2>
    </div>
    
    <!-- 测试统计 - 网格布局 -->
    <div class="stats-section">
      <div class="stats-title">{t('study.questionBankUI.result.statsTitle')}</div>
      <div class="stats-grid">
        <div class="stat-item">
          <div class="stat-label">{t('study.questionBankUI.result.score')}</div>
          <div class="stat-value">{sessionScore.totalScore.toFixed(1)}</div>
        </div>
        <div class="stat-item">
          <div class="stat-label">{t('study.questionBankUI.result.correct')}</div>
          <div class="stat-value">{sessionScore.correctCount}</div>
        </div>
        <div class="stat-item">
          <div class="stat-label">{t('study.questionBankUI.result.timeSpent')}</div>
          <div class="stat-value">{formatTime(session.totalTimeSpent || 0)}</div>
        </div>
        <div class="stat-item">
          <div class="stat-label">{t('study.questionBankUI.result.accuracy')}</div>
          <div class="stat-value">{sessionScore.accuracy.toFixed(0)}%</div>
        </div>
      </div>
    </div>
    </div>
    
    
    <!-- 底部按钮 -->
    <div class="result-footer">
      <button class="btn-close" bind:this={closeButtonEl} onclick={closeResultView}>
        {t('study.questionBankUI.result.close')}
      </button>
    </div>
  </div>
</div>

<style>
  /* 挂到 body 后铺满整窗，高于工作区学习浮层 */
  .test-result-backdrop {
    position: fixed;
    inset: 0;
    background: color-mix(in srgb, var(--background-modifier-cover, #000) 72%, transparent);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: var(--weave-z-top, 10000);
    padding: var(--weave-study-view-spacing, 20px);
    animation: backdrop-fade-in 0.3s ease-out;
    overflow: auto;
    overscroll-behavior: none;
  }

  @keyframes backdrop-fade-in {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  /* 内容卡片：相对遮罩内叠在礼花之上 */
  .test-result-card {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    max-width: 700px;
    width: 100%;
    max-height: min(90%, calc(100% - 40px));
    background: var(--background-primary);
    border-radius: 16px;
    border: 1px solid var(--background-modifier-border);
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
    padding: 32px 28px 24px;
    opacity: 0;
    transform: scale(0.9);
    transition: all 0.4s cubic-bezier(0.68, -0.55, 0.27, 1.55);
    text-align: center;
    overflow: hidden;
  }

  .test-result-card-scroll {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding-bottom: 4px;
  }

  .test-result-card.show {
    opacity: 1;
    transform: scale(1);
  }

  /* 简洁成绩展示 - 居中垂直布局 */
  .score-header-simple {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: 24px 28px;
    background: var(--background-secondary);
    border: 1px solid var(--background-modifier-border);
    border-radius: 12px;
    margin-bottom: 24px;
    animation: score-slide-up 0.5s ease-out 0.2s both;
  }

  @keyframes score-slide-up {
    from {
      opacity: 0;
      transform: translateY(10px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  .score-badge {
    flex-shrink: 0;
  }

  .score-ring {
    position: relative;
    width: 80px;
    height: 80px;
  }

  .score-ring svg {
    width: 100%;
    height: 100%;
  }

  .progress-ring {
    transition: stroke-dashoffset 1s ease-out;
  }

  .score-text {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .score-letter {
    font-size: 28px;
    font-weight: 700;
    line-height: 1;
  }

  .result-title-simple {
    margin: 0;
    font-size: 22px;
    font-weight: 600;
    color: var(--text-normal);
  }

  .stats-section {
    margin-bottom: 8px;
    animation: score-slide-up 0.5s ease-out 0.35s both;
  }

  .stats-title {
    font-size: 13px;
    font-weight: 600;
    color: var(--text-muted);
    margin-bottom: 12px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .stats-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .stat-item {
    padding: 14px 12px;
    background: var(--background-secondary);
    border: 1px solid var(--background-modifier-border);
    border-radius: 10px;
  }

  .stat-label {
    font-size: 12px;
    color: var(--text-muted);
    margin-bottom: 6px;
  }

  .stat-value {
    font-size: 20px;
    font-weight: 600;
    color: var(--text-normal);
  }

  .result-footer {
    margin-top: 20px;
    display: flex;
    justify-content: center;
  }

  .btn-close {
    min-width: 120px;
    padding: 10px 20px;
    border-radius: 8px;
    border: 1px solid var(--background-modifier-border);
    background: var(--interactive-accent);
    color: var(--text-on-accent);
    font-weight: 600;
    cursor: pointer;
  }

  .btn-close:hover {
    filter: brightness(1.05);
  }

  .btn-close:focus-visible {
    outline: 2px solid var(--interactive-accent);
    outline-offset: 2px;
  }
</style>
