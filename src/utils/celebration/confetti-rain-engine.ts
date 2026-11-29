/**
 * 结算恭喜 · 彩纸雨粒子引擎（纯逻辑，便于单测）
 *
 * 设计目标：矩形彩纸旋转下落 + 轻微横向摇摆，短时热闹、不挡阅读。
 * 明暗主题分色：浅色模式用更饱和、偏深的色；暗色模式用柔和浅色。
 */

export type ConfettiRainTheme = "light" | "dark";

/** 暗色主题：浅柔色板，避免过亮刺眼 */
export const CONFETTI_RAIN_COLORS_DARK = [
	"#ffc2d1",
	"#ffd0b0",
	"#ffe9b5",
	"#c6f0d4",
	"#b8e7ff",
	"#d9ccff",
	"#ffd0e4",
	"#c8f5e6",
	"#fff1c4",
	"#c9dbff",
] as const;

/** 浅色主题：更饱和、略深，保证在亮底上可读 */
export const CONFETTI_RAIN_COLORS_LIGHT = [
	"#e85d7a",
	"#e8924a",
	"#d9a82e",
	"#2fad6e",
	"#2f94c9",
	"#7b63d4",
	"#d95a93",
	"#2aa88a",
	"#c9921c",
	"#3f75d0",
] as const;

/** @deprecated 请用 resolveConfettiRainColors；默认等同暗色柔和板 */
export const CONFETTI_RAIN_COLORS = CONFETTI_RAIN_COLORS_DARK;

export interface ConfettiRainParticle {
	x: number;
	y: number;
	vx: number;
	vy: number;
	/** 角速度（弧度/帧，约 60fps 基准） */
	spin: number;
	rot: number;
	w: number;
	h: number;
	color: string;
	life: number;
	decay: number;
	/** 摇摆相位 */
	phase: number;
}

export interface ConfettiRainSpawnOptions {
	width: number;
	height: number;
	count: number;
	/** 明暗主题；默认 dark（柔和浅色） */
	theme?: ConfettiRainTheme;
	/** 0–1，用于可复现测试；不传则用 Math.random */
	random?: () => number;
}

export interface ConfettiRainDefaults {
	/** 建议粒子数（桌面） */
	particleCount: number;
	/** 主动画时长（秒），对应组件 duration */
	durationSec: number;
}

/** 结算弹窗推荐参数：够热闹、约 2.8s 内基本落完 */
export const CONFETTI_RAIN_SETTLEMENT_DEFAULTS: ConfettiRainDefaults = {
	particleCount: 110,
	durationSec: 2.8,
};

export function resolveConfettiRainColors(theme: ConfettiRainTheme = "dark"): readonly string[] {
	return theme === "light" ? CONFETTI_RAIN_COLORS_LIGHT : CONFETTI_RAIN_COLORS_DARK;
}

/** 浅色模式略提高不透明度，保证对比；暗色略透以免抢正文 */
export function resolveConfettiRainOpacity(theme: ConfettiRainTheme = "dark"): number {
	return theme === "light" ? 0.92 : 0.78;
}

function rand(random: () => number): number {
	return random();
}

/**
 * 在视口上方生成一批下落彩纸。
 */
export function spawnConfettiRain(options: ConfettiRainSpawnOptions): ConfettiRainParticle[] {
	const { width, height, count, theme = "dark" } = options;
	const random = options.random ?? Math.random;
	const colors = resolveConfettiRainColors(theme);
	const safeW = Math.max(1, width);
	const safeH = Math.max(1, height);
	const n = Math.max(0, Math.floor(count));
	const particles: ConfettiRainParticle[] = [];

	for (let i = 0; i < n; i++) {
		const w = 4 + rand(random) * 7;
		const h = 7 + rand(random) * 10;
		particles.push({
			x: rand(random) * safeW,
			y: -20 - rand(random) * safeH * 0.4,
			vx: (rand(random) - 0.5) * 1.6,
			vy: 1.6 + rand(random) * 3.0,
			spin: (rand(random) - 0.5) * 0.22,
			rot: rand(random) * Math.PI * 2,
			w,
			h,
			color: colors[i % colors.length],
			life: 1,
			decay: 0.0045 + rand(random) * 0.0055,
			phase: rand(random) * Math.PI * 2,
		});
	}

	return particles;
}

/**
 * 推进一帧。dtScale≈1 表示按 ~60fps；传入实际帧间隔/16.67 可自适应刷新率。
 * @returns 是否仍有存活粒子
 */
export function stepConfettiRain(particles: ConfettiRainParticle[], dtScale = 1): boolean {
	const scale = Number.isFinite(dtScale) && dtScale > 0 ? Math.min(dtScale, 3) : 1;
	let alive = false;

	for (const p of particles) {
		if (p.life <= 0) continue;
		alive = true;
		p.x += (p.vx + Math.sin(p.y * 0.03 + p.phase) * 0.85) * scale;
		p.y += p.vy * scale;
		p.vy += 0.02 * scale;
		p.rot += p.spin * scale;
		p.life -= p.decay * scale;
	}

	return alive;
}

/**
 * 绘制一帧（调用方负责 clearRect / 合成模式）。
 */
export function drawConfettiRain(
	ctx: CanvasRenderingContext2D,
	particles: readonly ConfettiRainParticle[],
	theme: ConfettiRainTheme = "dark"
): void {
	const opacityScale = resolveConfettiRainOpacity(theme);
	for (const p of particles) {
		if (p.life <= 0) continue;
		ctx.save();
		ctx.globalAlpha = Math.max(0, Math.min(1, p.life)) * opacityScale;
		ctx.translate(p.x, p.y);
		ctx.rotate(p.rot);
		ctx.fillStyle = p.color;
		ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
		ctx.restore();
	}
}
