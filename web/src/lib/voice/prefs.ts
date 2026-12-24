// What voice mode remembers on this phone, as plain words: not JSON, unlike everything in shared/storage.ts. The keys and
// values are those of earlier versions, so an update keeps them.

export const Pref = {
	/** `Attention` in mode/engine/types.ts. */
	Attention: "pi-mobile-voice-attention",
	/** `Turns` there. */
	Turns: "pi-mobile-voice-turns",
	/** The id of the picked voice. */
	Persona: "pi-mobile-voice-persona",
	/** You have heard how voice mode works. */
	Intro: "pi-mobile-voice-intro",
	/** How often you used it: the example commands fade out. */
	Uses: "pi-mobile-voice-uses",
} as const;
export type Pref = (typeof Pref)[keyof typeof Pref];

export function getPref(key: Pref): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}
/** Storage can be full or blocked: then it holds until the app closes. */
export function setPref(key: Pref, value: string): void {
	try {
		localStorage.setItem(key, value);
	} catch {}
}
