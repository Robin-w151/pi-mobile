// Copying text, with a word on how it went. Show the button only where `navigator.clipboard` exists.

import { ToastLevel, type ToastsStoreInterface } from "./toasts/toasts.svelte.ts";

/** True once it is copied. */
export async function copyText(text: string, toasts: ToastsStoreInterface): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		toasts.show("Copied");
		return true;
	} catch {
		toasts.show("Couldn't copy: this browser didn't allow it", ToastLevel.Error);
		return false;
	}
}
