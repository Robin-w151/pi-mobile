// Voice mode, from the tap that opens it to its end: the microphone, who has the floor, and what the screen shows.
//
// Voice mode prefers a realtime speech model (realtime.ts: WebRTC straight to OpenAI; pi on the computer sets up
// the call with your ChatGPT sign-in or API key) acting as pi's voice: it relays requests to pi and
// speaks pi's spoken briefs. Without it, the cascade (cascade.ts): on-phone VAD → recognition on the computer →
// pi → spoken brief → the phone's speech synthesis. Both use the same earcons, local commands,
// voice answers to pi's dialogs (destructive ones must be confirmed by name), and status on demand.
//
// It can end during any `await`: afterwards check `closed`, or what `going` returns.

import { audioContext } from "../../audio/context.ts";
import { earcon } from "../../audio/earcons.ts";
import { analyserFor, levelOf } from "../../audio/levels.ts";
import { MIC, micError, release } from "../../audio/microphone.ts";
import { CommandKind } from "../../core.ts";
import { getPref, Pref, setPref } from "../../prefs.ts";
import { type Persona, sampleLine } from "../../settings/personas.ts";
import { Cascade } from "./cascade.ts";
import { PiEvents } from "./events.ts";
import { haptic, Phone } from "./phone.ts";
import { Questions } from "./questions.ts";
import { Realtime } from "./realtime.ts";
import { Speech } from "./speech.ts";
import { Tools } from "./tools.ts";
import { Attention, EngineKind, Turns, type VoiceDeps, VoiceState } from "./types.ts";

const BASIC_NOTE = "Using basic voice. Details in voice settings.";

export class Conversation {
	readonly deps: VoiceDeps;
	attention: Attention = getPref(Pref.Attention) === Attention.Glance ? Attention.Glance : Attention.EyesBusy;
	turns: Turns = getPref(Pref.Turns) === Turns.Tap ? Turns.Tap : Turns.Open;
	state: VoiceState = VoiceState.Connecting;
	engine: EngineKind | null = null;
	/** The session it talks about. */
	agent: string | null;
	lastSpoken = "";
	closed = false;
	/** When pi started working; 0: it doesn't. */
	workingSince = 0;
	muted = false;
	/** Push to talk: currently holding the floor... */
	talking = false;
	/** ...with a finger on the circle. */
	holding = false;
	stream: MediaStream | null = null;
	micAn: AnalyserNode | null = null;
	/** pi's voice is low while it finds out whether you are taking the turn. */
	ducked = false;

	readonly events: PiEvents;
	readonly questions: Questions;
	readonly tools: Tools;
	readonly realtime: Realtime;
	readonly cascade: Cascade;
	readonly speech: Speech;

	private phone: Phone | null = null;
	/** Counts the starts: tapping the circle without a microphone starts again. */
	private attempt = 0;
	private timers: ReturnType<typeof setInterval>[] = [];
	private uses = Number(getPref(Pref.Uses) || 0);
	private basicReason = "";
	private noted = "";
	private noteTimer: ReturnType<typeof setTimeout> | undefined;

	constructor(deps: VoiceDeps) {
		this.deps = deps;
		this.agent = deps.sessions.current;
		this.events = new PiEvents(this);
		this.questions = new Questions(this);
		this.tools = new Tools(this);
		this.realtime = new Realtime(this);
		this.cascade = new Cascade(this);
		this.speech = new Speech(this);
	}

	/** 0..1 for the orb: your voice while listening, pi's while speaking. */
	level(state: VoiceState): number {
		if (state === VoiceState.Hearing || state === VoiceState.Listening) return Math.min(1, levelOf(this.micAn) * 6);
		if (state === VoiceState.Speaking) {
			if (this.realtime.outAn) return Math.min(1, levelOf(this.realtime.outAn) * 5);
			// The phone's own synthesis can't be measured; a gentle speech-like motion instead.
			const t = performance.now() / 1000;
			return 0.25 + 0.2 * Math.abs(Math.sin(t * 7.3) * Math.sin(t * 2.9));
		}
		return 0;
	}

