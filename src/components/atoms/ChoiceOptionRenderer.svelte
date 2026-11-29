<script lang="ts">
  /**
   * 选择题选项渲染组件
   * 
   * 使用三层分离架构避免Obsidian渲染冲突：
   * - 第1层：交互层 (option-wrapper)
   * - 第2层：布局层 (option-layout)  
   * - 第3层：渲染层 (option-content-wrapper)
   */
  
  import ObsidianRenderer from './ObsidianRenderer.svelte';
  import ObsidianIcon from '../ui/ObsidianIcon.svelte';
  import type { WeavePlugin } from '../../main';
  import type { ChoiceOption } from '../../parsing/choice-question-parser';
  import { t } from '../../utils/i18n';

  interface Props {
    /** 选项数据 */
    option: ChoiceOption;
    /** 是否选中 */
    isSelected: boolean;
    /** 是否正确答案（显示答案后） */
    isCorrect?: boolean;
    /** 是否错误答案（用户选择但不正确） */
    isWrong?: boolean;
    /** 是否禁用 */
    disabled?: boolean;
    /** 是否显示状态图标 */
    showStatusIcon?: boolean;
    /** 徽章文字（如"你选对了"/"你选错了"/"漏选"） */
    badgeText?: string;
    /** 徽章图标名称 */
    badgeIcon?: string;
    /** 插件实例 */
    plugin: WeavePlugin;
    /** 源文件路径 */
    sourcePath?: string;
    /**
     * 选题回调。勿命名为 onclick：Svelte 5 会与元素 onclick 事件属性冲突，
     * 移动端表现为「有 :active 触控反馈但选不中」。
     */
    onSelect?: (e: Event) => void;
    /** @deprecated 请用 onSelect；保留仅作过渡，避免旧调用方静默失效 */
    onclick?: (e: MouseEvent) => void;
    /** 键盘事件回调 */
    onkeydown?: (e: KeyboardEvent) => void;
    /** 自定义class */
    className?: string;
  }

  let {
    option,
    isSelected = false,
    isCorrect = false,
    isWrong = false,
    disabled = false,
    showStatusIcon = false,
    badgeText,
    badgeIcon,
    plugin,
    sourcePath = '',
    onSelect,
    onclick,
    onkeydown,
    className = ''
  }: Props = $props();

  /**
   * 移动端标签页内选项在滚动容器中：touch 常只亮 :active，click 被取消。
   * - 不用 setPointerCapture（部分 WebView 在可滚动父级里会弄丢 pointerup）
   * - touchend 作为触控主路径；鼠标仍走 click
   * - 回调用 onSelect，避免与元素 onclick 属性名冲突
   */
  const TAP_MOVE_THRESHOLD_PX = 36;
  const TAP_DEDUP_MS = 450;
  let tapStart: { x: number; y: number } | null = null;
  let lastSelectAt = 0;

  function isInteractiveTarget(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) {
      return false;
    }
    // 选项壳本身是 div[role=button]，不要用 role=button 误判；只挡真实可交互控件
    return Boolean(target.closest("a, button, input, textarea, select"));
  }

  function emitSelect(e: Event) {
    if (disabled) {
      return;
    }
    if (isInteractiveTarget(e.target)) {
      return;
    }
    const handler = onSelect ?? onclick;
    if (!handler) {
      return;
    }
    const now = Date.now();
    if (now - lastSelectAt < TAP_DEDUP_MS) {
      return;
    }
    lastSelectAt = now;
    handler(e as MouseEvent);
  }

  function rememberTapStart(clientX: number, clientY: number) {
    tapStart = { x: clientX, y: clientY };
  }

  function finishTapAt(clientX: number, clientY: number, e: Event) {
    if (!tapStart) {
      return;
    }
    const start = tapStart;
    tapStart = null;
    const moved = Math.hypot(clientX - start.x, clientY - start.y);
    if (moved > TAP_MOVE_THRESHOLD_PX) {
      return;
    }
    emitSelect(e);
  }

  function handleTouchStart(e: TouchEvent) {
    if (disabled || e.touches.length !== 1) {
      return;
    }
    const touch = e.touches[0];
    rememberTapStart(touch.clientX, touch.clientY);
  }

  function handleTouchEnd(e: TouchEvent) {
    const touch = e.changedTouches[0];
    if (!touch) {
      tapStart = null;
      return;
    }
    finishTapAt(touch.clientX, touch.clientY, e);
  }

  function handleTouchCancel() {
    tapStart = null;
  }

  function handleClick(e: MouseEvent) {
    // 触控若已在 touchend 选题，dedup 会吞掉随后的合成 click
    emitSelect(e);
  }

  function handleKeydown(e: KeyboardEvent) {
    if (disabled) return;

    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onkeydown?.(e);
      if (!onkeydown) {
        emitSelect(e);
      }
    }
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  class="choice-option-wrapper {className}"
  class:selected={isSelected}
  class:correct={isCorrect}
  class:wrong={isWrong}
  class:disabled={disabled}
  role="button"
  tabindex={disabled ? -1 : 0}
  aria-label={t('common.choiceOption.optionAria', { label: option.label })}
  aria-pressed={isSelected}
  aria-disabled={disabled}
  data-option-label={option.label}
  ontouchstart={handleTouchStart}
  ontouchend={handleTouchEnd}
  ontouchcancel={handleTouchCancel}
  onclick={handleClick}
  onkeydown={handleKeydown}
