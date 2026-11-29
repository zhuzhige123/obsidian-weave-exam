<script lang="ts">
  /**
   * QuestionBankSessionModalHost - 考试学习浮层宿主（非 Obsidian Modal）。
   * presentation=overlay: 全屏浮层
   * presentation=modal: 居中窗口，可拖动、可缩放、可钉住
   */
  import { onMount } from "svelte";
  import type { WeavePlugin } from "../../main";
  import type { Card } from "../../data/types";
  import type {
    QuestionBankModeConfig,
    QuestionBankResumeBehavior,
    TestMode,
  } from "../../types/question-bank-types";
  import type { QuestionBankViewHost } from "../../types/question-bank-view-host";
  import type { StudySessionFloatPresentation } from "../../types/study-view-host";
  import {
    clampStudySessionModalSizeState,
    resolveStudySessionModalCenterPosition,
    STUDY_SESSION_MODAL_SIZE_DEFAULTS,
    STUDY_SESSION_MODAL_SIZE_LIMITS,
  } from "../../utils/study/study-session-modal-size";
  import QuestionBankStudyContainer from "./QuestionBankStudyContainer.svelte";
  import { tr } from "../../utils/i18n";

  interface Props {
    plugin: WeavePlugin;
    viewInstance: QuestionBankViewHost;
    presentation?: StudySessionFloatPresentation;
    bankId: string;
    bankName?: string;
    questions: Card[];
    mode?: TestMode;
    config?: QuestionBankModeConfig;
    resumeBehavior?: QuestionBankResumeBehavior;
    persistedSession?: import("../../types/question-bank-types").PersistedTestSession;
    onClose: () => void;
    showHeaderCloseButton?: boolean;
  }

  let {
    plugin,
    viewInstance,
    presentation = "overlay",
    bankId,
    bankName,
    questions,
    mode,
    config,
    resumeBehavior,
    persistedSession,
    onClose,
    showHeaderCloseButton = true,
  }: Props = $props();

  let translate = $derived($tr);

  let containerRef = $state<{ pause?: () => void; resume?: () => void } | null>(null);

  let shellEl = $state<HTMLDivElement | null>(null);
  let currentWidth = $state(STUDY_SESSION_MODAL_SIZE_DEFAULTS.width);
  let currentHeight = $state(STUDY_SESSION_MODAL_SIZE_DEFAULTS.height);
  let windowX = $state(0);
  let windowY = $state(0);
  let isPinned = $state(false);
  let celebrationVisible = $state(false);
  let isDraggingWindow = $state(false);
  let isResizing = $state(false);
  let resizeHandle = $state("");
  let dragStartX = 0;
  let dragStartY = 0;
  let dragStartWindowX = 0;
  let dragStartWindowY = 0;
  let resizeStartWidth = 0;
  let resizeStartHeight = 0;

  const isWindowModal = $derived(presentation === "modal");
  const RESIZE_HANDLES = [
    "right",
    "bottom",
    "left",
    "top",
    "bottom-right",
    "top-left",
    "top-right",
    "bottom-left",
  ] as const;

  function getOwnerDocument(): Document {
    return shellEl?.ownerDocument ?? document;
  }

  function getOwnerWindow(): Window {
    return getOwnerDocument().defaultView ?? window;
  }

  function applyModalGeometry(state: {
    width: number;
    height: number;
    x?: number;
    y?: number;
  }): void {
    const ownerWindow = getOwnerWindow();
    const clamped = clampStudySessionModalSizeState(
      state,
      ownerWindow.innerWidth,
      ownerWindow.innerHeight
    );
    currentWidth = clamped.width;
    currentHeight = clamped.height;
    if (typeof clamped.x === "number" && typeof clamped.y === "number") {
      windowX = clamped.x;
      windowY = clamped.y;
      return;
    }
    const center = resolveStudySessionModalCenterPosition(
      clamped.width,
      clamped.height,
      ownerWindow.innerWidth,
      ownerWindow.innerHeight
    );
    windowX = center.x;
    windowY = center.y;
  }

  function initializeWindowGeometry(): void {
    if (!isWindowModal) {
      return;
    }
    const saved = plugin.getQuestionBankSessionModalSizeState();
    isPinned = saved.pinned ?? false;
    applyModalGeometry(saved);
  }

  async function persistModalGeometry(): Promise<void> {
    if (!isWindowModal) {
      return;
    }
    const ownerWindow = getOwnerWindow();
    const nextState = clampStudySessionModalSizeState(
      {
        width: currentWidth,
        height: currentHeight,
        x: windowX,
        y: windowY,
        pinned: isPinned,
      },
      ownerWindow.innerWidth,
      ownerWindow.innerHeight
    );
    currentWidth = nextState.width;
    currentHeight = nextState.height;
    if (typeof nextState.x === "number") {
      windowX = nextState.x;
    }
    if (typeof nextState.y === "number") {
      windowY = nextState.y;
    }
    await plugin.saveQuestionBankSessionModalSizeState(nextState);
  }

  function togglePinMode(): void {
    if (!isWindowModal) {
      return;
    }
    isPinned = !isPinned;
    void persistModalGeometry();
  }

  function clampDimension(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
  }

  function getMaxModalWidth(viewportWidth: number): number {
    const margin = STUDY_SESSION_MODAL_SIZE_LIMITS.VIEWPORT_MARGIN;
    return Math.min(
      STUDY_SESSION_MODAL_SIZE_LIMITS.MAX_WIDTH,
      Math.max(STUDY_SESSION_MODAL_SIZE_LIMITS.MIN_WIDTH, viewportWidth - margin * 2)
    );
  }

  function getMaxModalHeight(viewportHeight: number): number {
    const margin = STUDY_SESSION_MODAL_SIZE_LIMITS.VIEWPORT_MARGIN;
    return Math.min(
      STUDY_SESSION_MODAL_SIZE_LIMITS.MAX_HEIGHT,
      Math.max(STUDY_SESSION_MODAL_SIZE_LIMITS.MIN_HEIGHT, viewportHeight - margin * 2)
    );
  }

  function bindDocumentPointerListeners(): void {
    const ownerDocument = getOwnerDocument();
    ownerDocument.addEventListener("pointermove", handleDocumentPointerMove);
    ownerDocument.addEventListener("pointerup", handleDocumentPointerUp);
    ownerDocument.addEventListener("pointercancel", handleDocumentPointerUp);
  }

  function unbindDocumentPointerListeners(): void {
    const ownerDocument = getOwnerDocument();
    ownerDocument.removeEventListener("pointermove", handleDocumentPointerMove);
    ownerDocument.removeEventListener("pointerup", handleDocumentPointerUp);
    ownerDocument.removeEventListener("pointercancel", handleDocumentPointerUp);
  }

  function canStartWindowDrag(event: PointerEvent): boolean {
    if (!isWindowModal || isResizing) {
      return false;
    }
    const target = event.target as HTMLElement | null;
    if (!target?.closest(".study-header")) {
      return false;
    }
    if (target.closest(".weave-study-session-modal-resize-handle")) {
      return false;
    }
    return !target.closest("button, a, input, textarea, select, [role='button'], .clickable-icon");
  }

  function handleResizePointerDown(event: PointerEvent, handle: string): void {
    if (!isWindowModal || !shellEl) {
      return;
    }
    isResizing = true;
    resizeHandle = handle;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    resizeStartWidth = currentWidth;
    resizeStartHeight = currentHeight;
    dragStartWindowX = windowX;
    dragStartWindowY = windowY;
    bindDocumentPointerListeners();
    event.preventDefault();
    event.stopPropagation();
  }

  function handleWindowPointerDown(event: PointerEvent): void {
    if (!canStartWindowDrag(event) || !shellEl) {
      return;
    }
    isDraggingWindow = true;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    dragStartWindowX = windowX;
    dragStartWindowY = windowY;
    bindDocumentPointerListeners();
    event.preventDefault();
  }

  function handleDocumentPointerMove(event: PointerEvent): void {
    if (isResizing) {
      handleResizePointerMove(event);
      return;
    }
    if (!isDraggingWindow) {
      return;
    }
    const ownerWindow = getOwnerWindow();
    const nextX = dragStartWindowX + (event.clientX - dragStartX);
    const nextY = dragStartWindowY + (event.clientY - dragStartY);
    const margin = STUDY_SESSION_MODAL_SIZE_LIMITS.VIEWPORT_MARGIN;
    const maxX = Math.max(margin, ownerWindow.innerWidth - currentWidth - margin);
    const maxY = Math.max(margin, ownerWindow.innerHeight - currentHeight - margin);
    windowX = Math.min(Math.max(margin, nextX), maxX);
    windowY = Math.min(Math.max(margin, nextY), maxY);
  }

  function handleResizePointerMove(event: PointerEvent): void {
    const ownerWindow = getOwnerWindow();
    const deltaX = event.clientX - dragStartX;
    const deltaY = event.clientY - dragStartY;
    const maxWidth = getMaxModalWidth(ownerWindow.innerWidth);
    const maxHeight = getMaxModalHeight(ownerWindow.innerHeight);
    let nextWidth = resizeStartWidth;
    let nextHeight = resizeStartHeight;
    let nextX = dragStartWindowX;
    let nextY = dragStartWindowY;

    switch (resizeHandle) {
      case "right":
        nextWidth = resizeStartWidth + deltaX;
        break;
      case "bottom":
        nextHeight = resizeStartHeight + deltaY;
        break;
      case "bottom-right":
        nextWidth = resizeStartWidth + deltaX;
        nextHeight = resizeStartHeight + deltaY;
        break;
      case "left": {
        const rawWidth = resizeStartWidth - deltaX;
        const clampedWidth = clampDimension(
          rawWidth,
          STUDY_SESSION_MODAL_SIZE_LIMITS.MIN_WIDTH,
          maxWidth
        );
        nextWidth = clampedWidth;
        nextX = dragStartWindowX + (resizeStartWidth - clampedWidth);
        break;
      }
      case "top": {
        const rawHeight = resizeStartHeight - deltaY;
        const clampedHeight = clampDimension(
          rawHeight,
          STUDY_SESSION_MODAL_SIZE_LIMITS.MIN_HEIGHT,
          maxHeight
        );
        nextHeight = clampedHeight;
        nextY = dragStartWindowY + (resizeStartHeight - clampedHeight);
        break;
      }
      case "top-left": {
        const rawWidth = resizeStartWidth - deltaX;
        const rawHeight = resizeStartHeight - deltaY;
        const clampedWidth = clampDimension(
          rawWidth,
          STUDY_SESSION_MODAL_SIZE_LIMITS.MIN_WIDTH,
          maxWidth
        );
        const clampedHeight = clampDimension(
          rawHeight,
          STUDY_SESSION_MODAL_SIZE_LIMITS.MIN_HEIGHT,
          maxHeight
        );
        nextWidth = clampedWidth;
        nextHeight = clampedHeight;
        nextX = dragStartWindowX + (resizeStartWidth - clampedWidth);
        nextY = dragStartWindowY + (resizeStartHeight - clampedHeight);
        break;
      }
      case "top-right": {
        const rawHeight = resizeStartHeight - deltaY;
        const clampedHeight = clampDimension(
          rawHeight,
          STUDY_SESSION_MODAL_SIZE_LIMITS.MIN_HEIGHT,
          maxHeight
        );
        nextWidth = resizeStartWidth + deltaX;
        nextHeight = clampedHeight;
        nextY = dragStartWindowY + (resizeStartHeight - clampedHeight);
        break;
      }
      case "bottom-left": {
        const rawWidth = resizeStartWidth - deltaX;
        const clampedWidth = clampDimension(
          rawWidth,
          STUDY_SESSION_MODAL_SIZE_LIMITS.MIN_WIDTH,
          maxWidth
        );
        nextWidth = clampedWidth;
        nextHeight = resizeStartHeight + deltaY;
        nextX = dragStartWindowX + (resizeStartWidth - clampedWidth);
        break;
      }
      default:
        break;
    }

    if (
      resizeHandle === "right" ||
      resizeHandle === "bottom" ||
      resizeHandle === "bottom-right" ||
      resizeHandle === "top-right"
    ) {
      nextWidth = clampDimension(
        nextWidth,
        STUDY_SESSION_MODAL_SIZE_LIMITS.MIN_WIDTH,
        maxWidth
      );
    }
    if (
      resizeHandle === "bottom" ||
      resizeHandle === "bottom-right" ||
      resizeHandle === "bottom-left" ||
      resizeHandle === "top" ||
      resizeHandle === "top-left" ||
      resizeHandle === "top-right"
    ) {
      nextHeight = clampDimension(
        nextHeight,
        STUDY_SESSION_MODAL_SIZE_LIMITS.MIN_HEIGHT,
        maxHeight
      );
    }

    applyModalGeometry({
      width: nextWidth,
      height: nextHeight,
      x: nextX,
      y: nextY,
    });
  }

  function handleDocumentPointerUp(_event: PointerEvent): void {
    const wasDragging = isDraggingWindow;
    const wasResizing = isResizing;
    if (!wasDragging && !wasResizing) {
      return;
    }
    isDraggingWindow = false;
    isResizing = false;
    resizeHandle = "";
    unbindDocumentPointerListeners();
    if (wasDragging || wasResizing) {
      void persistModalGeometry();
    }
  }

  function handleViewportResize(): void {
    if (!isWindowModal) {
      return;
    }
    applyModalGeometry({
      width: currentWidth,
      height: currentHeight,
      x: windowX,
      y: windowY,
    });
  }

  function getResizeCursor(handle: string): string {
    switch (handle) {
      case "right":
      case "left":
        return "ew-resize";
      case "top":
      case "bottom":
        return "ns-resize";
      case "top-left":
      case "bottom-right":
        return "nwse-resize";
      case "top-right":
      case "bottom-left":
        return "nesw-resize";
      default:
        return "default";
    }
  }

  onMount(() => {
    if (!isWindowModal) {
      return;
    }
    const frame = requestAnimationFrame(() => initializeWindowGeometry());
    const ownerWindow = getOwnerWindow();
    ownerWindow.addEventListener("resize", handleViewportResize);
    return () => {
      cancelAnimationFrame(frame);
      ownerWindow.removeEventListener("resize", handleViewportResize);
      unbindDocumentPointerListeners();
    };
  });

  export function pause(): void {
    containerRef?.pause?.();
  }

  export function resume(): void {
    containerRef?.resume?.();
  }
