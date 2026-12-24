// The short notices that drop in under the header and go by themselves.

import { getContext, setContext } from "svelte";

export const ToastLevel = { Info: "info", Warning: "warning", Error: "error" } as const;
export type ToastLevel = (typeof ToastLevel)[keyof typeof ToastLevel];
export interface Toast {
	readonly id: number;
	readonly text: string;
	readonly level: ToastLevel;
}

const SHOWN_MS = 3000;
/** An error takes longer to read, and matters more. */
const ERROR_SHOWN_MS = 6000;

export interface ToastsStoreInterface {
	/** Those on screen, oldest first. */
	readonly items: ReadonlyArray<Toast>;
	show: (text: string, level?: ToastLevel) => void;
}

class ToastsStore implements ToastsStoreInterface {
	private nextId = 0;

	items = $state.raw<ReadonlyArray<Toast>>([]);

	show = (text: string, level: ToastLevel = ToastLevel.Info): void => {
		const toast: Toast = { id: this.nextId++, text, level };
		this.items = [...this.items, toast];
		setTimeout(() => this.hide(toast), level === ToastLevel.Error ? ERROR_SHOWN_MS : SHOWN_MS);
	};
	private hide(toast: Toast): void {
		this.items = this.items.filter((t) => t !== toast);
	}
}

const DEFAULT_KEY = Symbol("root_toasts_store");

export function getToastsStore(key: symbol = DEFAULT_KEY): ToastsStoreInterface {
	return getContext(key);
}

export function setToastsStore(key: symbol = DEFAULT_KEY): ToastsStoreInterface {
	return setContext(key, new ToastsStore());
}
