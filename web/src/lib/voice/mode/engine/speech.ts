// Basic voice's speech: the computer's voice when one is configured, else the phone's.

import { chunks } from "../../core.ts";
import { phoneVoice } from "../../settings/personas.ts";
import type { Conversation } from "./conversation.ts";
import { Attention, VoiceState } from "./types.ts";

export class Speech {
	private readonly voice: Conversation;
	/** The computer's audio that plays. */
	private player: HTMLAudioElement | null = null;
	/** Counts what is said, and what is silenced: late audio must not play over the next. */
	private turn = 0;
	/** The one said last. */
	private latest = 0;
	/** Unset once the computer said it has no speech. */
	private serverTts = true;

	constructor(voice: Conversation) {
		this.voice = voice;
	}

	/** Speech must start inside a tap once; later it may start by itself. */
	unlock(): void {
		try {
			speechSynthesis.speak(new SpeechSynthesisUtterance(""));
		} catch {}
	}

	setVolume(volume: number): void {
		if (this.player) this.player.volume = volume;
	}

	/** Stops whatever is speaking: the computer's audio or the phone's synthesis. */
	silence(): void {
		this.turn++;
		speechSynthesis.cancel();
		// Ducked, it was paused, and cancelling alone leaves it so: the next words would wait for ever.
		if (speechSynthesis.paused) speechSynthesis.resume();
		if (this.player) {
			this.player.pause();
			URL.revokeObjectURL(this.player.src);
			this.player = null;
		}
	}

	/** Speaks with the computer's voice when one is configured (voice.ttsUrl or OPENAI_API_KEY), else the phone's. */
	async speak(text: string): Promise<void> {
		const { voice } = this;
		if (voice.closed) return;
		const parts = chunks(text);
		if (!parts.length) return voice.setState(voice.listenState());
		voice.lastSpoken = text;
		voice.said(text);
		this.silence();
		const { turn } = this;
		if (this.serverTts) {
			try {
				const r = await voice.deps.connection.speechCall("speak", { text, persona: voice.deps.voices.picked }, voice.agent);
				if (turn !== this.turn) return;
				const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(r.audio), (c) => c.charCodeAt(0))], { type: r.mime }));
				const player = new Audio(url);
				this.player = player;
				this.latest = turn;
				voice.setState(VoiceState.Speaking);
				player.onended = player.onerror = () => {
					URL.revokeObjectURL(url);
					if (this.player === player) this.player = null;
					this.done(turn);
				};
				await player.play();
				return;
			} catch (e: any) {
				if (turn !== this.turn) return;
				this.player = null;
				// Not configured: stop asking. Other failures: this time only.
				if (/tts unavailable/.test(e.message)) this.serverTts = false;
			}
		}
		this.speakLocal(parts);
	}

	private speakLocal(parts: string[]): void {
		const { voice } = this;
		const persona = voice.deps.voices.current;
		const { turn } = this;
		const phone = phoneVoice(persona, speechSynthesis.getVoices(), navigator.language);
		this.latest = turn;
		voice.setState(VoiceState.Speaking);
		parts.forEach((p, i) => {
			const u = new SpeechSynthesisUtterance(p);
			if (phone) u.voice = phone;
			u.pitch = persona?.phone.pitch ?? 1;
			u.rate = (voice.attention === Attention.EyesBusy ? 1.05 : 1.0) * (persona?.rate ?? 1);
			if (i === parts.length - 1) u.onend = u.onerror = () => this.done(turn);
			speechSynthesis.speak(u);
		});
	}
	/** It was said, or silenced. Not when something else is said by now. */
	private done(turn: number): void {
		const { voice } = this;
		if (turn === this.latest && voice.state === VoiceState.Speaking) voice.setState(voice.yieldState());
	}
}