	// ── lifecycle ──
	/** Says whether what runs now still does: not once voice mode ended, or started again. */
	private going(): () => boolean {
		const { attempt } = this;
		return () => !this.closed && attempt === this.attempt;
	}

	/** Call it in the tap: iOS starts sound, speech and the microphone only there, so nothing waits before them. */
	async open(): Promise<void> {
		this.attempt++;
		const going = this.going();
		this.render();
		audioContext();
		this.speech.unlock();
		let stream: MediaStream;
		try {
			stream = await navigator.mediaDevices.getUserMedia({ audio: MIC });
		} catch (e) {
			if (!going()) return;
			this.note(`${micError(e)} Tap the circle to try again.`);
			return this.setState(VoiceState.Paused);
		}
		if (!going()) return release(stream);
		this.stream = stream;
		this.micAn = analyserFor(stream);
		const track = stream.getAudioTracks()[0];
		track.onmute = () => this.note("The phone paused the microphone. Keep pi mobile on screen; on iPhone the mic stops when the screen locks.");
		track.onunmute = () => this.note("");
		track.onended = () => this.note("The microphone stopped. Tap the circle to restart.");
		this.phone = new Phone();
		this.phone.keepAwake();
		this.phone.mediaSession({
			artist: this.nameOf(this.agent),
			toggle: () => this.tap(),
			mute: () => this.setMuted(!this.muted),
			voice: () => {
				if (!this.muted) return;
				this.sound("off");
				this.note("You're muted. Press your headset or tap the mic to talk.");
			},
		});
		this.events.watch();
		this.heartbeat(true);
		this.timers.push(setInterval(() => this.heartbeat(true), 60_000));
		this.timers.push(setInterval(() => this.events.tick(), 1000));
		let realtimeError = "";
		try {
			await this.realtime.start();
		} catch (e: any) {
			if (!going()) return;
			realtimeError = e.message;
			this.realtime.stop();
			this.cascade.start();
		}
		if (!going()) return;
		this.render();
		if (realtimeError) this.basic(realtimeError);
		this.sound("listen");
		setPref(Pref.Uses, String(++this.uses));
		if (!getPref(Pref.Intro)) {
			setPref(Pref.Intro, "1");
			this.tell(
				"I'm listening. Just talk to pi, and say stop any time.",
				"[PI] This is the developer's first time in voice mode. In one short sentence, say you're listening, they can just talk, and \"stop\" works any time.",
			);
		}
	}

	private restart(): void {
		this.letGo();
		this.note("");
		this.setState(VoiceState.Connecting);
		void this.open();
	}

	close(): void {
		if (this.closed) return;
		this.closed = true;
		this.questions.dropGrace(); // pi's question stays open in the app and the terminal
		earcon("off");
		this.heartbeat(false);
		this.letGo();
		this.deps.report.ended();
	}

	/** Releases everything that `open` took. */
	private letGo(): void {
		for (const t of this.timers) clearInterval(t);
		this.timers = [];
		this.realtime.stop();
		this.cascade.stop();
		this.speech.silence();
		if (this.stream) release(this.stream);
		this.stream = this.micAn = null;
		this.phone?.release();
		this.phone = null;
	}

	/** Tells pi that somebody listens: it then writes spoken briefs. */
	heartbeat(on: boolean): void {
		if (this.agent) this.deps.connection.call("voiceState", { on, mode: this.attention }, this.agent).catch(() => {});
	}

	/** An earcon, unless voice mode ended meanwhile. */
	sound(name: Parameters<typeof earcon>[0]): void {
		if (!this.closed) earcon(name);
	}

	// ── UI ──
	setState(s: VoiceState): void {
		if (s !== this.state && !this.closed && (s === VoiceState.Asking || s === VoiceState.Speaking)) navigator.vibrate?.(s === VoiceState.Asking ? [30, 60, 30] : 10);
		this.state = s;
		this.render();
	}

	render(): void {
		const { state, engine, agent, attention, turns, muted, talking, holding, workingSince, uses, basicReason } = this;
		this.deps.report.show({ at: Date.now(), state, engine, agent, attention, turns, muted, talking, holding, workingSince, uses, basicReason, grace: this.questions.shown });
	}

