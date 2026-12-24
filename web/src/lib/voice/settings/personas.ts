// Voice personas: how pi sounds, never what it says (defined on the computer: packages/pi-speech/src/personas.ts).

export interface Persona {
	id: string;
	name: string;
	/** One line for the picker. */
	blurb: string;
	/** Speech rate for the computer's and the phone's speech (1 = normal). */
	rate: number;
	/** Best effort for the phone's own voice, which exposes only names: preferred names, then pitch. */
	phone: { prefer: string; pitch: number };
}

/** The computer's answer to `voices`. */
export interface VoiceList {
	personas: Persona[];
	/** It can play a sample. */
	sample: boolean;
}

export const sampleLine = (p: Persona): string => `This is ${p.name}. The tests pass, and the change is ready for you to review.`;

/** The picked persona, else the computer's default (the first); null before the list was ever loaded. */
export function currentPersona(list: Partial<VoiceList> | null, picked: string | undefined): Persona | null {
	const personas = list?.personas || [];
	return personas.find((p) => p.id === picked) || personas[0] || null;
}

/** The phone's closest voice: the persona's preferred names first, then the best quality in the language. */
export function phoneVoice<V extends Pick<SpeechSynthesisVoice, "name" | "lang" | "localService">>(persona: Persona | null, voices: readonly V[], language: string): V | null {
	const lang = (language || "en-US").toLowerCase();
	const same = voices.filter((v) => v.lang.toLowerCase().startsWith(lang.split("-")[0]));
	const prefer = persona?.phone.prefer ? new RegExp(`\\b(${persona.phone.prefer})\\b`, "i") : null;
	const rank = (v: V) =>
		(prefer?.test(v.name) ? -4 : 0) +
		(/premium|enhanced|neural|natural/i.test(v.name) ? 0 : /siri|google|samantha|daniel|karen|moira/i.test(v.name) ? 1 : v.localService ? 2 : 3) +
		(v.lang.toLowerCase() === lang ? 0 : 0.5);
	return same.sort((x, y) => rank(x) - rank(y))[0] || null;
}
