// What Svelte still needs from the old scripts, which start with the page: voice, until story 13
// (docs/plans/0002-svelte-ui).

interface Old {
	/** Voice mode with the session on screen. Call it in the tap: the microphone needs one. */
	startVoiceMode: () => void;
	voiceSheet: () => void;
}

/** Calls a function of the old scripts, once they have started. */
export function old<K extends keyof Old>(name: K, ...args: Parameters<Old[K]>): void {
	(window as any).PiMobile?.[name](...args);
}

/** The picked voice; null before the list was ever loaded. */
export const oldPersona = (): { name: string; blurb: string } | null => (window as any).PiVoice?.persona() ?? null;