	note(text: string): void {
		clearTimeout(this.noteTimer);
		this.noted = text;
		this.deps.report.note(text);
	}

	/** Realtime voice isn't available: say so once, briefly; the settings sheet keeps the reason. */
	private basic(error: string): void {
		this.basicReason = /unavailable/.test(error) ? error.replace(/^.*unavailable:\s*/, "") : error;
		this.render();
		this.note(BASIC_NOTE);
		this.noteTimer = setTimeout(() => this.noted === BASIC_NOTE && this.note(""), 8000);
	}

	/** "Push to talk", "open mic", "eyes free", "I can glance": settings by voice. */
	applySetting(kind: CommandKind): void {
		if (kind === CommandKind.PushToTalk) this.setTurns(Turns.Tap);
		if (kind === CommandKind.OpenMic) this.setTurns(Turns.Open);
		if (kind === CommandKind.EyesFree) this.setAttention(Attention.EyesBusy);
		if (kind === CommandKind.Glance) this.setAttention(Attention.Glance);
		this.sound("heard");
	}

	heard(text: string, live = false): void {
		this.deps.report.heard(text, live);
	}

	said(text: string, live = false): void {
		this.deps.report.said(text, live);
	}

	/**
	 * The stage: interrupt pi speaking; otherwise unmute, or (tap to talk) take and give back the
	 * floor. In open mic, a tap while listening just confirms with a sound that you're heard.
	 */
	tap(): void {
		haptic();
		if (!this.engine) {
			if (this.state !== VoiceState.Connecting) this.restart();
			return;
		}
		if (this.state === VoiceState.Speaking) return this.interrupt();
		if (this.muted) return this.setMuted(false);
		if (this.turns === Turns.Tap) return this.toggleTalk();
		if (this.engine === EngineKind.Cascade && this.state === VoiceState.Paused) return this.setState(VoiceState.Listening);
		this.sound("listen");
	}

	/** Push to talk: pressing the circle starts your turn at once, over pi if it is talking. */
	pressStart(): boolean {
		if (this.turns !== Turns.Tap || !this.engine || this.muted || this.talking) return false;
		haptic();
		this.holding = true;
		this.toggleTalk();
		return true;
	}

	/** Letting go after a hold ends the turn; after a quick tap you stay talking until the next tap. */
	pressEnd(held: boolean): void {
		this.holding = false;
		if (held && this.talking) {
			haptic();
			this.toggleTalk();
		} else this.render();
	}

	/** Push to talk: starts or ends your turn. */
	private toggleTalk(): void {
		if (this.engine === EngineKind.Realtime) this.realtime.toggleTalk();
		else this.cascade.manualTurn();
	}

	setMuted(m: boolean): void {
		this.muted = m;
		if (m) this.realtime.clientTurns(false);
		try {
			(navigator.mediaSession as any)?.setMicrophoneActive?.(!m);
		} catch {}
		if (!m) this.note("");
		const t = this.stream?.getAudioTracks()[0];
		if (this.engine === EngineKind.Realtime && t) t.enabled = !m && (this.turns === Turns.Open || this.talking);
		if (m) this.cascade.capture = null;
		this.sound(m ? "off" : "listen");
		this.setState(m ? VoiceState.Paused : this.listenState());
	}

	setAttention(a: Attention): void {
		if (a === this.attention) return;
		this.attention = a;
		setPref(Pref.Attention, this.attention);
		this.heartbeat(true);
		if (this.engine === EngineKind.Realtime)
			this.realtime.inject(
				this.attention === Attention.Glance
					? "[PI] The developer can now glance at the screen. You may be a little more detailed; still no code read aloud."
					: "[PI] The developer cannot look at the screen any more (driving, running or similar). Keep it very short; defer anything visual.",
				false,
			);
		this.render();
	}

