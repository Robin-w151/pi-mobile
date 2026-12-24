// Voice input in the composer. The computer recognises the speech and distils it into the message you meant, which lands
// in the text field for you to check. A long dictation, or one that describes rather than asks, becomes a draft
// instead, formed while you talk (lib/voice/draft/). While a draft waits, a dictation is a change to it.
//
// The whole recording stays on the phone until that worked, whatever happens to the draft or the session on screen.

import { getContext, setContext } from "svelte";
import { getComposerStore } from "../../composer/composer.svelte.ts";
import { getConnectionStore } from "../../connection/connection.svelte.ts";
import { audioContext } from "../audio/context.ts";
import { earcon } from "../audio/earcons.ts";
import { drawWave } from "../audio/levels.ts";
import { MIC, micError, release } from "../audio/microphone.ts";
import { Recording } from "../audio/recorder.ts";
import { blobToBase64 } from "../audio/wav.ts";
import { type Finished, getDraftStore } from "../draft/draft.svelte.ts";
import { Gesture, lift, next, Phase, press, Step } from "./phases.ts";

/** A dictation's limit (a draft's too); a change to a draft by voice is short. */
const MAX_MS = 10 * 60_000;
const CHANGE_MAX_MS = 2 * 60_000;
/** Shorter, or smaller, than this holds no words. */
const MIN_MS = 600;
const MIN_BYTES = 1500;
const MESSAGE_MS = 6_000;
const REVIEW_MS = 20_000;
const TAP_HINT = "Tap ✓ when done";

/** What the strip over the text field shows; its `data-kind`. */
export const StripKind = { Recording: "rec", Busy: "busy", Info: "info", Error: "error", Review: "done" } as const;
export type StripKind = (typeof StripKind)[keyof typeof StripKind];

export type Strip = { kind: typeof StripKind.Recording; /** It is a change to the draft. */ change: boolean } | { kind: Exclude<StripKind, "rec">; text: string };

export interface DictationStoreInterface {
	/** null: nothing to show. */
	readonly strip: Strip | null;
	/** The microphone is on. */
	readonly recording: boolean;
	/** The recording's time: "0:12", or against the limit once it is a draft. */
	readonly time: string;
	/** The limit is near. */
	readonly warns: boolean;
	/** How to finish. */
	readonly hint: string;
	/** While you check the result: the field has your words as recognised, not what they were distilled to. */
	readonly wordForWord: boolean;

	/** The finger goes down on the mic. Call it in the event: the microphone needs a tap. */
	press: () => void;
	/** The finger comes up, or the phone took it away. */
	lift: () => void;
	/** The mic from the keyboard: starts or finishes. Call it in the event. */
	toggle: () => void;
	/** Ends the recording. `keep`: false throws it away, except what became a draft, which is kept as text. */
	finish: (keep: boolean) => Promise<void>;
	/** Voice mode needs the microphone: ends dictation with nothing lost. Its words go to the message box, a draft as text. */
	makeWay: () => void;
	/** No dictation starts while `taken` says that something else, voice mode, has the microphone. */
	yieldTo: (taken: () => boolean) => void;
	/** On the canvas for the waveform, which is drawn in every frame. */
	wave: (canvas: HTMLCanvasElement) => () => void;
	/** Shows your words as recognised instead of distilled, or back. */
	toggleRaw: () => void;
	/** Puts back what you had typed. */
	undo: () => void;
}

/** What a dictation came to: to compare it, and to learn from what you change in it. */
interface Result {
	raw: string;
	text: string;
	/** What was in the field before. */
	before: string;
	learned: boolean;
}

/** Screenshots of the warning move the clock on: window.PiDraftDebug = { elapsedMs }. */
const skippedMs = (): number => window.PiDraftDebug?.elapsedMs || 0;

