<script lang="ts">
  /**
   * 全屏彩纸雨（Canvas）
   * - 默认挂到 document.body，覆盖整个 Obsidian 窗口
   * - 父级已是全屏 portal（如成就弹窗遮罩）时设 attachToBody={false}，卡片叠在礼花之上
   */

  import { onMount } from 'svelte';
  import { portalToBody } from '../../utils/dom-portal';
  import {
    CONFETTI_RAIN_SETTLEMENT_DEFAULTS,
    drawConfettiRain,
    spawnConfettiRain,
    stepConfettiRain,
    type ConfettiRainParticle,
    type ConfettiRainTheme,
  } from '../../utils/celebration/confetti-rain-engine';
  import { isDarkTheme } from '../../utils/ui-helpers';

  interface Props {
    particleCount?: number;
    /** 最长播放秒数；粒子提前落完会提前停止 */
    duration?: number;
    /** 是否挂到 body 全屏；父级已是全屏遮罩时传 false */
    attachToBody?: boolean;
  }

  let {
    particleCount = CONFETTI_RAIN_SETTLEMENT_DEFAULTS.particleCount,
    duration = CONFETTI_RAIN_SETTLEMENT_DEFAULTS.durationSec,
    attachToBody = true,
  }: Props = $props();

  let layerEl = $state<HTMLDivElement | null>(null);
  let canvasEl = $state<HTMLCanvasElement | null>(null);

  function resolveTheme(): ConfettiRainTheme {
    return isDarkTheme() ? 'dark' : 'light';
  }

  function optionalPortalToBody(node: HTMLElement, enabled: boolean) {
    let portal: { destroy: () => void } | null = null;

    if (enabled) {
      portal = portalToBody(node);
    }

    return {
      update(nextEnabled: boolean) {
        if (nextEnabled && !portal) {
          portal = portalToBody(node);
          return;
        }
        if (!nextEnabled && portal) {
          portal.destroy();
          portal = null;
        }
      },
      destroy() {
        portal?.destroy();
        portal = null;
      },
    };
  }

  onMount(() => {
    const canvas = canvasEl;
    const layer = layerEl;
    if (!canvas || !layer) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let particles: ConfettiRainParticle[] = [];
    let raf = 0;
    let lastTs = 0;
    let stopped = false;
    const theme = resolveTheme();
    const hardStopAt = performance.now() + Math.max(0.6, duration) * 1000;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      // 挂到 body 时用视口尺寸；嵌在全屏遮罩内时优先用层尺寸，并回退到视口
      const w = attachToBody
        ? Math.max(1, window.innerWidth)
        : Math.max(1, layer.clientWidth || window.innerWidth || 1);
      const h = attachToBody
        ? Math.max(1, window.innerHeight)
        : Math.max(1, layer.clientHeight || window.innerHeight || 1);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.setCssProps({
        width: `${w}px`,
        height: `${h}px`,
      });
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w, h };
    };

    const { w, h } = resize();
    const count =
      Math.max(40, Math.min(220, Math.floor(particleCount))) *
      (Math.min(w, 1200) / 1200);
    particles = spawnConfettiRain({
      width: w,
      height: h,
      count: Math.max(36, Math.round(count)),
      theme,
    });

    const tick = (ts: number) => {
      if (stopped) return;
      const dtScale = lastTs ? Math.min(3, (ts - lastTs) / 16.67) : 1;
      lastTs = ts;

      const size = resize();
      ctx.clearRect(0, 0, size.w, size.h);

      const alive = stepConfettiRain(particles, dtScale);
      drawConfettiRain(ctx, particles, theme);

      if (!alive || ts >= hardStopAt) {
        ctx.clearRect(0, 0, size.w, size.h);
        raf = 0;
        return;
      }
      raf = requestAnimationFrame(tick);
    };

    const onResize = () => {
      resize();
    };

    window.addEventListener('resize', onResize);
    // 父级遮罩可能稍后才 portal 到 body，下一帧再量一次尺寸
    const layoutRaf = requestAnimationFrame(() => {
      resize();
    });
    raf = requestAnimationFrame(tick);

    return () => {
      stopped = true;
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(layoutRaf);
      if (raf) cancelAnimationFrame(raf);
    };
  });
</script>

<div
  class="confetti-layer"
  class:is-portaled={attachToBody}
  bind:this={layerEl}
  use:optionalPortalToBody={attachToBody}
  aria-hidden="true"
>
  <canvas class="confetti-canvas" bind:this={canvasEl}></canvas>
</div>

<style>
  .confetti-layer {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    pointer-events: none;
    z-index: 0;
  }

  .confetti-layer.is-portaled {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100vh;
    /* 略高于结算遮罩，低于遮罩内结算卡片的视觉层级依赖 pointer-events:none */
    z-index: calc(var(--weave-z-top, 10000) + 1);
  }

  .confetti-canvas {
    display: block;
    width: 100%;
    height: 100%;
  }

  @media (prefers-reduced-motion: reduce) {
    .confetti-layer {
      display: none;
    }
  }
</style>