	setTurns(turns: Turns): void {
		if (turns === this.turns) return;
		this.turns = turns;
		// Basic voice hears nothing else until the turn you started has ended.
		const ending = this.talking && this.engine === EngineKind.Cascade;
		if (ending) this.cascade.manualTurn();
		this.talking = false;
		if (turns === Turns.Tap) this.realtime.clientTurns(false);
		setPref(Pref.Turns, this.turns);
		const t = this.stream?.getAudioTracks()[0];
		if (this.engine === EngineKind.Realtime && t) t.enabled = !this.muted && this.turns === Turns.Open;
		if (!ending) this.setState(this.muted ? VoiceState.Paused : this.listenState());
	}

	/** A new voice. A realtime call keeps its voice once it has spoken, so it is redialled; basic voice just uses it. */
	async setPersona(p: Persona): Promise<void> {
		this.render();
		if (this.engine === EngineKind.Cascade) return this.speech.speak(sampleLine(p));
		if (this.engine !== EngineKind.Realtime) return;
		const going = this.going();
		this.realtime.stop();
		this.setState(VoiceState.Connecting);
		try {
			await this.realtime.start();
			if (!going()) return;
			this.realtime.inject(`[PI] The developer just picked a new voice for you. Say only one short sentence in it: "This is ${p.name}."`, true);
		} catch (e: any) {
			if (!going()) return;
			this.realtime.stop();
			this.cascade.start();
			this.render();
			this.basic(e.message);
			void this.speech.speak(sampleLine(p));
		}
	}

	// ── who has the floor ──
	listenState(): VoiceState {
		if (this.muted) return VoiceState.Paused;
		if (this.turns === Turns.Tap) return this.talking ? VoiceState.Hearing : VoiceState.Paused;
		return VoiceState.Listening;
	}

	/** pi has finished talking: back to its question, or to you. */
	yieldState(): VoiceState {
		return this.questions.any() ? VoiceState.Asking : this.listenState();
	}

	/** Speaks to the developer: the realtime voice gets context to say it in its own voice; the cascade speaks `speech`. */
	tell(speech: string, context: string, state?: VoiceState): void {
		if (state) this.setState(state);
		if (this.engine === EngineKind.Realtime) return this.realtime.inject(context, true);
		if (this.engine === EngineKind.Cascade) void this.speech.speak(speech);
	}

	private interrupt(): void {
		if (this.engine === EngineKind.Realtime) {
			this.realtime.send({ type: "response.cancel" });
			this.realtime.send({ type: "output_audio_buffer.clear" });
		} else this.speech.silence();
		this.setState(this.listenState());
	}

	/** Lowers pi's voice while it finds out whether you are taking the turn. */
	duck(): void {
		window.PiVoiceDebug?.push({ type: "#duck", _t: performance.now() });
		this.setVolume(0.2);
		if (this.engine === EngineKind.Cascade && speechSynthesis.speaking) speechSynthesis.pause();
		this.ducked = true;
	}

	unduck(): void {
		if (!this.ducked) return;
		this.ducked = false;
		this.setVolume(1);
		if (speechSynthesis.paused) speechSynthesis.resume();
	}

	/** You took the turn: pi stops talking. */
	hardInterrupt(): void {
		this.ducked = false;
		if (this.engine === EngineKind.Realtime) this.realtime.cut();
		else this.speech.silence();
		this.setVolume(1);
		this.setState(VoiceState.Hearing);
	}

	/** Of pi's voice, realtime or from the computer. */
	private setVolume(volume: number): void {
		const remote = this.deps.remote();
		if (remote) remote.volume = volume;
		this.speech.setVolume(volume);
	}

	// ── sessions, in words ──
	nameOf(agent: string | null): string {
		return (agent !== null && this.deps.sessions.agents.get(agent)?.name) || "pi";
	}
	/** The computer's name, when there are several. */
	machineOf(agent: string): string {
		return this.deps.connection.several ? this.deps.connection.machineName(agent) : "";
	}
	/** A session's name, with its computer when there are several ("api on hetzner-box"). */
	labelOf(agent: string): string {
		const machine = this.machineOf(agent);
		return machine ? `${this.nameOf(agent)} on ${machine}` : this.nameOf(agent);
	}
}
