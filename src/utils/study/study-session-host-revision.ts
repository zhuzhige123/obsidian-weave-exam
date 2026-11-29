type Listener = () => void;

const listeners = new Set<Listener>();

/** 学习/考试会话宿主（标签页或浮层）发生变化时通知 UI 刷新当前展示方式。 */
export function notifyStudySessionHostChanged(): void {
	for (const listener of listeners) {
		listener();
	}
}

export function onStudySessionHostChanged(listener: Listener): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** 订阅 workspace 与宿主变更，用于刷新 activeSessionDisplayMode。 */
export function registerStudySessionHostDisplayModeSync(
	app: import("obsidian").App,
	onBump: () => void
): () => void {
	const bump = onBump;
	const unsubHost = onStudySessionHostChanged(bump);
	const layoutRef = app.workspace.on("layout-change", bump);
	const leafRef = app.workspace.on("active-leaf-change", bump);
	return () => {
		unsubHost();
		app.workspace.offref(layoutRef);
		app.workspace.offref(leafRef);
	};
}
