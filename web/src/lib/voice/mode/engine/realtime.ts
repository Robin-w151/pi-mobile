// The realtime engine: a call with a speech model that hears you and talks as pi's voice (docs/voice.md, "Phone").

import { analyserFor, levelOf } from "../../audio/levels.ts";
import { cancelsGrace, CommandKind, isBackchannel, isEcho, parseCommand, SETTINGS, SpeechEdge, Vad } from "../../core.ts";
import type { Conversation } from "./conversation.ts";
import { BARGE_MS, EngineKind, SHORT_TURN_MS, Turns, VoiceState } from "./types.ts";

const CONNECT_MS = 15_000;

/** An event of the realtime API, to it or from it. */
export type RealtimeEvent = { type: string; [key: string]: any };

export class Realtime {
	private readonly voice: Conversation;
	/** The call; null between calls. After an `await` it tells whether that call still goes on. */
	private pc: RTCPeerConnection | null = null;
	private dc: RTCDataChannel | null = null;
	private cancelOpen: (() => void) | undefined;
	/** Measures pi's voice. */
	outAn: AnalyserNode | null = null;
	/** pi's words, while it says them. */
	private saidLive = "";
	private heardLive = "";
	/** A response is being made. */
	private active = false;
	private wantResponse = false;
	private userSpeaking = false;
	/** The tool calls handled, by their id. */
	private calls = new Set<string>();
	private turnStart = 0;
	/** This turn waits for its words: it was short. */
	private shortTurn = false;
	/** This turn began while pi talked. */
	private overlap = false;
	/** The turn detection the bridge set. */
	private serverTurns: unknown;
	/** Runs while the phone finds your turns itself (`clientTurns`), with its VAD and the turn it hears. */
	private vadTimer: ReturnType<typeof setInterval> | null = null;
	private cvad: Vad | null = null;
	private cturn: { voiced: number; interrupted: boolean } | null = null;

	constructor(voice: Conversation) {
		this.voice = voice;
	}

	/** Calls. Throws when that fails; returns early, without a word, when `stop` came first. */
	async start(): Promise<void> {
		const { voice } = this;
		const { stream, deps } = voice;
		if (!stream) return;
		if (!window.RTCPeerConnection) throw new Error("realtime unavailable: no WebRTC in this browser");
		const pc = new RTCPeerConnection();
		this.pc = pc;
		const over = () => this.pc !== pc;
		pc.ontrack = (e) => {
			const remote = deps.remote();
			if (over() || !remote) return;
			remote.srcObject = e.streams[0];
			remote.play().catch(() => {});
			this.outAn = analyserFor(e.streams[0]); // the orb moves with pi's voice
		};
		const track = stream.getAudioTracks()[0];
		track.enabled = !voice.muted && (voice.turns === Turns.Open || voice.talking);
		pc.addTrack(track, stream);
		const dc = pc.createDataChannel("oai-events");
		this.dc = dc;
		this.active = false;
		this.wantResponse = false;
		this.userSpeaking = false;
		this.calls = new Set();
		const opened = new Promise<void>((resolve, reject) => {
			const openTimer = setTimeout(() => reject(new Error("realtime voice did not connect")), CONNECT_MS);
			this.cancelOpen = dc.onopen = () => {
				clearTimeout(openTimer);
				resolve();
			};
		});
		opened.catch(() => {}); // awaited below; if setup fails first, nobody awaits it
		dc.onmessage = (e) => {
			if (over()) return;
			try {
				this.onRealtime(JSON.parse(e.data));
			} catch (err) {
				console.warn("voice event", err);
			}
		};
		pc.onconnectionstatechange = () => {
			if (over() || voice.engine !== EngineKind.Realtime) return;
			if (pc.connectionState === "failed" || pc.connectionState === "closed") this.lost();
		};
		const offer = await pc.createOffer();
		if (over()) return;
		await pc.setLocalDescription(offer);
		if (over()) return;
		const r = await deps.connection.speechCall("voiceSession", { sdp: offer.sdp, mode: voice.attention, persona: deps.voices.picked }, voice.agent);
		if (over()) return;
		await pc.setRemoteDescription({ type: "answer", sdp: r.sdp });
		await opened;
		if (over()) return;
		voice.engine = EngineKind.Realtime;
		this.inject(`[PI] Voice mode started. The developer is following the session "${voice.nameOf(voice.agent)}". ${voice.events.statusLine()} Do not greet; wait for them to speak.`, false);
		voice.setState(voice.listenState());
		voice.questions.askOpen();
	}

