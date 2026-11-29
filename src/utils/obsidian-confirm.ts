import { App, Modal } from "obsidian";
import { yieldToMainThread } from "./yield-to-main";

export interface ConfirmOptions {
	title?: string;
	confirmText?: string;
	cancelText?: string;
	confirmClass?: string;
}

/**
 * Menu / 右键菜单的 onClick 与宿主「点外部关闭」收尾在同一轮指针事件里。
 * 若在 onClick 里同步 modal.open()，新挂上的 .modal-bg 会吃到同一次点击而被立刻关掉，
 * 表现为确认框偶发/高概率「没弹出来」（Promise 以取消结束）。
 * 必须等到当前指针周期结束（macrotask）；queueMicrotask 仍落在同一次点击里，不够。
 * 与 scheduleEditableFormalDeckMenuReopen 同一类生命周期问题。
 */
function openModalAfterHostPointerCycle(modal: Modal, afterOpen?: () => void): void {
	void yieldToMainThread(0).then(() => {
		modal.open();
		afterOpen?.();
	});
}

export function showObsidianConfirm(
	app: App,
	message: string,
	options: ConfirmOptions = {}
): Promise<boolean> {
	const {
		title = "确认",
		confirmText = "确认",
		cancelText = "取消",
		confirmClass = "mod-warning",
	} = options;

	return new Promise((resolve) => {
		const modal = new Modal(app);
		modal.titleEl.setText(title);

		const messageEl = modal.contentEl.createDiv({ cls: "obsidian-confirm-message" });
		message.split("\n").forEach((line) => {
			if (line.trim()) {
				messageEl.createEl("p", { text: line });
			}
		});

		const buttonContainer = modal.contentEl.createDiv({ cls: "obsidian-confirm-buttons" });

		let confirmed = false;

		const cancelButton = buttonContainer.createEl("button", { text: cancelText });
		cancelButton.onclick = () => modal.close();

		const confirmButton = buttonContainer.createEl("button", {
			text: confirmText,
			cls: confirmClass,
		});
		confirmButton.onclick = () => {
			confirmed = true;
			modal.close();
		};

		modal.onClose = () => resolve(confirmed);
		openModalAfterHostPointerCycle(modal);
	});
}

export function showDeleteConfirm(
	app: App,
	itemName: string,
	customMessage?: string
): Promise<boolean> {
	const message = customMessage || `确定要删除 "${itemName}" 吗？`;
	return showObsidianConfirm(app, message, {
		title: "确认删除",
		confirmText: "删除",
		confirmClass: "mod-warning",
	});
}

export function showDangerConfirm(app: App, message: string, title = "警告"): Promise<boolean> {
	return showObsidianConfirm(app, message, {
		title,
		confirmText: "确认",
		confirmClass: "mod-warning",
	});
}

export interface ChoiceOption<T extends string> {
	value: T;
	text: string;
	description?: string;
	className?: string;
}

export interface ChoiceDialogOptions<T extends string> {
	title?: string;
	choices: ChoiceOption<T>[];
	cancelText?: string;
	layout?: "vertical" | "horizontal";
}

export interface InputOptions {
	title?: string;
	placeholder?: string;
	confirmText?: string;
	cancelText?: string;
}

export function showObsidianChoice<T extends string>(
	app: App,
	message: string,
	options: ChoiceDialogOptions<T>
): Promise<T | null> {
	const { title = "请选择", choices, cancelText = "取消", layout = "vertical" } = options;

	return new Promise((resolve) => {
		const modal = new Modal(app);
		modal.titleEl.setText(title);

		if (message) {
			const messageEl = modal.contentEl.createDiv({ cls: "obsidian-confirm-message" });
			message.split("\n").forEach((line) => {
				if (line.trim()) {
					messageEl.createEl("p", { text: line });
				}
			});
		}

		const choiceContainer = modal.contentEl.createDiv({ cls: "obsidian-choice-buttons" });
		choiceContainer.addClass(
			layout === "horizontal"
				? "obsidian-choice-buttons--horizontal"
				: "obsidian-choice-buttons--vertical"
		);

		let result: T | null = null;

		for (const choice of choices) {
			const optionEl = choiceContainer.createDiv({ cls: "obsidian-choice-option" });
			if (layout === "horizontal") {
				optionEl.addClass("obsidian-choice-option--horizontal");
			}

			const button = optionEl.createEl("button", {
				text: choice.text,
				cls: choice.className || "mod-cta",
			});
			button.addClass("obsidian-choice-option-button");
			button.addClass(
				layout === "horizontal"
					? "obsidian-choice-option-button--center"
					: "obsidian-choice-option-button--left"
			);

			if (choice.description) {
				const desc = optionEl.createDiv({ text: choice.description });
				desc.addClass("setting-item-description");
			}

			button.onclick = () => {
				result = choice.value;
				modal.close();
			};
		}

		if (layout === "horizontal") {
			const cancelOptionEl = choiceContainer.createDiv({ cls: "obsidian-choice-option" });
			cancelOptionEl.addClass("obsidian-choice-option--horizontal");

			const cancelButton = cancelOptionEl.createEl("button", { text: cancelText });
			cancelButton.addClass("obsidian-choice-option-button");
			cancelButton.addClass("obsidian-choice-option-button--center");
			cancelButton.addClass("obsidian-choice-option-button--secondary");
			cancelButton.onclick = () => modal.close();
		} else {
			const buttonContainer = modal.contentEl.createDiv({ cls: "obsidian-confirm-buttons" });
			const cancelButton = buttonContainer.createEl("button", { text: cancelText });
			cancelButton.onclick = () => modal.close();
		}

		modal.onClose = () => resolve(result);
		openModalAfterHostPointerCycle(modal);
	});
}

export function showObsidianInput(
	app: App,
	message: string,
	defaultValue = "",
	options: InputOptions = {}
): Promise<string | null> {
	const { title = "输入", placeholder = "", confirmText = "确认", cancelText = "取消" } = options;

	return new Promise((resolve) => {
		const modal = new Modal(app);
		modal.titleEl.setText(title);

		if (message) {
			modal.contentEl.createEl("p", { text: message });
		}

		const inputEl = modal.contentEl.createEl("input", {
			type: "text",
			value: defaultValue,
			placeholder,
		});
		inputEl.addClass("obsidian-confirm-input");

		const buttonContainer = modal.contentEl.createDiv({ cls: "obsidian-input-buttons" });

		let result: string | null = null;

		const cancelButton = buttonContainer.createEl("button", { text: cancelText });
		cancelButton.onclick = () => modal.close();

		const confirmButton = buttonContainer.createEl("button", {
			text: confirmText,
			cls: "mod-cta",
		});
		confirmButton.onclick = () => {
			result = inputEl.value;
			modal.close();
		};

		inputEl.addEventListener("keydown", (event) => {
			if (event.key === "Enter") {
				result = inputEl.value;
				modal.close();
			}
		});

		modal.onClose = () => resolve(result);
		openModalAfterHostPointerCycle(modal, () => {
			inputEl.focus();
			inputEl.select();
		});
	});
}
