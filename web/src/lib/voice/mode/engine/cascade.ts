// The cascade engine ("basic voice"): voice detection on the phone, recognition on the computer, speech synthesis here.

import { audioContext } from "../../audio/context.ts";
import { rms } from "../../audio/levels.ts";
import { blobToBase64, wav } from "../../audio/wav.ts";
import { answerFor, cancelsGrace, CommandKind, HELP, incomplete, isBackchannel, isEcho, norm, parseCommand, SETTINGS, speakPrompt, SpeechEdge, Vad } from "../../core.ts";
import type { Conversation } from "./conversation.ts";
import { Attention, BARGE_MS, EngineKind, Turns, VoiceState } from "./types.ts";

const SWITCH = /^(?:switch to|go to|open)\s+/;

export class Cascade {
	private readonly voice: Conversation;
	private proc: ScriptProcessorNode | null = null;
	private src: MediaStreamAudioSourceNode | null = null;
	private mute: GainNode | null = null;
	private rate = 0;
	private vad = new Vad();
	/** Pre-roll so the first syllable is not lost. */
	private pre: Float32Array[] = [];
	/** What you say in this turn; null between turns. */
	capture: Float32Array[] | null = null;
	/** Words that trailed off, and the session they are for: the rest of the thought may follow. */
	private pending: { text: string; agent: string | null } | null = null;
	private continueTimer: ReturnType<typeof setTimeout> | undefined;
	/** Push to talk: your turn. */
	private manual = false;
	/** How long you have talked over pi. */
	private voicedMs = 0;

	constructor(voice: Conversation) {
		this.voice = voice;
	}

	start(): void {
		const { voice } = this;
		if (!voice.stream) return;
		voice.engine = EngineKind.Cascade;
		const c = audioContext();
		const src = c.createMediaStreamSource(voice.stream);
		const proc = c.createScriptProcessor(2048, 1, 1);
		const mute = c.createGain();
		mute.gain.value = 0;
		src.connect(proc);
		proc.connect(mute).connect(c.destination);
		this.proc = proc;
		this.src = src;
		this.mute = mute;
		this.rate = c.sampleRate;
		this.vad = new Vad({ hangMs: voice.attention === Attention.EyesBusy ? 1100 : 900 });
		this.pre = [];
		this.capture = null;
		this.pending = null;
		proc.onaudioprocess = (e) => this.onFrame(e.inputBuffer.getChannelData(0));
		voice.setState(voice.listenState());
		voice.questions.askOpen();
	}

	stop(): void {
		const { voice } = this;
		if (this.proc) this.proc.onaudioprocess = null;
		try {
			this.proc?.disconnect();
			this.src?.disconnect();
			this.mute?.disconnect();
		} catch {}
		this.proc = this.src = this.mute = null;
		if (voice.engine === EngineKind.Cascade) voice.engine = null;
	}

	private onFrame(data: Float32Array): void {
		const { voice } = this;
		const frame = new Float32Array(data);
		const level = rms(frame);
		if (this.capture) this.capture.push(frame);
		else {
			this.pre.push(frame);
			if (this.pre.length > 6) this.pre.shift();
		}
		if (this.manual) return;
		if (voice.turns === Turns.Tap || voice.state === VoiceState.Thinking || voice.state === VoiceState.Paused) return;
		// While our own voice plays, only clearly louder speech counts (echo cancellation is not perfect).
		this.vad.setGain(voice.state === VoiceState.Speaking ? 4 : 1);
		const ev = this.vad.feed(level, performance.now());
		// While ducked: count voiced time, not elapsed time (the VAD's end waits out a long hangover).
		if (voice.ducked && level > this.vad.threshold() && (this.voicedMs += (frame.length / this.rate) * 1000) >= BARGE_MS) voice.hardInterrupt();
		if (ev === SpeechEdge.Start) {
			// Soft barge-in, as in realtime: duck now, stop only if the speech goes on.
			if (voice.state === VoiceState.Speaking) {
				voice.duck();
				this.voicedMs = 0;
			}
			clearTimeout(this.continueTimer);
			if (!this.capture) this.capture = [...this.pre];
			voice.setState(VoiceState.Hearing);
		} else if (ev === SpeechEdge.End && this.capture) void this.endTurn();
	}

	/** Push to talk: starts or ends your turn. */
	manualTurn(): void {
		const { voice } = this;
		if (!this.manual) {
			voice.speech.silence();
			this.manual = voice.talking = true;
			this.capture = [...this.pre];
			voice.sound("listen");
			return voice.setState(VoiceState.Hearing);
		}
		this.manual = voice.talking = false;
		void this.endTurn();
	}

