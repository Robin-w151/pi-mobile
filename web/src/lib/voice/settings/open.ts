// Opens the voice sheets.

import type { SheetStoreInterface } from "../../shared/sheet/sheet.svelte.ts";
import { ToastLevel, type ToastsStoreInterface } from "../../shared/toasts/toasts.svelte.ts";
import VoicePicker from "./VoicePicker.svelte";
import VoiceSettings from "./VoiceSettings.svelte";
import type { VoicesStoreInterface } from "./voices.svelte.ts";

interface Stores {
	sheets: SheetStoreInterface;
	toasts: ToastsStoreInterface;
	voices: VoicesStoreInterface;
}

/** How voice mode talks and listens: what rarely changes, out of the thumb zone. */
export function openVoiceSettings({ sheets }: Pick<Stores, "sheets">): void {
	sheets.open(VoiceSettings, {}, { title: "Voice settings" });
}

/** How pi sounds. Opens once the computer said which voices there are, or at once with the ones known when it can't. */
export async function openVoices({ sheets, toasts, voices }: Stores): Promise<void> {
	const from = sheets.current;
	try {
		await voices.load();
	} catch (e: any) {
		if (!voices.list) return toasts.show(/unknown request/.test(e.message) ? "Update pi-mobile on the computer to choose a voice." : e.message, ToastLevel.Error);
	}
	if (sheets.current !== from) return; // you went on meanwhile
	sheets.open(VoicePicker, {}, { title: "Voice", subtitle: "How pi sounds in voice mode" });
}
