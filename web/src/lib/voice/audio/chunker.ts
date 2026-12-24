import { Vad } from "../core.ts";

/**
 * Where a long dictation is cut into chunks for the computer to recognise while you talk: at the
 * first pause after `minMs` of audio, or at `maxMs` regardless, so a chunk ends between words where
 * it can. `feed(rms, frameMs)` is true when the chunk should end after this frame.
 */
export class Chunker {
	minMs: number;
	maxMs: number;
	pauseMs: number;
	vad: Vad;
	t: number;
	ms: number;
	quietMs: number;

	constructor(o: { minMs?: number; maxMs?: number; pauseMs?: number } = {}) {
		this.minMs = o.minMs ?? 10_000;
		this.maxMs = o.maxMs ?? 15_000;
		this.pauseMs = o.pauseMs ?? 300;
		this.vad = new Vad({ hangMs: this.pauseMs, minSpeechMs: 120 });
		this.t = 0;
		this.ms = 0;
		this.quietMs = 0;
	}
	feed(rms: number, frameMs: number): boolean {
		this.t += frameMs;
		this.ms += frameMs;
		const quiet = rms <= this.vad.threshold();
		this.vad.feed(rms, this.t); // keeps the noise floor current
		this.quietMs = quiet ? this.quietMs + frameMs : 0;
		if (this.ms >= this.maxMs || (this.ms >= this.minMs && this.quietMs >= this.pauseMs)) {
			this.ms = 0;
			this.quietMs = 0;
			return true;
		}
		return false;
	}
}