const clock = (ms: number): string => {
	const s = Math.floor(ms / 1000);
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

class DictationStore implements DictationStoreInterface {
	private readonly connection = getConnectionStore();
	private readonly composer = getComposerStore();
	private readonly draft = getDraftStore();

	private phase = $state<Phase>(Phase.Idle);
	strip = $state.raw<Strip | null>(null);
	recording = $derived(this.phase === Phase.Recording || this.phase === Phase.Stopping);
	time = $state("");
	warns = $state(false);
	hint = $state("");
	wordForWord = $state(false);

	private current?: Recording;
	/** Counts the starts: a microphone that comes for an earlier one isn't used. */
	private starts = 0;
	/** The recording is a change to the draft. */
	private change = false;
	/** When the finger went down on the mic; 0 while it isn't there. */
	private pressedAt = 0;
	/** The finger is on the mic, or was until the recording ended. */
	private held = false;
	private frame = 0;
	private canvas?: HTMLCanvasElement;
	private hiding: ReturnType<typeof setTimeout> | undefined;
	private last?: Result;
	private taken = () => false;

	constructor() {
		this.composer.listen({
			send: (text) => {
				this.learn(text);
				// Send turns the mic off: what is in the box is what goes. What you said before and the computer still
				// works on comes into the box afterwards (`distil`).
				this.drop();
			},
		});
		this.draft.listen({ kept: () => this.kept() });
	}
	private kept(): void {
		if (this.phase !== Phase.Recording) return this.say("The draft is in the message box. What you said stays on the computer for 7 days.");
		// While you dictated a change to it: there is no draft to change any more, so what you say is a dictation.
		this.change = false;
		this.hint = TAP_HINT;
		this.show({ kind: StripKind.Recording, change: false });
	}

	private step(step: Step): boolean {
		const phase = next(this.phase, step);
		if (phase) this.phase = phase;
		return !!phase;
	}

	// ── the mic ──
	press = (): void => {
		const gesture = press(this.phase);
		// The tap that finishes a recording does nothing more when the finger comes up.
		this.pressedAt = gesture === Gesture.Finish ? 0 : Date.now();
		if (gesture === Gesture.Finish) void this.finish(true);
		else if (gesture === Gesture.Start) void this.start(true);
	};
	lift = (): void => {
		if (!this.pressedAt) return;
		const gesture = lift(this.phase, Date.now() - this.pressedAt);
		this.pressedAt = 0;
		if (gesture === Gesture.Finish) void this.finish(true);
		else if (gesture === Gesture.LetGo) {
			this.held = false;
			this.hint = "Tap ✓ or the mic when done";
		}
	};
	toggle = (): void => {
		const gesture = press(this.phase);
		if (gesture === Gesture.Finish) void this.finish(true);
		else if (gesture === Gesture.Start) void this.start(false);
	};

	// ── recording ──
	private async start(held: boolean): Promise<void> {
		const { composer, draft } = this;
		// While a message is on its way the mic is off.
		if (this.taken() || draft.busy || composer.sending || !this.step(Step.Start)) return;
		const start = ++this.starts;
		this.held = held;
		let stream: MediaStream;
		try {
			// First of all: iOS asks for the microphone only inside the tap.
			stream = await navigator.mediaDevices.getUserMedia({ audio: MIC });
		} catch (e) {
			if (this.starts === start && this.step(Step.End)) this.say(micError(e), StripKind.Error);
			return;
		}
		// You sent a message or opened voice mode meanwhile: nothing was said yet.
		if (this.starts !== start || this.phase !== Phase.Starting) return release(stream);
		if (composer.sending) {
			this.step(Step.End);
			return release(stream);
		}
		let recording: Recording;
		try {
			recording = new Recording(stream);
		} catch (e) {
			release(stream);
			this.step(Step.End);
			return this.say(micError(e), StripKind.Error);
		}
		this.current = recording;
		this.change = draft.refining;
		try {
			// The microphone is on, so iOS lets the audio context start, too.
			const context = audioContext();
			recording.measure();
			// Also cut into chunks for the computer: a long dictation becomes a draft that forms while you talk.
			if (!this.change) draft.capture(stream, context, recording.started);
		} catch {}
		this.step(Step.Ready);
		draft.setRecording(this.change);
		this.time = clock(0);
		this.warns = false;
		this.hint = this.change ? "Say the change" : this.held ? "Release to finish" : TAP_HINT;
		this.show({ kind: StripKind.Recording, change: this.change });
		navigator.vibrate?.(15);
		earcon("listen");
		this.frame = requestAnimationFrame(this.onFrame);
	}
	/** Draws the level, and keeps the time and the limit. The drawing doesn't go through the page's state. */
	private onFrame = (): void => {
		const { current } = this;
		if (!current || this.phase !== Phase.Recording) return;
		const ms = Date.now() - current.started + (this.change ? 0 : skippedMs());
		// Once the draft shows: the time against its limit, amber from a minute before it.
		const drafting = this.change ? null : this.draft.tick(ms);
		this.time = drafting?.time ?? clock(ms);
		this.warns = !!drafting?.warn;
		if (ms >= (this.change ? CHANGE_MAX_MS : MAX_MS)) return void this.finish(true);
		current.listen();
		if (this.canvas) drawWave(this.canvas, current.levels);
		this.frame = requestAnimationFrame(this.onFrame);
	};
	wave = (canvas: HTMLCanvasElement): (() => void) => {
		this.canvas = canvas;
		return () => {
			if (this.canvas === canvas) this.canvas = undefined;
		};
	};

	finish = async (keep: boolean): Promise<void> => {
		const { current: recording, change, draft } = this;
		if (!recording || !this.step(Step.Finish)) return;
		cancelAnimationFrame(this.frame);
		const blob = await recording.stop();
		this.current = undefined;
		draft.setRecording(false);
		const elapsedMs = Date.now() - recording.started;
		if (keep) navigator.vibrate?.(10);
		// ✕ while a draft forms: nothing is lost, it goes to the message box as text.
		if (!change && draft.forming) {
			this.show(null);
			return this.understand(blob, draft.finish(elapsedMs, !keep));
		}
		if (!keep || elapsedMs < MIN_MS || blob.size < MIN_BYTES) {
			if (!change) draft.discard();
			this.step(Step.End);
			if (keep) this.say(this.held ? "Hold the mic while you talk, or tap once to start." : "Too short. Tap the mic, talk, then tap again.");
			else this.show(null);
			return;
		}
		if (change && draft.refining) {
			this.show(null);
			const audio = await blobToBase64(blob).catch(() => null);
			// The draft may have gone meanwhile, kept as text: then the change is a dictation.
			if (audio !== null && draft.refining) {
				this.step(Step.End);
				return draft.change(audio, blob.type);
			}
		}
		this.say("Understanding what you meant…", StripKind.Busy);
		// Chunks went to the computer: it says whether this is a draft, or a prompt after all.
		return this.understand(blob, change ? Promise.resolve({ kind: "none" }) : draft.finish(elapsedMs, false));
	};
	/** Throws away what is being said, or about to be. */
	private drop(): void {
		if (this.phase === Phase.Starting) this.step(Step.End);
		else void this.finish(false);
	}
	makeWay = (): void => {
		if (this.phase === Phase.Recording) return void this.finish(!this.draft.forming);
		this.drop();
		if (this.draft.open()) this.draft.keepAsText();
	};

	yieldTo = (taken: () => boolean): void => {
		this.taken = taken;
	};

	// ── what you meant ──
	/** The draft has it, or it is a message: from the words the draft was made of, else from the whole recording. */
	private async understand(blob: Blob, finishing: Promise<Finished>): Promise<void> {
		this.step(Step.Understand);
		try {
			const end = await finishing.catch((): Finished => ({ kind: "none" }));
			if (end.kind === "draft" || end.kind === "closed") {
				this.last = undefined;
				// Kept as text, the strip says where it went.
				if (this.draft.open()) this.show(null);
			} else if (end.kind === "prompt") await this.distil("distill", { raw: end.raw });
			else {
				const note = end.kind === "lost" ? "The computer lost the draft, so this is the whole recording as a dictation. Check it, then send." : undefined;
				await this.distil("transcribe", { audio: await blobToBase64(blob), mime: blob.type }, note);
			}
		} catch (e: any) {
			this.say(`Voice input failed: ${e.message}`, StripKind.Error);
		} finally {
			this.step(Step.End);
		}
	}
	/** The message you meant lands in the text field, for you to check. */
	private async distil(method: string, p: Record<string, unknown>, note?: string): Promise<void> {
		const { composer } = this;
		let before = composer.value;
		this.say("Understanding what you meant…", StripKind.Busy);
		let r = await this.connection.speechCall(method, { ...p, draft: before });
		// You sent the text meanwhile, or typed on: your words go with what is there now.
		for (await composer.sent(); r.raw?.trim() && composer.value !== before; await composer.sent()) {
			before = composer.value;
			r = await this.connection.speechCall("distill", { raw: r.raw, draft: before });
		}
		if (!r.raw?.trim())
			return this.say(
				r.silent
					? "The microphone recorded only silence. Check that this browser may use the microphone and that it isn't muted."
					: "Heard sound but no words. Try again a little closer to the mic.",
			);
		composer.write(r.editor || r.text);
		composer.focus();
		this.last = { raw: r.raw, text: composer.value, before, learned: false };
		this.wordForWord = false;
		this.say(note || (r.by === "model" ? "Distilled from your speech — check it, then send." : "Cleaned up locally (no model reachable)."), StripKind.Review);
	}
	toggleRaw = (): void => {
		const { last, composer } = this;
		if (!last) return;
		this.wordForWord = composer.value !== last.raw;
		composer.write(this.wordForWord ? last.raw : last.text);
	};
	undo = (): void => {
		const { last } = this;
		if (!last) return;
		last.learned = true;
		this.composer.write(last.before);
		this.show(null);
	};
	/** What you changed in a dictation before sending it teaches the computer for next time. */
	private learn(sent: string): void {
		const { last } = this;
		if (!last || last.learned || !sent.trim()) return;
		// Only this message: the next one has nothing to do with it.
		last.learned = true;
		if (sent === last.text || sent === last.raw) return;
		this.connection.call("learn", { distilled: last.text, sent }).catch(() => {});
	}

	// ── the strip ──
	private show(strip: Strip | null): void {
		clearTimeout(this.hiding);
		this.strip = strip;
	}
	private say(text: string, kind: Exclude<StripKind, "rec"> = StripKind.Info): void {
		this.show({ kind, text });
		if (kind !== StripKind.Busy) this.hiding = setTimeout(() => this.show(null), kind === StripKind.Review ? REVIEW_MS : MESSAGE_MS);
	}
}

const DEFAULT_KEY = Symbol("root_dictation_store");

export function getDictationStore(key: symbol = DEFAULT_KEY): DictationStoreInterface {
	return getContext(key);
}

export function setDictationStore(key: symbol = DEFAULT_KEY): DictationStoreInterface {
	return setContext(key, new DictationStore());
}
