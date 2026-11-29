/**
 * 解析可挂载的 document.body（兼容 popout / 暂时无 body 的文档）。
 * `activeDocument` 是 Obsidian 运行时全局（见 obsidian.d.ts `declare global`），不是模块导出。
 */
function resolvePortalBody(node: HTMLElement): HTMLElement | null {
	const candidates: Array<Document | null | undefined> = [
		node.ownerDocument,
		typeof activeDocument !== "undefined" ? activeDocument : undefined,
	];

	for (const doc of candidates) {
		if (doc?.body) {
			return doc.body;
		}
	}

	return null;
}

/**
 * 将节点挂到 document.body，避免被祖先 overflow / transform 裁切。
 * 用于弹层、编辑模态等需要突破局部容器的 UI。
 */
export function portalToBody(node: HTMLElement): { destroy: () => void } {
	const body = resolvePortalBody(node);
	if (!body) {
		return {
			destroy() {},
		};
	}

	body.appendChild(node);

	return {
		destroy() {
			if (node.parentNode === body) {
				body.removeChild(node);
			}
		},
	};
}