	/** What you said goes on its way to pi even when voice mode ends meanwhile: it was heard ("Got it"). */
	private async endTurn(): Promise<void> {
		const { voice } = this;
		const { questions, deps } = voice;
		// The session you talk to. Another one may be on screen by the time your words are known.
		const agent = this.pending ? this.pending.agent : voice.agent;
		const frames = this.capture || [];
		this.capture = null;
		const n = frames.reduce((s, f) => s + f.length, 0);
		if (n < this.rate * 0.35) {
			if (voice.ducked) {
				voice.unduck();
				return voice.setState(VoiceState.Speaking);
			}
			return voice.setState(voice.listenState());
		}
		voice.sound("heard");
		voice.setState(VoiceState.Thinking);
		const all = new Float32Array(n);
		let o = 0;
		for (const f of frames) {
			all.set(f, o);
			o += f.length;
		}
		// Downsample to 16 kHz: smaller upload, what recognisers want.
		const ratio = this.rate / 16000;
		const out = new Float32Array(Math.floor(n / ratio));
		for (let i = 0; i < out.length; i++) out[i] = all[Math.floor(i * ratio)];
		let text = "";
		try {
			const r = await deps.connection.speechCall("transcribe", { audio: await blobToBase64(wav(out, 16000)), mime: "audio/wav", distill: false }, agent);
			text = String(r.raw || "").trim();
		} catch (e: any) {
			voice.note(`Recognition failed: ${e.message}`);
			voice.sound("failed");
			return voice.setState(voice.listenState());
		}
		if (!text) return voice.setState(voice.listenState());
		text = `${this.pending?.text ?? ""} ${text}`.trim();
		// Over pi's voice: a listening noise, a cough or pi's own echo is not a turn; pi carries on.
		if (voice.ducked) {
			if (isEcho(text, voice.lastSpoken) || isBackchannel(text, questions.any())) {
				voice.unduck();
				return voice.setState(VoiceState.Speaking);
			}
			voice.hardInterrupt();
		}
		voice.heard(text);
		// Trailing "and…" / "um": wait a moment for the rest of the thought.
		if (incomplete(text) && !this.manual && voice.turns === Turns.Open) {
			this.pending = { text, agent };
			voice.setState(VoiceState.Listening);
			this.continueTimer = setTimeout(() => {
				const { pending } = this;
				this.pending = null;
				if (pending) void this.handleUtterance(pending.text, pending.agent);
			}, 2200);
			return;
		}
		this.pending = null;
		await this.handleUtterance(text, agent);
	}

	/** The cascade's own conversation logic: commands, answers to dialogs, then requests to pi. */
	private async handleUtterance(text: string, agent: string | null): Promise<void> {
		const { voice } = this;
		const { questions, tools, events } = voice;
		const { connection } = voice.deps;
		const say = (words: string) => voice.speech.speak(words);
		/** The session changed since you said it: nothing of it is for the one on screen now. */
		const moved = () => voice.agent !== agent;
		const notSent = () => say("The session changed, so I didn't pass that on.");
		questions.rememberHeard(text);
		try {
			const cmd = parseCommand(text);
			if (questions.grace && cancelsGrace(text)) return questions.cancelGrace();
			if (cmd?.kind === CommandKind.End) return voice.close();
			if (cmd?.kind === CommandKind.Help) return say(HELP);
			// "Stop" stops the voice (quiet, below); only "stop pi" / "cancel that" stops pi's work.
			if (cmd?.kind === CommandKind.StopPi) {
				if (moved()) return notSent();
				await tools.run("stop_pi", {});
				return say("Stopped pi.");
			}
			if (cmd?.kind === CommandKind.Quiet) return voice.setState(voice.listenState());
			if (cmd?.kind === CommandKind.Repeat) return say(voice.lastSpoken || "I haven't said anything yet.");
			if (cmd?.kind === CommandKind.Status) return say((await tools.run("pi_status", {})).speech);
			if (cmd && SETTINGS.includes(cmd.kind)) {
				voice.applySetting(cmd.kind);
				return say(cmd.kind === CommandKind.PushToTalk ? "Push to talk. Hold the circle while you talk." : cmd.kind === CommandKind.OpenMic ? "Open mic." : "Okay.");
			}
			if (cmd?.kind === CommandKind.Shorter) {
				voice.attention = Attention.EyesBusy;
				voice.render();
				return say("Okay, shorter.");
			}
			const switching = SWITCH.test(norm(text));
			if (moved() && !switching) return notSent();
			const prompts = moved() ? [] : questions.all();
			if (prompts.length) {
				const p = prompts[0];
				if (/more options/.test(norm(text)) && p.kind === "select") return say(speakPrompt(p, ++questions.optionPage));
				const r = answerFor(p, text);
				if (r.needConfirm !== undefined) return say(`To be safe: say "yes, ${r.needConfirm}" to go ahead, or no.`);
				if (!r.unclear) {
					await connection.call("answer", { id: p.id, value: r.value }, agent);
					return say(r.value === false ? "Okay, no." : r.value === undefined ? "Cancelled." : "Okay.");
				}
				if (p.kind !== "input" && text.split(" ").length < 4) return say(`Sorry. ${speakPrompt(p, questions.optionPage)}`);
			}
			if ((cmd?.kind === CommandKind.More || /^(yes|yeah|sure|ok|okay)\b/.test(norm(text))) && events.more.length) {
				const topic = events.more.shift();
				return say((await tools.run("pi_details", { topic })).speech);
			}
			if (cmd?.kind === CommandKind.More) return say("That's all I have.");
			if (switching) {
				const name = norm(text).replace(SWITCH, "");
				const r = await tools.run("switch_session", { name });
				if (r.ambiguous) return say(`On which computer? ${r.ambiguous.map((x: { machine?: string }) => x.machine).join(", or ")}.`);
				return say(r.error ? `I can't find ${name}.` : `Now on ${r.switched}${r.waiting ? ". It has a question for you" : ""}.`);
			}
			// A request for pi: distil it into what was meant (names grounded in the repo), then send.
			let request = text;
			try {
				const d = await connection.call("distill", { raw: text }, agent);
				if (d.text) request = d.editor || d.text;
			} catch {}
			if (moved()) return notSent();
			const r = await tools.run("ask_pi", { request });
			if (r.error) return say(`I couldn't send that: ${r.error}`);
			events.more = [];
			if (r.delivered === "prompt") return voice.setState(VoiceState.Working);
			return say(r.delivered === "steer" ? "Passed on." : "Queued for after this.");
		} catch (e: any) {
			voice.sound("failed");
			void say(`Something went wrong: ${e.message}`);
		}
	}
}