>
  <!-- 第2层：布局层 -->
  <div class="choice-option-layout">
    <!-- 标签容器 -->
    <div class="choice-option-label-container">
      <span class="choice-option-label">{option.label}</span>
    </div>

    <!-- 第3层：渲染层容器 -->
    <div class="choice-option-content-wrapper">
      <ObsidianRenderer
        {plugin}
        content={option.content}
        {sourcePath}
      />
    </div>

    <!-- 状态徽章（优先显示文字徽章） -->
    {#if badgeText}
      <div class="choice-option-badge" class:correct={isCorrect} class:wrong={isWrong}>
        {#if badgeIcon}
          <ObsidianIcon name={badgeIcon} size={16} />
        {/if}
        <span class="badge-text">{badgeText}</span>
      </div>
    {:else if showStatusIcon}
      {#if isCorrect}
        <div class="choice-option-status-icon correct">
          <ObsidianIcon name="check" size={18} />
        </div>
      {:else if isWrong}
        <div class="choice-option-status-icon wrong">
          <ObsidianIcon name="x" size={18} />
        </div>
      {/if}
    {/if}
  </div>
</div>

<style>
  /* ==================== 第1层：交互层容器 ==================== */
  .choice-option-wrapper {
    display: block;
    position: relative;
    text-align: left;
    font: inherit;
    color: inherit;
    background: none;
    outline: none;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  /* 焦点状态 - 无障碍支持 */
  .choice-option-wrapper:focus-visible .choice-option-layout {
    outline: 2px solid var(--interactive-accent);
    outline-offset: 2px;
    border-color: var(--interactive-accent);
  }

  /* ==================== 第2层：布局层 ==================== */
  .choice-option-layout {
    display: flex;
    align-items: flex-start; /* 支持多行内容 */
    gap: 1rem;
    padding: 1.25rem 1.5rem;
    background: var(--background-primary);
    border: 1px solid color-mix(in srgb, var(--text-normal) 22%, transparent);
    border-radius: 10px;
    cursor: pointer;
    /* 触屏：避免 hover 位移吞掉首次点击；桌面细指针才启用 transform 过渡 */
    transition: background 0.2s cubic-bezier(0.4, 0, 0.2, 1), border-color 0.2s ease, box-shadow 0.2s ease;
    position: relative;
    min-height: max(60px, var(--weave-mobile-touch-min, 44px));
    box-shadow: none;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  /* 触屏按下反馈（不位移，避免 sticky :hover 丢点击） */
  .choice-option-wrapper:not(.disabled):active .choice-option-layout {
    background: var(--background-modifier-hover);
    border-color: var(--interactive-accent);
  }

  /*
   * 仅「真 hover + 细指针」设备启用位移悬停。
   * 移动端首次触摸常被当成 :hover；若同时 transform，会吞掉 click，
   * 表现为选项选不中、提交按钮一直 disabled（桌面正常）。
   * 记忆学习用 memory-study-option 关掉 transform；此处从根上修默认路径。
   */
  @media (hover: hover) and (pointer: fine) {
    .choice-option-layout {
      transition:
        background 0.2s cubic-bezier(0.4, 0, 0.2, 1),
        border-color 0.2s ease,
        box-shadow 0.2s ease,
        transform 0.2s ease;
    }

    .choice-option-wrapper:hover:not(.disabled) .choice-option-layout {
      background: var(--background-modifier-hover);
      border-color: var(--interactive-accent);
      transform: translateX(4px);
      box-shadow: 0 4px 12px color-mix(in srgb, var(--background-modifier-box-shadow, #000) 18%, transparent);
    }
  }

  /* ==================== 标签容器 ==================== */
  .choice-option-label-container {
    flex-shrink: 0;
    width: 36px;
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--background-secondary);
    border: 1px solid color-mix(in srgb, var(--text-normal) 22%, transparent);
    border-radius: 6px;
    transition: all 0.2s ease;
    box-shadow: none;
  }

  .choice-option-label {
    font-weight: 700;
    font-size: 0.95rem;
    color: var(--text-normal);
  }

  /* ==================== 第3层：渲染层容器 ==================== */
  .choice-option-content-wrapper {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    position: relative;
    isolation: isolate; /* CSS隔离 */
    /*
     * 正文默认不接指针：命中落到外壳，由 capture 轻触选题。
     * 否则 Obsidian 渲染层在移动端常吞掉/取消 click，只剩 :active 反馈。
     * 链接等真实控件单独恢复可点。
     */
    pointer-events: none;
  }

  .choice-option-content-wrapper :global(a),
  .choice-option-content-wrapper :global(button),
  .choice-option-content-wrapper :global(input),
  .choice-option-content-wrapper :global(textarea),
  .choice-option-content-wrapper :global(select) {
    pointer-events: auto;
  }

  /* 覆盖ObsidianRenderer默认样式 */
  .choice-option-content-wrapper :global(.weave-obsidian-renderer) {
    padding: 0;
    margin: 0;
    background: transparent;
    border: none;
    font-size: 1rem;
    line-height: 1.6;
    color: var(--text-normal);
  }

  /* 重置Markdown元素 */
  .choice-option-content-wrapper :global(p) {
    margin: 0;
    padding: 0;
    line-height: 1.6;
    white-space: pre-wrap; /* 保留换行符 */
  }

  .choice-option-content-wrapper :global(p + p) {
    margin-top: 0.5rem;
  }

  .choice-option-content-wrapper :global(strong) {
    font-weight: 600;
  }

  .choice-option-content-wrapper :global(mark) {
    background: rgba(245, 158, 11, 0.15);
    padding: 2px 4px;
    border-radius: 3px;
  }

  .choice-option-content-wrapper :global(code) {
    background: var(--background-secondary);
    padding: 2px 6px;
    border-radius: 4px;
    font-family: var(--font-monospace);
    font-size: 0.9em;
  }

  .choice-option-content-wrapper :global(img) {
    max-width: 100%;
    height: auto;
    display: block;
    margin: 0.5rem 0;
    border-radius: 6px;
  }

  /* ==================== 选项状态样式 ==================== */
  /* 选中状态 */
  .choice-option-wrapper.selected .choice-option-layout {
    background: color-mix(in srgb, var(--interactive-accent) 10%, var(--background-primary));
    border-color: var(--interactive-accent);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--interactive-accent) 25%, transparent);
  }

  .choice-option-wrapper.selected .choice-option-label-container {
    background: var(--interactive-accent);
    border-color: var(--interactive-accent);
    transform: scale(1.05);
  }

  .choice-option-wrapper.selected .choice-option-label {
    color: var(--text-on-accent, #fff);
  }

  /* 正确状态 */
  .choice-option-wrapper.correct .choice-option-layout {
    background: color-mix(in srgb, var(--color-green, #10b981) 14%, var(--background-primary));
    border-color: var(--color-green, #10b981);
    box-shadow: none;
  }

  .choice-option-wrapper.correct .choice-option-label-container {
    background: var(--color-green, #10b981);
    border-color: var(--color-green, #10b981);
  }

  .choice-option-wrapper.correct .choice-option-label {
    color: var(--text-on-accent, #fff);
  }

  /* 错误状态 */
  .choice-option-wrapper.wrong .choice-option-layout {
    background: color-mix(in srgb, var(--color-red, #ef4444) 14%, var(--background-primary));
    border-color: var(--color-red, #ef4444);
    box-shadow: none;
  }

  .choice-option-wrapper.wrong .choice-option-label-container {
    background: var(--color-red, #ef4444);
    border-color: var(--color-red, #ef4444);
  }

  .choice-option-wrapper.wrong .choice-option-label {
    color: var(--text-on-accent, #fff);
  }

  /* 禁用状态 */
  .choice-option-wrapper.disabled {
    cursor: not-allowed;
  }

  .choice-option-wrapper.disabled .choice-option-layout {
    opacity: 0.9;
    cursor: not-allowed;
  }

  .choice-option-wrapper.disabled .choice-option-content-wrapper {
    pointer-events: none;
  }

  /* ==================== 状态徽章（文字） ==================== */
  .choice-option-badge {
    position: absolute;
    top: 50%;
    right: 1.5rem;
    transform: translateY(-50%);
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 1rem;
    border-radius: 6px;
    font-size: 0.9rem;
    font-weight: 500;
    animation: popIn 0.3s ease-out;
    pointer-events: none;
    white-space: nowrap;
  }

  .choice-option-badge.correct {
    background: color-mix(in srgb, var(--background-secondary) 78%, var(--color-green));
    color: var(--color-green);
    border: 1px solid color-mix(in srgb, var(--color-green) 35%, transparent);
  }

  .choice-option-badge.wrong {
    background: color-mix(in srgb, var(--background-secondary) 78%, var(--color-red));
    color: var(--color-red);
    border: 1px solid color-mix(in srgb, var(--color-red) 35%, transparent);
  }

  .badge-text {
    line-height: 1;
  }

  /* ==================== 状态图标（仅图标） ==================== */
  .choice-option-status-icon {
    position: absolute;
    top: 50%;
    right: 1.5rem;
    transform: translateY(-50%);
    width: 28px;
    height: 28px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    animation: popIn 0.3s ease-out;
    pointer-events: none;
  }

  .choice-option-status-icon.correct {
    background: var(--color-green);
    color: white;
  }

  .choice-option-status-icon.wrong {
    background: var(--color-red);
    color: white;
  }

  /* ==================== 学习界面干净样式变体 ==================== */
  .choice-option-wrapper.memory-study-option .choice-option-layout {
    align-items: center;
    gap: 1rem;
    min-height: 78px;
    padding: 1.15rem 1.2rem;
    border-radius: 18px;
    background: var(--background-secondary);
    border: 1px solid color-mix(in srgb, var(--text-normal) 22%, transparent);
    box-shadow: none;
  }

  @media (hover: hover) and (pointer: fine) {
    .choice-option-wrapper.memory-study-option:hover:not(.disabled) .choice-option-layout {
      transform: none;
      background: var(--background-modifier-hover);
      border-color: var(--interactive-accent-hover, var(--interactive-accent));
      box-shadow: none;
    }
  }

  .choice-option-wrapper.memory-study-option .choice-option-label-container {
    width: 40px;
    height: 40px;
    border-radius: 10px;
    background: var(--background-primary);
    border: 1px solid color-mix(in srgb, var(--text-normal) 22%, transparent);
    box-shadow: none;
  }

  .choice-option-wrapper.memory-study-option .choice-option-content-wrapper :global(.weave-obsidian-renderer) {
    font-size: 1.02rem;
    line-height: 1.65;
  }

  .choice-option-wrapper.memory-study-option .choice-option-content-wrapper :global(p) {
    margin: 0;
  }

  .choice-option-wrapper.memory-study-option .choice-option-content-wrapper :global(p + p) {
    margin-top: 0.45rem;
  }

  .choice-option-wrapper.memory-study-option.selected .choice-option-layout {
    background: var(--background-secondary);
    border-color: var(--interactive-accent);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--interactive-accent) 25%, transparent);
  }

  .choice-option-wrapper.memory-study-option.selected .choice-option-label-container {
    background: var(--interactive-accent);
    border-color: var(--interactive-accent);
  }

  .choice-option-wrapper.memory-study-option.selected .choice-option-label {
    color: var(--text-on-accent, #fff);
  }

  .choice-option-wrapper.memory-study-option.correct .choice-option-layout {
    background: color-mix(in srgb, var(--color-green, #10b981) 14%, var(--background-secondary));
    border-color: var(--color-green, #10b981);
    box-shadow: none;
  }

  .choice-option-wrapper.memory-study-option.wrong .choice-option-layout {
    background: color-mix(in srgb, var(--color-red, #ef4444) 14%, var(--background-secondary));
    border-color: var(--color-red, #ef4444);
    box-shadow: none;
  }

  .choice-option-wrapper.memory-study-option.correct .choice-option-label-container {
    background: var(--color-green, #10b981);
    border-color: var(--color-green, #10b981);
  }

  .choice-option-wrapper.memory-study-option.wrong .choice-option-label-container {
    background: var(--color-red, #ef4444);
    border-color: var(--color-red, #ef4444);
  }

  @keyframes popIn {
    0% {
      opacity: 0;
      transform: translateY(-50%) scale(0);
    }
    50% {
      transform: translateY(-50%) scale(1.1);
    }
    100% {
      opacity: 1;
      transform: translateY(-50%) scale(1);
    }
  }
</style>