</script>

<div
  class="weave-study-session-modal-root"
  class:weave-study-session-modal-root--overlay={presentation === "overlay"}
  class:weave-study-session-modal-root--window={presentation === "modal"}
  class:weave-study-session-modal-root--pinned={isWindowModal && isPinned}
  class:weave-study-session-modal-root--celebrating={celebrationVisible}
  role="presentation"
>
  <div
    class="weave-study-session-modal-shell weave-question-bank-view-content weave-main-editor-mode"
    class:weave-study-session-modal-shell--window={presentation === "modal"}
    class:weave-study-session-modal-shell--dragging={isDraggingWindow}
    class:weave-study-session-modal-shell--resizing={isResizing}
    role="dialog"
    aria-modal={!isPinned && !celebrationVisible}
    aria-hidden={celebrationVisible ? true : undefined}
    aria-label="Question Bank Study"
    bind:this={shellEl}
    style:width={isWindowModal ? `${currentWidth}px` : undefined}
    style:height={isWindowModal ? `${currentHeight}px` : undefined}
    style:transform={isWindowModal ? `translate(${windowX}px, ${windowY}px)` : undefined}
    onpointerdown={handleWindowPointerDown}
  >
    <QuestionBankStudyContainer
      bind:this={containerRef}
      {plugin}
      {bankId}
      {bankName}
      {questions}
      {mode}
      {config}
      {resumeBehavior}
      {persistedSession}
      viewInstance={viewInstance}
      showHeaderCloseButton={showHeaderCloseButton}
      showHeaderPinButton={isWindowModal}
      isStudyModalPinned={isPinned}
      onToggleStudyModalPin={togglePinMode}
      onBack={onClose}
      onResultVisibilityChange={(visible) => {
        celebrationVisible = visible;
      }}
    />

    {#if isWindowModal}
      {#each RESIZE_HANDLES as handle (handle)}
        <div
          class="weave-study-session-modal-resize-handle weave-study-session-modal-resize-handle--{handle}"
          role="separator"
          aria-orientation={handle.includes("right") || handle.includes("left")
            ? "vertical"
            : "horizontal"}
          aria-label={translate("common.resizableModal.resize")}
          style:cursor={getResizeCursor(handle)}
          onpointerdown={(event) => handleResizePointerDown(event, handle)}
        ></div>
      {/each}
    {/if}
  </div>
</div>

<style>
  .weave-study-session-modal-root--overlay {
    position: fixed;
    inset: 0;
    z-index: var(--weave-z-modal, 1050);
    display: flex;
    align-items: stretch;
    justify-content: stretch;
    pointer-events: auto;
  }

  .weave-study-session-modal-root--window {
    position: fixed;
    inset: 0;
    z-index: var(--weave-z-modal, 1050);
    pointer-events: auto;
    background: rgba(0, 0, 0, 0.42);
    backdrop-filter: blur(2px);
  }

  .weave-study-session-modal-root--window.weave-study-session-modal-root--pinned {
    pointer-events: none;
    background: transparent;
    backdrop-filter: none;
  }

  .weave-study-session-modal-root--window.weave-study-session-modal-root--pinned
    > .weave-study-session-modal-shell {
    pointer-events: auto;
  }

  /* 结算窗已挂到 body。学习界面卸掉后，这层窗口只剩空白底板，必须撤掉。 */
  .weave-study-session-modal-root--window.weave-study-session-modal-root--celebrating,
  .weave-study-session-modal-root--overlay.weave-study-session-modal-root--celebrating {
    background: transparent;
    backdrop-filter: none;
    pointer-events: none;
  }

  .weave-study-session-modal-root--celebrating > .weave-study-session-modal-shell {
    visibility: hidden;
  }

  .weave-study-session-modal-shell {
    position: relative;
    min-height: 0;
    overflow: hidden;
    background: transparent;
  }

  .weave-study-session-modal-root--overlay .weave-study-session-modal-shell {
    width: 100%;
    height: 100%;
  }

  .weave-study-session-modal-shell--window {
    position: fixed;
    top: 0;
    left: 0;
    border-radius: var(--radius-l, 12px);
    box-shadow: var(--weave-shadow-xl, 0 16px 48px rgba(0, 0, 0, 0.35));
    border: 1px solid var(--background-modifier-border);
    background: var(--background-primary);
  }

  .weave-study-session-modal-shell--window.weave-study-session-modal-shell--dragging {
    cursor: grabbing;
  }

  .weave-study-session-modal-shell--window :global(.study-header) {
    cursor: grab;
  }

  .weave-study-session-modal-shell--window.weave-study-session-modal-shell--dragging :global(.study-header) {
    cursor: grabbing;
  }

  .weave-study-session-modal-resize-handle {
    position: absolute;
    z-index: calc(var(--weave-z-float, 100) + 40);
    background: transparent;
    pointer-events: auto;
    touch-action: none;
  }

  .weave-study-session-modal-resize-handle:hover {
    background: var(--interactive-accent);
    opacity: 0.25;
  }

  .weave-study-session-modal-resize-handle--right {
    top: 0;
    right: 0;
    width: 10px;
    height: 100%;
  }

  .weave-study-session-modal-resize-handle--bottom {
    bottom: 0;
    left: 0;
    width: 100%;
    height: 10px;
  }

  .weave-study-session-modal-resize-handle--left {
    top: 0;
    left: 0;
    width: 10px;
    height: 100%;
  }

  .weave-study-session-modal-resize-handle--top {
    top: 0;
    left: 0;
    width: 100%;
    height: 10px;
  }

  .weave-study-session-modal-resize-handle--bottom-right,
  .weave-study-session-modal-resize-handle--top-left,
  .weave-study-session-modal-resize-handle--top-right,
  .weave-study-session-modal-resize-handle--bottom-left {
    width: 18px;
    height: 18px;
  }

  .weave-study-session-modal-resize-handle--bottom-right {
    right: 0;
    bottom: 0;
  }

  .weave-study-session-modal-resize-handle--top-left {
    top: 0;
    left: 0;
  }

  .weave-study-session-modal-resize-handle--top-right {
    top: 0;
    right: 0;
  }

  .weave-study-session-modal-resize-handle--bottom-left {
    bottom: 0;
    left: 0;
  }

  /* 窗口模态：外层已有 backdrop，内层 overlay 透明，避免双层全屏遮罩 */
  .weave-study-session-modal-shell--window :global(.question-bank-study-interface-overlay) {
    position: absolute;
    inset: 0;
    background: transparent;
    backdrop-filter: none;
    padding: 0;
    align-items: stretch;
    justify-content: stretch;
    z-index: auto;
    pointer-events: auto;
  }

  .weave-study-session-modal-shell--window :global(.question-bank-study-interface-content) {
    width: 100%;
    height: 100%;
    max-width: none;
    border-radius: inherit;
    box-shadow: none;
    border: none;
  }

  .weave-study-session-modal-shell :global(.question-bank-study-container) {
    height: 100%;
  }
</style>
