// Voice mode: a hands-free conversation with pi, over everything while it is open. The conversation itself is plain
// modules in engine/, made anew every time; this holds what the screen shows of it, and passes on what pi does.

import { getContext, setContext, untrack } from "svelte";
import type { Prompt } from "../../../../../src/protocol.ts";
import { getConnectionStore } from "../../connection/connection.svelte.ts";
import { MachineState } from "../../connection/fleet.ts";
import { getSessionsStore } from "../../sessions/sessions.svelte.ts";
import { getToastsStore, ToastLevel } from "../../shared/toasts/toasts.svelte.ts";
import { getTranscriptStore, type SessionEvent } from "../../transcript/transcript.svelte.ts";
import { getDictationStore } from "../dictation/dictation.svelte.ts";
import { getPref, Pref, setPref } from "../prefs.ts";
import type { Persona } from "../settings/personas.ts";
import { getVoicesStore } from "../settings/voices.svelte.ts";
import { Conversation } from "./engine/conversation.ts";
import { Attention, Turns, VoiceState, type VoiceView } from "./engine/types.ts";
import type { OrbOwner } from "./orb.ts";

/** What somebody said. `live`: they still talk. */
export interface Caption {
	readonly text: string;
	readonly live: boolean;
}
const SILENT: Caption = { text: "", live: false };

export interface VoiceModeStoreInterface {
	/** What the screen shows; null while voice mode is closed. */
	readonly view: VoiceView | null;
	readonly heard: Caption;
	readonly said: Caption;
	/** The line under them. */
	readonly note: string;
	/** How much pi says, and whose turn it is: also while it is closed. */
	readonly attention: Attention;
	readonly turns: Turns;
	/** Voice mode is open. */
	readonly active: boolean;
	/** For the orb, which reads it in every frame. */
	readonly orb: OrbOwner;

	/** Voice mode with the session on screen. Call it in the tap: the microphone, sound and speech need one. */
	start: () => void;
	/** Ends it and releases the microphone, the wake lock and the call. */
	end: () => void;
	/** A tap on the circle. */
	tap: () => void;
	/** The finger goes down on the circle: true if that started your turn (push to talk). */
	press: () => boolean;
	/** It comes up again. `held`: after a hold, which ends the turn. */
	lift: (held: boolean) => void;
	toggleMute: () => void;
	/** An answer on the question's card; false if it didn't get there. */
	answer: (question: Prompt, value: string | boolean | undefined, label: string) => Promise<boolean>;
	/** The undo window: pi goes ahead now, or not at all. */
	goAhead: () => void;
	cancel: () => void;
	setAttention: (attention: Attention) => void;
	setTurns: (turns: Turns) => void;
	/** pi goes on with this voice. */
	setPersona: (persona: Persona) => void;
	/** On the page's element for pi's realtime voice. */
	player: (element: HTMLAudioElement) => () => void;
	/** For what pi does. The screenshots replace it, to see what comes. */
	onEvent: (ev: SessionEvent) => void;
	/** Tests only (set window.PiVoiceDebug = [] first): shows a state with sample captions. */
	preview: (state: VoiceState, captions?: { heard?: string; said?: string; note?: string }) => void;
}

const savedAttention = (): Attention => (getPref(Pref.Attention) === Attention.Glance ? Attention.Glance : Attention.EyesBusy);
const savedTurns = (): Turns => (getPref(Pref.Turns) === Turns.Tap ? Turns.Tap : Turns.Open);

class VoiceModeStore implements VoiceModeStoreInterface {
	private readonly toasts = getToastsStore();
	private readonly connection = getConnectionStore();
	private readonly sessions = getSessionsStore();
	private readonly transcript = getTranscriptStore();
	private readonly dictation = getDictationStore();
	private readonly voices = getVoicesStore();

	private conversation: Conversation | null = null;
	private remote?: HTMLAudioElement;
	/** Computers that went away: each is said once, and once more when it is back. */
	private readonly offline = new Set<string>();

	view = $state.raw<VoiceView | null>(null);
	heard = $state.raw(SILENT);
	said = $state.raw(SILENT);
	note = $state("");
	attention = $state(savedAttention());
	turns = $state(savedTurns());
	readonly orb: OrbOwner;

	constructor() {
		const now = () => this.conversation;
		this.orb = {
			get state() {
				return now()?.state ?? VoiceState.Connecting;
			},
			get holding() {
				return now()?.holding ?? false;
			},
			level: () => now()?.level(this.orb.state) ?? 0,
		};
		this.dictation.yieldTo(() => this.active);
		this.connection.listen({ state: (id) => this.onMachine(id) });
		this.transcript.listen({ event: (ev) => this.onEvent(ev) });
		// Unpaired: there is nobody left to talk with.
		$effect(() => {
			if (!this.connection.device) untrack(this.end);
		});
	}

	get active(): boolean {
		return !!this.conversation;
	}

