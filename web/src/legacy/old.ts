// What Svelte still needs from the old scripts, which start with the page. A story that moves one of these removes it
// here (docs/plans/0002-svelte-ui): a message's actions and documents in 10, computers, pairing and notifications in 11, voice in 13.

import type { Item } from "../../../src/protocol.ts";

interface Old {
	/** What you can do with one of your messages. */
	messageSheet: (item: Extract<Item, { k: "user" }>) => void;
	documentsSheet: (agent?: string) => void;
	/** One document: `id` and `i` name the tool call that changed it, and which of its files. */
	documentSheet: (doc: { id: string; i: number; name: string }, agent: string) => void;
	machineSheet: (id: string) => void;
	addComputerSheet: () => void;
	/** Forgets every computer and shows how to pair, with this reason. */
	unpaired: (reason: string) => void;
	/** Turns notifications on or off and closes the sheet. Call it in the tap: the permission prompt needs one. */
	setPush: (on: boolean) => void;
	/** Voice mode with the session on screen. Also needs the tap, for the microphone. */
	startVoiceMode: () => void;
	voiceSheet: () => void;
}

/** Calls a function of the old scripts, once they have started. */
export function old<K extends keyof Old>(name: K, ...args: Parameters<Old[K]>): void {
	(window as any).PiMobile?.[name](...args);
}

/** The picked voice; null before the list was ever loaded. */
export const oldPersona = (): { name: string; blurb: string } | null => (window as any).PiVoice?.persona() ?? null;
