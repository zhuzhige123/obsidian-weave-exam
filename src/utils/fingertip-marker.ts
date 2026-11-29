/**
 * Study-UI helpers for `::fingertip::TERM::` vocabulary markers.
 * Expands markers into lazy-loaded dictionary widgets when fingertip-translation is available.
 */

export const FINGERTIP_MARKER_REGEX = /::fingertip::([^:\n]+)::/gi;
export const FINGERTIP_WIDGET_ATTR = "data-weave-fingertip-term";
export const FINGERTIP_WIDGET_CLASS = "weave-fingertip-widget";
export const FINGERTIP_PLUGIN_ID = "fingertip-translation";

const SPEAKER_PATH =
	"M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z";

type DomCreatable = HTMLElement & {
	empty?: () => void;
	createEl?: <K extends keyof HTMLElementTagNameMap>(
		tag: K,
		o?: string | DomElementInfo,
		callback?: (el: HTMLElementTagNameMap[K]) => void
	) => HTMLElementTagNameMap[K];
	createDiv?: (
		o?: string | DomElementInfo,
		callback?: (el: HTMLDivElement) => void
	) => HTMLDivElement;
	createSpan?: (
		o?: string | DomElementInfo,
		callback?: (el: HTMLSpanElement) => void
	) => HTMLSpanElement;
};

interface DomElementInfo {
	cls?: string | string[];
	text?: string;
	attr?: Record<string, string | number | boolean | null | undefined>;
	title?: string;
}

export interface FingertipLookupAPI {
	getInfo?: () => {
		capabilities?: { lookup?: boolean; speak?: boolean };
	};
	getPlaybackPrefs?: () => {
		autoPlayTTS?: boolean;
		accent?: "us" | "uk";
		ttsService?: "youdao" | "browser";
		translationService?: string;
		showPhonetic?: boolean;
		phoneticMode?: "single" | "both";
		showCategory?: boolean;
	};
	lookup?: (term: string) => Promise<{
		ok: boolean;
		term: string;
		translation: string;
		meanings?: Array<{ pos: string; def: string }>;
		phonetics?: { us?: string; uk?: string };
		categories?: string[];
		error?: string;
	}>;
	/** accent 省略时由 fingertip 使用其「发音口音」设置 */
	speak?: (term: string, options?: { accent?: "us" | "uk" }) => void;
	shouldAutoPlay?: () => boolean;
}

