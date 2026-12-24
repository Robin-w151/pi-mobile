// The voices the computer offers, the one you picked, and samples of them. The list is kept for the menu.

import { getContext, setContext } from "svelte";
import { getConnectionStore } from "../../connection/connection.svelte.ts";
import { store } from "../../shared/storage.ts";
import { getPref, Pref, setPref } from "../prefs.ts";
import { currentPersona, type Persona, phoneVoice, sampleLine, type VoiceList } from "./personas.ts";

const PERSONAS_KEY = "pi-mobile-voice-personas";

export interface VoicesStoreInterface {
	/** null before it was ever loaded. */
	readonly list: Readonly<VoiceList> | null;
	/** The picked voice's id; undefined: the computer's default. */
	readonly picked: string | undefined;
	/** The picked voice, else the default; null before the list was ever loaded. */
	readonly current: Persona | null;

	/** Asks the computer for its voices. */
	load: () => Promise<void>;
	pick: (persona: Persona) => void;
	/** Plays a sample: from the computer when it has speech, else in the phone's closest voice. */
	play: (persona: Persona) => Promise<void>;
	/** Ends the sample, also one that is still on its way. */
	stop: () => void;
}

class VoicesStore implements VoicesStoreInterface {
	private readonly connection = getConnectionStore();
	/** Counts the samples: a late one must not play over the next. */
	private turn = 0;
	private player: HTMLAudioElement | null = null;
	/** A sample was started since the last `stop`. */
	private sampling = false;

	list = $state.raw<VoiceList | null>(store.get(PERSONAS_KEY));
	picked = $state<string | undefined>(getPref(Pref.Persona) || undefined);
	current = $derived(currentPersona(this.list, this.picked));

	load = async (): Promise<void> => {
		const list: VoiceList = await this.connection.speechCall("voices", {});
		this.list = list;
		store.set(PERSONAS_KEY, list);
	};
	pick = (persona: Persona): void => {
		this.picked = persona.id;
		setPref(Pref.Persona, persona.id);
	};

	play = async (persona: Persona): Promise<void> => {
		this.silence();
		this.sampling = true;
		const turn = ++this.turn;
		if (this.list?.sample) {
			try {
				const r = await this.connection.speechCall("speak", { text: sampleLine(persona), persona: persona.id });
				if (turn !== this.turn) return;
				const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(r.audio), (c) => c.charCodeAt(0))], { type: r.mime }));
				this.player = new Audio(url);
				this.player.onended = () => URL.revokeObjectURL(url);
				return await this.player.play();
			} catch {
				if (turn !== this.turn) return;
			}
		}
		const u = new SpeechSynthesisUtterance(sampleLine(persona));
		const voice = phoneVoice(persona, speechSynthesis.getVoices(), navigator.language);
		if (voice) u.voice = voice;
		u.pitch = persona.phone.pitch;
		u.rate = persona.rate;
		speechSynthesis.speak(u);
	};
	stop = (): void => {
		// Otherwise what the phone says is voice mode's.
		if (!this.sampling) return;
		this.sampling = false;
		this.turn++;
		this.silence();
	};
	private silence(): void {
		speechSynthesis.cancel();
		if (!this.player) return;
		this.player.pause();
		URL.revokeObjectURL(this.player.src);
		this.player = null;
	}
}

const DEFAULT_KEY = Symbol("root_voices_store");

export function getVoicesStore(key: symbol = DEFAULT_KEY): VoicesStoreInterface {
	return getContext(key);
}

export function setVoicesStore(key: symbol = DEFAULT_KEY): VoicesStoreInterface {
	return setContext(key, new VoicesStore());
}
