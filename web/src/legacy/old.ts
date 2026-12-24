// What Svelte still needs from the old scripts, which start with the page. A story that moves one of these removes it
// here (docs/plans/0002-svelte-ui): documents in 10, computers, pairing and notifications in 11, voice in 13.

interface Old {
	/** Makes room at the transcript's top for the connection chip. */
	underChip: (shown: boolean) => void;
	documentsSheet: () => void;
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
