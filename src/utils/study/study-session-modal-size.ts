export interface StudySessionModalSizeState {
	width: number;
	height: number;
	x?: number;
	y?: number;
	pinned?: boolean;
}

export const STUDY_SESSION_MODAL_SIZE_DEFAULTS: StudySessionModalSizeState = {
	width: 920,
	height: 760,
};

export const STUDY_SESSION_MODAL_SIZE_LIMITS = {
	MIN_WIDTH: 560,
	MIN_HEIGHT: 420,
	MAX_WIDTH: 1400,
	MAX_HEIGHT: 900,
	RESIZE_HANDLE_SIZE: 8,
	VIEWPORT_MARGIN: 12,
} as const;

export function normalizeStudySessionModalSizeState(
	value: unknown
): StudySessionModalSizeState {
	if (!value || typeof value !== "object") {
		return { ...STUDY_SESSION_MODAL_SIZE_DEFAULTS };
	}

	const record = value as Record<string, unknown>;
	const width =
		typeof record.width === "number" && Number.isFinite(record.width) && record.width > 0
			? record.width
			: STUDY_SESSION_MODAL_SIZE_DEFAULTS.width;
	const height =
		typeof record.height === "number" && Number.isFinite(record.height) && record.height > 0
			? record.height
			: STUDY_SESSION_MODAL_SIZE_DEFAULTS.height;

	const normalized: StudySessionModalSizeState = { width, height };

	if (typeof record.x === "number" && Number.isFinite(record.x)) {
		normalized.x = record.x;
	}
	if (typeof record.y === "number" && Number.isFinite(record.y)) {
		normalized.y = record.y;
	}
	if (typeof record.pinned === "boolean") {
		normalized.pinned = record.pinned;
	}

	return clampStudySessionModalSizeState(normalized);
}

export function clampStudySessionModalSizeState(
	state: StudySessionModalSizeState,
	viewportWidth = typeof window !== "undefined" ? window.innerWidth : 1920,
	viewportHeight = typeof window !== "undefined" ? window.innerHeight : 1080
): StudySessionModalSizeState {
	const margin = STUDY_SESSION_MODAL_SIZE_LIMITS.VIEWPORT_MARGIN;
	const maxWidth = Math.min(
		STUDY_SESSION_MODAL_SIZE_LIMITS.MAX_WIDTH,
		Math.max(STUDY_SESSION_MODAL_SIZE_LIMITS.MIN_WIDTH, viewportWidth - margin * 2)
	);
	const maxHeight = Math.min(
		STUDY_SESSION_MODAL_SIZE_LIMITS.MAX_HEIGHT,
		Math.max(STUDY_SESSION_MODAL_SIZE_LIMITS.MIN_HEIGHT, viewportHeight - margin * 2)
	);

	const width = Math.min(
		maxWidth,
		Math.max(STUDY_SESSION_MODAL_SIZE_LIMITS.MIN_WIDTH, state.width)
	);
	const height = Math.min(
		maxHeight,
		Math.max(STUDY_SESSION_MODAL_SIZE_LIMITS.MIN_HEIGHT, state.height)
	);

	let x = state.x;
	let y = state.y;
	if (typeof x === "number" && typeof y === "number") {
		const maxX = Math.max(margin, viewportWidth - width - margin);
		const maxY = Math.max(margin, viewportHeight - height - margin);
		x = Math.min(Math.max(margin, x), maxX);
		y = Math.min(Math.max(margin, y), maxY);
	}

	return {
		width,
		height,
		...(typeof x === "number" ? { x } : {}),
		...(typeof y === "number" ? { y } : {}),
		...(typeof state.pinned === "boolean" ? { pinned: state.pinned } : {}),
	};
}

export function resolveStudySessionModalCenterPosition(
	width: number,
	height: number,
	viewportWidth: number,
	viewportHeight: number
): { x: number; y: number } {
	const margin = STUDY_SESSION_MODAL_SIZE_LIMITS.VIEWPORT_MARGIN;
	return {
		x: Math.max(margin, (viewportWidth - width) / 2),
		y: Math.max(margin, (viewportHeight - height) / 2),
	};
}