	/** The call dropped: basic voice goes on. */
	private lost(): void {
		const { voice } = this;
		this.stop();
		voice.note("Realtime voice dropped; continuing with basic voice.");
		voice.sound("failed");
		voice.cascade.start();
	}

	/** Ends the call, also one that is still being made. */
	stop(): void {
		const { pc, dc, voice } = this;
		this.dc = this.pc = null;
		this.cancelOpen?.();
		if (this.vadTimer) clearInterval(this.vadTimer);
		this.vadTimer = null;
		this.cturn = null;
		try {
			dc?.close();
			pc?.close();
		} catch {}
		const remote = voice.deps.remote();
		if (pc && remote) remote.srcObject = null;
		this.outAn = null;
		if (voice.engine !== EngineKind.Realtime) return;
		voice.unduck();
		voice.engine = null;
	}

	send(ev: RealtimeEvent): void {
		window.PiVoiceDebug?.push({ type: `>${ev.type}`, _t: performance.now() });
		if (this.dc?.readyState === "open") this.dc.send(JSON.stringify(ev));
	}

	/** Tells the voice something; `respond`: it says something about it. */
	inject(text: string, respond: boolean): void {
		this.send({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text }] } });
		if (respond) this.respond();
	}

	/** response.create, deferred while a response is active or the developer is talking. */
	private respond(): void {
		if (this.active || this.userSpeaking) {
			this.wantResponse = true;
			return;
		}
		this.wantResponse = false;
		this.active = true;
		this.send({ type: "response.create" });
	}

	/** Push to talk: starts or ends your turn. */
	toggleTalk(): void {
		const { voice } = this;
		const t = voice.stream?.getAudioTracks()[0];
		if (!t) return;
		voice.talking = !voice.talking;
		t.enabled = voice.talking;
		if (voice.talking && voice.state === VoiceState.Speaking) voice.hardInterrupt();
		if (!voice.talking) {
			this.send({ type: "input_audio_buffer.commit" });
			this.shortTurn = false;
			this.respond();
		}
		voice.sound(voice.talking ? "listen" : "heard");
		voice.setState(voice.talking ? VoiceState.Hearing : VoiceState.Thinking);
	}

	/**
	 * Turn-taking while pi speaks, done on the phone. The realtime server clears pi's audio the
	 * moment its VAD hears anything (whatever interrupt_response says), so a cough or "mm-hmm"
	 * would cut pi off. While pi speaks, server VAD is off and the phone listens: pi's voice ducks
	 * at your first sound, stops after BARGE_MS of voiced speech, and that turn is committed when
	 * you finish; shorter sounds are dropped and pi carries on at full volume.
	 */
	clientTurns(on: boolean): void {
		const { voice } = this;
		if (voice.engine !== EngineKind.Realtime || voice.turns !== Turns.Open || voice.muted) on = false;
		if (on === !!this.vadTimer) return;
		if (on) {
			this.send({ type: "session.update", session: { type: "realtime", audio: { input: { turn_detection: null } } } });
			this.cvad = new Vad({ hangMs: 800, minSpeechMs: 120 });
			this.cturn = null;
			this.vadTimer = setInterval(() => this.clientVadFrame(), 20);
			return;
		}
		clearInterval(this.vadTimer!);
		this.vadTimer = null;
		this.cturn = null;
		// Never leave the session without turn detection: nothing would end your next turn.
		const turns = this.serverTurns || { type: "semantic_vad", eagerness: "auto", create_response: false, interrupt_response: false };
		this.send({ type: "session.update", session: { type: "realtime", audio: { input: { turn_detection: turns } } } });
	}

	private clientVadFrame(): void {
		const { voice, cvad } = this;
		if (!cvad) return;
		const rms = levelOf(voice.micAn);
		const speaking = voice.state === VoiceState.Speaking;
		// Echo cancellation is good, not perfect: over pi's voice only clearly louder speech counts.
		cvad.setGain(speaking ? 3 : 1);
		const e = cvad.feed(rms, performance.now());
		if (e === SpeechEdge.Start) {
			this.cturn = { voiced: 0, interrupted: false };
			this.overlap = speaking;
			if (speaking) voice.duck();
		}
		const t = this.cturn;
		if (t && rms > cvad.threshold()) {
			t.voiced += 20;
			if (!t.interrupted && t.voiced >= BARGE_MS) {
				t.interrupted = true;
				if (voice.state === VoiceState.Speaking) voice.hardInterrupt();
				else voice.setState(VoiceState.Hearing);
			}
		}
		if (e === SpeechEdge.End && t) {
			this.cturn = null;
			if (t.interrupted || voice.state !== VoiceState.Speaking) {
				// Your turn: commit what you said; the server's VAD takes over again. A short sound after pi
				// finished waits for its words like any short turn (a late "mm-hmm" gets no reply).
				this.send({ type: "input_audio_buffer.commit" });
				this.shortTurn = !t.interrupted && t.voiced < 600;
				voice.setState(VoiceState.Thinking);
				if (!this.shortTurn) {
					voice.sound("heard");
					this.respond();
				}
				this.clientTurns(false);
			} else {
				// Short and over pi: "mm-hmm"? a cough? or "stop", "no"? Never drop it unheard. Commit it
				// for its words while pi stays ducked; the transcript decides (backchannel, echo, or a turn).
				this.send({ type: "input_audio_buffer.commit" });
				this.shortTurn = true;
			}
		}
	}

	/** Stops pi's voice at once. */
	cut(): void {
		// The response may be fully generated while its audio still plays: cancel only a live one.
		if (this.active) this.send({ type: "response.cancel" });
		this.send({ type: "output_audio_buffer.clear" });
	}

	private onRealtime(ev: RealtimeEvent): void {
		// Set window.PiVoiceDebug = [] (console or test) to record the realtime events with timestamps.
		window.PiVoiceDebug?.push({ ...ev, _t: performance.now() });
		const { voice } = this;
		switch (ev.type) {
			// While pi is silent the server's semantic VAD finds your turns; while pi speaks the phone
			// does (clientTurns above), because the server cuts pi's audio on any sound at all.
			// The bridge sets turn detection when it creates the call, so it arrives in session.created.
			case "session.created":
			case "session.updated":
				if (ev.session?.audio?.input?.turn_detection && !this.serverTurns) this.serverTurns = ev.session.audio.input.turn_detection;
				break;
			case "input_audio_buffer.speech_started":
				this.userSpeaking = true;
				this.turnStart = performance.now();
				this.overlap = false;
				this.heardLive = "";
				voice.heard("", true);
				voice.setState(VoiceState.Hearing);
				break;
			// Live captions: your words as they are recognised, pi's as they are spoken.
			case "conversation.item.input_audio_transcription.delta":
				this.heardLive += ev.delta || "";
				voice.heard(this.heardLive, true);
				break;
			case "response.output_audio_transcript.delta":
				// A second spoken part in the same response starts a new sentence.
				if (/[.!?]$/.test(this.saidLive) && ev.delta && !/^\s/.test(ev.delta)) this.saidLive += " ";
				this.saidLive += ev.delta || "";
				voice.said(this.saidLive, true);
				break;
			case "input_audio_buffer.speech_stopped": {
				this.userSpeaking = false;
				const dur = performance.now() - this.turnStart;
				// A long turn is a turn: reply now. A short one waits for its words ("stop" or "mm-hmm"?).
				this.shortTurn = dur < SHORT_TURN_MS;
				voice.setState(VoiceState.Thinking);
				if (!this.shortTurn) {
					voice.sound("heard");
					this.respond();
				}
				if (this.wantResponse && !this.active) this.respond();
				break;
			}
			case "conversation.item.input_audio_transcription.completed":
				this.onWords(String(ev.transcript || "").trim());
				break;
			case "response.created":
				this.active = true;
				this.saidLive = "";
				break;
			case "output_audio_buffer.started":
				voice.setState(VoiceState.Speaking);
				this.clientTurns(true);
				break;
			case "output_audio_buffer.stopped":
			case "output_audio_buffer.cleared":
				if (voice.state === VoiceState.Speaking) voice.setState(voice.yieldState());
				if (!this.cturn) this.clientTurns(false);
				break;
			case "response.output_audio_transcript.done":
				voice.lastSpoken = String(ev.transcript || "");
				this.saidLive = "";
				voice.said(voice.lastSpoken);
				break;
			case "response.function_call_arguments.done":
				// Handing a request to pi needs no words ("got it, passing that on"): the working sound
				// says it. Cut whatever the voice was about to say with it, except the one word a lookup
				// gets ("Checking.", packages/pi-speech/src/realtime.ts): that wait would otherwise be silent.
				if (ev.name === "ask_pi" && !/^\s*checking\.?\s*$/i.test(this.saidLive || "")) this.send({ type: "output_audio_buffer.clear" });
				void this.runCall(ev.call_id, ev.name, ev.arguments);
				break;
			case "response.done": {
				this.active = false;
				if (ev.response?.status === "failed") voice.note(`Voice: ${ev.response?.status_details?.error?.message || "response failed"}`);
				if (voice.state === VoiceState.Thinking) voice.setState(voice.listenState());
				if (this.wantResponse) this.respond();
				break;
			}
			case "error":
				if (!/no active response|cancel/i.test(ev.error?.message || "")) voice.note(`Voice: ${ev.error?.message || "error"}`);
				if (/active response/i.test(ev.error?.message || "")) this.wantResponse = true;
				break;
		}
	}

	/** The words of a turn: they decide what a short one was. */
	private onWords(text: string): void {
		const { voice } = this;
		const { questions, deps } = voice;
		this.heardLive = "";
		voice.heard(text);
		const echo = this.overlap && isEcho(text, `${voice.lastSpoken} ${this.saidLive}`);
		questions.rememberHeard(text, echo);
		const answering = questions.any();
		const command = parseCommand(text)?.kind;
		// "Stop" during an undo window cancels the confirmation, not pi's work. First, before anything
		// else makes a reply of it.
		if (questions.grace && !echo && cancelsGrace(text)) {
			this.shortTurn = false;
			if (voice.state === VoiceState.Speaking) voice.hardInterrupt();
			voice.unduck();
			questions.cancelGrace();
			return;
		}
		if (this.shortTurn) {
			this.shortTurn = false;
			// Listening noises, coughs and pi's own voice are not turns: pi carries on.
			if (echo || isBackchannel(text, answering)) {
				voice.unduck();
				if (voice.state === VoiceState.Thinking || voice.state === VoiceState.Hearing) voice.setState(voice.listenState());
				return;
			}
			// "Stop", "shush": the voice stops and says nothing; pi carries on working (rule 7).
			if (command === CommandKind.Quiet) {
				if (voice.state === VoiceState.Speaking) voice.hardInterrupt();
				voice.unduck();
				voice.setState(voice.listenState());
				return;
			}
			if (voice.state === VoiceState.Speaking) voice.hardInterrupt();
			voice.sound("heard");
			this.respond();
		}
		// Instant local "stop pi", before the model has even answered; its own stop_pi is then a no-op. A bare
		// "stop" only stopped the voice (cut above): interrupting the voice never stops pi.
		if (command === CommandKind.StopPi && voice.agent !== null && deps.sessions.agents.get(voice.agent)?.status === "working") deps.connection.call("abort", {}, voice.agent).catch(() => {});
		if (command === CommandKind.End) setTimeout(() => voice.close(), 1200);
		if (!echo && command && SETTINGS.includes(command)) voice.applySetting(command);
	}

	private async runCall(callId: string, name: string, rawArgs: string): Promise<void> {
		const { voice, pc } = this;
		if (!callId || this.calls.has(callId)) return;
		this.calls.add(callId);
		let args = {};
		try {
			args = JSON.parse(rawArgs || "{}");
		} catch {}
		let out: Awaited<ReturnType<typeof voice.tools.run>>;
		try {
			out = await voice.tools.run(name, args);
		} catch (e: any) {
			out = { error: e.message };
		}
		// The call it was made in is over; another one doesn't know it.
		if (this.pc !== pc) return;
		this.send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: callId, output: JSON.stringify(out) } });
		if (name === "ask_pi" && !out.error) {
			// Delegated: say nothing more unless it was queued; the working tick tells them pi is on it.
			if (out.delivered !== "prompt") this.respond();
			else voice.setState(VoiceState.Working);
			return;
		}
		if (name !== "remain_silent") this.respond();
	}
}