function escapeHtml(raw: string): string {
	return String(raw || "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

function clearElement(el: HTMLElement): void {
	const host = el as DomCreatable;
	if (typeof host.empty === "function") {
		host.empty();
		return;
	}
	el.replaceChildren();
}

function appendEl<K extends keyof HTMLElementTagNameMap>(
	parent: HTMLElement,
	tag: K,
	options?: DomElementInfo
): HTMLElementTagNameMap[K] {
	const host = parent as DomCreatable;
	if (typeof host.createEl === "function") {
		return host.createEl(tag, options);
	}

	const el = parent.ownerDocument.createElement(tag);
	if (options?.cls) {
		el.className = Array.isArray(options.cls) ? options.cls.join(" ") : options.cls;
	}
	if (options?.text != null) {
		el.textContent = options.text;
	}
	if (options?.title) {
		el.title = options.title;
	}
	if (options?.attr) {
		for (const [key, value] of Object.entries(options.attr)) {
			if (value == null) continue;
			el.setAttribute(key, String(value));
		}
	}
	parent.appendChild(el);
	return el;
}

function appendDiv(parent: HTMLElement, options?: DomElementInfo): HTMLDivElement {
	const host = parent as DomCreatable;
	if (typeof host.createDiv === "function") {
		return host.createDiv(options);
	}
	return appendEl(parent, "div", options);
}

function appendSpan(parent: HTMLElement, options?: DomElementInfo): HTMLSpanElement {
	const host = parent as DomCreatable;
	if (typeof host.createSpan === "function") {
		return host.createSpan(options);
	}
	return appendEl(parent, "span", options);
}

export function speakFingertipTerm(
	api: FingertipLookupAPI | null,
	term: string,
	accent?: "us" | "uk"
): void {
	const cleaned = String(term || "").trim();
	if (!cleaned) {
		return;
	}
	// 无 fingertip API 时不本地发音，避免宿主在插件关闭后仍“污染”发音能力
	if (typeof api?.speak !== "function") {
		return;
	}
	if (accent) {
		api.speak(cleaned, { accent });
	} else {
		api.speak(cleaned);
	}
}

function appendSpeakerButton(
	parent: HTMLElement,
	term: string,
	accent: "us" | "uk"
): HTMLButtonElement {
	const label = accent === "us" ? "播放美式发音" : "播放英式发音";
	const button = appendEl(parent, "button", {
		cls: "weave-fingertip-widget__speak clickable-icon",
		attr: {
			type: "button",
			"data-weave-fingertip-speak": accent,
			"data-weave-fingertip-speak-term": term,
			"aria-label": label,
			title: label,
		},
	});

	const doc = parent.ownerDocument;
	const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
	svg.setAttribute("viewBox", "0 0 24 24");
	svg.setAttribute("width", "14");
	svg.setAttribute("height", "14");
	svg.setAttribute("fill", "currentColor");
	svg.setAttribute("aria-hidden", "true");
	const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
	path.setAttribute("d", SPEAKER_PATH);
	svg.appendChild(path);
	button.appendChild(svg);
	return button;
}

function appendPhoneticItem(
	parent: HTMLElement,
	term: string,
	accent: "us" | "uk",
	ipa: string | undefined
): HTMLSpanElement {
	const item = appendSpan(parent, { cls: "weave-fingertip-widget__phonetic-item" });
	appendSpan(item, {
		cls: "weave-fingertip-widget__accent",
		text: accent === "us" ? "美" : "英",
	});
	if (ipa) {
		appendSpan(item, { cls: "weave-fingertip-widget__ipa", text: ipa });
	}
	appendSpeakerButton(item, term, accent);
	return item;
}

export function replaceFingertipMarkers(content: string): string {
	if (!content || !content.includes("::fingertip::")) {
		return content;
	}
	return content.replace(FINGERTIP_MARKER_REGEX, (_full, termRaw: string) => {
		const term = String(termRaw || "").trim();
		if (!term) {
			return "";
		}
		return `<div class="${FINGERTIP_WIDGET_CLASS}" ${FINGERTIP_WIDGET_ATTR}="${escapeHtml(term)}" data-weave-fingertip-state="pending"><span class="weave-fingertip-widget__term">${escapeHtml(term)}</span><span class="weave-fingertip-widget__status">词典加载中…</span></div>`;
	});
}

export type FingertipAppLike = {
	plugins?: {
		getPlugin?: (id: string) => unknown;
		plugins?: Record<string, unknown>;
	};
};

function asFingertipAppLike(app: unknown): FingertipAppLike {
	return (app ?? {}) as FingertipAppLike;
}

export function resolveFingertipLookupAPI(app: unknown): FingertipLookupAPI | null {
	const plugins = asFingertipAppLike(app).plugins;
	const fromGet =
		typeof plugins?.getPlugin === "function"
			? plugins.getPlugin(FINGERTIP_PLUGIN_ID)
			: undefined;
	const fromMap = plugins?.plugins?.[FINGERTIP_PLUGIN_ID];
	const plugin = (fromGet || fromMap) as
		| { getOfficialAPI?: () => FingertipLookupAPI | null | undefined }
		| undefined;
	if (!plugin || typeof plugin.getOfficialAPI !== "function") {
		return null;
	}
	const api = plugin.getOfficialAPI();
	if (!api || typeof api.lookup !== "function") {
		return null;
	}
	if (api.getInfo?.()?.capabilities?.lookup === false) {
		return null;
	}
	return api;
}

function renderOfflineWidget(widget: HTMLElement, term: string): void {
	clearElement(widget);
	const head = appendDiv(widget, { cls: "weave-fingertip-widget__head" });
	appendEl(head, "strong", { text: term });
	appendDiv(widget, {
		cls: "weave-fingertip-widget__hint",
		text: "安装并启用 Fingertip Translation 后可在线展开词典与发音",
	});
}

function renderErrorWidget(widget: HTMLElement, term: string, message: string): void {
	clearElement(widget);
	const head = appendDiv(widget, { cls: "weave-fingertip-widget__head" });
	appendEl(head, "strong", { text: term });
	appendDiv(widget, { cls: "weave-fingertip-widget__error", text: message });
}

function renderLookupWidget(
	widget: HTMLElement,
	term: string,
	result: NonNullable<Awaited<ReturnType<NonNullable<FingertipLookupAPI["lookup"]>>>>,
	prefs?: NonNullable<ReturnType<NonNullable<FingertipLookupAPI["getPlaybackPrefs"]>>>
): void {
	clearElement(widget);

	const head = appendDiv(widget, { cls: "weave-fingertip-widget__head" });
	appendEl(head, "strong", { text: term });

	const showPhonetic = prefs?.showPhonetic !== false;
	const phoneticMode = prefs?.phoneticMode === "single" ? "single" : "both";
	const preferred = prefs?.accent === "uk" ? "uk" : "us";
	const showCategory = prefs?.showCategory !== false;
	const phonetic = appendSpan(head, { cls: "weave-fingertip-widget__phonetic" });

	if (showPhonetic) {
		const hasUs = Boolean(result.phonetics?.us);
		const hasUk = Boolean(result.phonetics?.uk);
		if (phoneticMode === "single") {
			const ipa =
				preferred === "uk"
					? result.phonetics?.uk || result.phonetics?.us
					: result.phonetics?.us || result.phonetics?.uk;
			appendPhoneticItem(phonetic, term, preferred, ipa);
		} else if (hasUs || hasUk) {
			if (hasUs) {
				appendPhoneticItem(phonetic, term, "us", result.phonetics?.us);
			}
			if (hasUk) {
				appendPhoneticItem(phonetic, term, "uk", result.phonetics?.uk);
			}
		} else {
			appendPhoneticItem(phonetic, term, "us", undefined);
			appendPhoneticItem(phonetic, term, "uk", undefined);
		}
	} else {
		// 不显示音标时仍保留优先口音的发音按钮
		appendPhoneticItem(phonetic, term, preferred, undefined);
	}

	if (showCategory && result.categories && result.categories.length > 0) {
		const categories = appendDiv(widget, { cls: "weave-fingertip-widget__categories" });
		for (const category of result.categories) {
			appendSpan(categories, {
				cls: "weave-fingertip-widget__tag",
				text: category,
			});
		}
	}

	if (result.meanings && result.meanings.length > 0) {
		for (const meaning of result.meanings.slice(0, 8)) {
			const sense = appendDiv(widget, { cls: "weave-fingertip-widget__sense" });
			if (meaning.pos) {
				appendSpan(sense, {
					cls: "weave-fingertip-widget__pos",
					text: meaning.pos,
				});
				sense.appendChild(sense.ownerDocument.createTextNode(" "));
			}
			sense.appendChild(sense.ownerDocument.createTextNode(meaning.def));
		}
	} else if (result.translation) {
		appendDiv(widget, {
			cls: "weave-fingertip-widget__sense",
			text: result.translation,
		});
	} else if (result.error) {
		appendDiv(widget, {
			cls: "weave-fingertip-widget__error",
			text: result.error,
		});
	}
}

function isWidgetVisible(widget: HTMLElement): boolean {
	// 背面答案区在 showAnswer 前为 display:none（行内样式）。
	// 不用 getClientRects：jsdom 常返回空，且仅检查布局在切卡闪烁期也不稳。
	let el: HTMLElement | null = widget;
	while (el) {
		if (el.hidden) {
			return false;
		}
		const inlineDisplay = el.style?.display;
		if (inlineDisplay === "none") {
			return false;
		}
		const inlineVisibility = el.style?.visibility;
		if (inlineVisibility === "hidden") {
			return false;
		}
		el = el.parentElement;
	}
	return true;
}

function maybeAutoPlayWidget(
	widget: HTMLElement,
	api: FingertipLookupAPI | null,
	term: string
): void {
	if (!api?.shouldAutoPlay?.()) {
		return;
	}
	if (widget.getAttribute("data-weave-fingertip-autoplayed") === "1") {
		return;
	}
	if (widget.getAttribute("data-weave-fingertip-state") !== "ready") {
		return;
	}
	if (!isWidgetVisible(widget)) {
		return;
	}
	widget.setAttribute("data-weave-fingertip-autoplayed", "1");
	// 不传 accent → fingertip 使用其「发音口音」设置（英/美）
	speakFingertipTerm(api, term);
}

/**
 * 在答案区变为可见后调用：只对当前可见且尚未自动播过的词卡发音。
 * 切卡时背面已预渲染但隐藏，故不能在 mount 完成时无条件自动播。
 */
export function autoPlayVisibleFingertipWidgets(
	container: HTMLElement,
	app: unknown
): number {
	const api = resolveFingertipLookupAPI(app);
	if (!api?.shouldAutoPlay?.()) {
		return 0;
	}
	const widgets = Array.from(
		container.querySelectorAll<HTMLElement>(
			`.${FINGERTIP_WIDGET_CLASS}[${FINGERTIP_WIDGET_ATTR}]`
		)
	);
	let played = 0;
	for (const widget of widgets) {
		const term = widget.getAttribute(FINGERTIP_WIDGET_ATTR)?.trim() || "";
		const before = widget.getAttribute("data-weave-fingertip-autoplayed");
		maybeAutoPlayWidget(widget, api, term);
		if (
			before !== "1" &&
			widget.getAttribute("data-weave-fingertip-autoplayed") === "1"
		) {
			played += 1;
		}
	}
	return played;
}

function wireSpeakButtons(
	widget: HTMLElement,
	api: FingertipLookupAPI | null,
	term: string
): void {
	const buttons = widget.querySelectorAll<HTMLButtonElement>(
		"button[data-weave-fingertip-speak]"
	);
	for (const button of Array.from(buttons)) {
		button.onclick = (event) => {
			event.preventDefault();
			event.stopPropagation();
			const accentAttr = button.getAttribute("data-weave-fingertip-speak");
			const accent: "us" | "uk" = accentAttr === "uk" ? "uk" : "us";
			const speakTerm =
				button.getAttribute("data-weave-fingertip-speak-term")?.trim() || term;
			speakFingertipTerm(api, speakTerm, accent);
		};
	}
}

/**
 * Fill pending fingertip widgets. Safe to call repeatedly; already-filled widgets are skipped.
 * 词典可提前加载；自动发音仅在控件可见时触发（对齐「显示答案后」）。
 */
export async function mountFingertipWidgets(
	container: HTMLElement,
	app: unknown
): Promise<number> {
	const widgets = Array.from(
		container.querySelectorAll<HTMLElement>(
			`.${FINGERTIP_WIDGET_CLASS}[${FINGERTIP_WIDGET_ATTR}]`
		)
	);
	if (widgets.length === 0) {
		return 0;
	}

	const api = resolveFingertipLookupAPI(app);
	let filled = 0;

	for (const widget of widgets) {
		if (widget.getAttribute("data-weave-fingertip-state") === "ready") {
			continue;
		}
		const term = widget.getAttribute(FINGERTIP_WIDGET_ATTR)?.trim() || "";
		if (!term) {
			continue;
		}

		if (!api) {
			widget.setAttribute("data-weave-fingertip-state", "offline");
			renderOfflineWidget(widget, term);
			filled += 1;
			continue;
		}

		widget.setAttribute("data-weave-fingertip-state", "loading");
		try {
			const result = await api.lookup!(term);
			widget.setAttribute(
				"data-weave-fingertip-state",
				result.ok ? "ready" : "error"
			);
			renderLookupWidget(widget, term, result, api.getPlaybackPrefs?.());
			wireSpeakButtons(widget, api, term);
			if (result.ok) {
				maybeAutoPlayWidget(widget, api, term);
			}
			filled += 1;
		} catch (error) {
			widget.setAttribute("data-weave-fingertip-state", "error");
			const message = error instanceof Error ? error.message : String(error);
			renderErrorWidget(widget, term, message);
			filled += 1;
		}
	}

	return filled;
}