	start = (): void => {
		const { connection, sessions, transcript, voices, toasts } = this;
		if (this.active || !connection.device) return;
		if (!sessions.current) return toasts.show("No session to talk to yet.", ToastLevel.Warning);
		// The button hides then, but a menu opened before the phone heard of it still offers voice mode.
		if (connection.voiceOff.has(connection.machineOf(sessions.current) ?? "")) return toasts.show("Voice mode is off in this computer's voice config.", ToastLevel.Warning);
		// A dictation in the composer ends first, nothing lost (the voice-mode button hides while you dictate;
		// this is the menu's Voice mode): its words go to the message box, a forming draft as text.
		this.dictation.makeWay();
		if (!navigator.mediaDevices?.getUserMedia) return toasts.show("This browser can't use the microphone.", ToastLevel.Warning);
		this.heard = this.said = SILENT;
		this.note = "";
		// What an ended one still says is nobody's.
		const mine = () => this.conversation === conversation;
		const conversation: Conversation = new Conversation({
			connection,
			sessions,
			transcript,
			voices,
			remote: () => this.remote,
			report: {
				show: (view) => {
					if (mine()) Object.assign(this, { view, attention: view.attention, turns: view.turns });
				},
				heard: (text, live) => {
					if (mine()) this.heard = { text, live };
				},
				said: (text, live) => {
					if (mine()) this.said = { text, live };
				},
				note: (text) => {
					if (mine()) this.note = text;
				},
				ended: () => {
					if (mine()) this.close();
				},
			},
		});
		this.conversation = conversation;
		void conversation.open();
	};
	end = (): void => this.conversation?.close();
	private close(): void {
		this.conversation = null;
		this.view = null;
		this.attention = savedAttention();
		this.turns = savedTurns();
	}

	tap = (): void => this.conversation?.tap();
	press = (): boolean => this.conversation?.pressStart() ?? false;
	lift = (held: boolean): void => this.conversation?.pressEnd(held);
	toggleMute = (): void => this.conversation?.setMuted(!this.conversation.muted);

	answer = async (question: Prompt, value: string | boolean | undefined, label: string): Promise<boolean> => (await this.conversation?.questions.answer(question, value, label)) ?? false;
	goAhead = (): void => void this.conversation?.questions.finishGrace(true);
	cancel = (): void => this.conversation?.questions.cancelGrace();

	setAttention = (attention: Attention): void => {
		if (this.conversation) return this.conversation.setAttention(attention);
		setPref(Pref.Attention, (this.attention = attention));
	};
	setTurns = (turns: Turns): void => {
		if (this.conversation) return this.conversation.setTurns(turns);
		setPref(Pref.Turns, (this.turns = turns));
	};
	setPersona = (persona: Persona): void => void this.conversation?.setPersona(persona);
	player = (element: HTMLAudioElement): (() => void) => {
		this.remote = element;
		return () => (this.remote = undefined);
	};

	/** A computer went away or came back: said once, if it's the one voice mode follows. */
	private onMachine(id: string): void {
		const { connection, offline, conversation } = this;
		const state = connection.state(id);
		const back = state === MachineState.Online && offline.delete(id);
		const refused = state === MachineState.Refused;
		if (!back && ((state !== MachineState.Offline && !refused) || offline.has(id))) return;
		if (!back) offline.add(id);
		if (!conversation || connection.machineOf(conversation.agent) !== id) return;
		const name = connection.get(id)?.name || "The computer";
		if (!back) conversation.sound("failed");
		conversation.tell(
			back ? `${name} is back.` : refused ? `${name} refused this phone.` : `${name} went offline.`,
			`[PI] The computer "${name}" ${back ? "is reachable again" : refused ? "refused this phone; its sessions can't be reached until the user tries again or pairs again on the phone. Other sessions still work" : "went offline; its sessions can't be reached until it's back. Other sessions still work"}. Say only: "${name} ${back ? "is back" : refused ? "refused this phone" : "went offline"}."`,
		);
	}
	// After the app has applied the event (prompts, statuses), so voice reads the updated state.
	onEvent = (ev: SessionEvent): void => {
		if (this.active) setTimeout(() => this.conversation?.events.onEvent(ev), 0);
	};

	preview = (state: VoiceState, { heard = "", said = "", note = "" } = {}): void => {
		const { conversation } = this;
		if (!window.PiVoiceDebug || !conversation) return;
		conversation.heard(heard);
		conversation.said(said);
		conversation.note(note);
		conversation.setState(state);
	};
}

const DEFAULT_KEY = Symbol("root_voice_mode_store");

export function getVoiceModeStore(key: symbol = DEFAULT_KEY): VoiceModeStoreInterface {
	return getContext(key);
}

export function setVoiceModeStore(key: symbol = DEFAULT_KEY): VoiceModeStoreInterface {
	return setContext(key, new VoiceModeStore());
}
