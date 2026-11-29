import { App, PluginSettingTab } from "obsidian";
import { mount, unmount, type Component as SvelteComponent } from "svelte";
import type WeaveExamPlugin from "../main";

export class WeaveExamSettingTab extends PluginSettingTab {
	plugin: WeaveExamPlugin;
	private svelteRoot: ReturnType<typeof mount> | null = null;
	private renderGeneration = 0;

	constructor(app: App, plugin: WeaveExamPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	/**
	 * Obsidian 1.13+：返回空数组，继续走自定义 display() Svelte 面板。
	 */
	getSettingDefinitions() {
		return [];
	}

	display(): void {
		void this.renderPanelInto(this.containerEl);
	}

	hide(): void {
		this.unmountPanel();
		this.containerEl.empty();
	}

	private unmountPanel(): void {
		if (!this.svelteRoot) {
			return;
		}
		void unmount(this.svelteRoot);
		this.svelteRoot = null;
	}

	private async renderPanelInto(containerEl: HTMLElement): Promise<void> {
		const generation = ++this.renderGeneration;
		this.unmountPanel();
		containerEl.empty();

		try {
			const { default: Component } = await import(
				"../components/settings/ExamSettingsPanel.svelte"
			);
			if (generation !== this.renderGeneration) {
				return;
			}
			this.svelteRoot = mount(Component as SvelteComponent, {
				target: containerEl,
				props: {
					plugin: this.plugin,
				},
			});
		} catch (error) {
			console.error("[WeaveExam] failed to mount settings panel:", error);
			if (generation !== this.renderGeneration) {
				return;
			}
			containerEl.createEl("p", {
				cls: "setting-item-description",
				text:
					error instanceof Error
						? `设置页加载失败：${error.message}`
						: "设置页加载失败。",
			});
		}
	}
}
