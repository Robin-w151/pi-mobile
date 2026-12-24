// Listens to a recording beside its recorder, and cuts what it hears into chunks for the computer.

import { Chunker } from "./chunker.ts";
import { rms } from "./levels.ts";
import { speechWav } from "./wav.ts";

export interface CaptureOptions {
	stream: MediaStream;
	context: AudioContext;
	minMs?: number;
	maxMs?: number;
	/** A chunk ended at a pause: WAV in base64. */
	oncut: (audio: string) => void;
}

export class Capture {
	private frames: Float32Array[] = [];
	private readonly rate: number;
	private readonly source: MediaStreamAudioSourceNode;
	// Kept here: a node nothing refers to may stop.
	private readonly processor: ScriptProcessorNode;
	private readonly mute: GainNode;

	constructor({ stream, context, minMs, maxMs, oncut }: CaptureOptions) {
		this.rate = context.sampleRate;
		this.source = context.createMediaStreamSource(stream);
		this.processor = context.createScriptProcessor(4096, 1, 1);
		this.mute = context.createGain();
		this.mute.gain.value = 0;
		this.source.connect(this.processor);
		this.processor.connect(this.mute).connect(context.destination);
		const chunker = new Chunker({ minMs, maxMs });
		this.processor.onaudioprocess = (e) => {
			const frame = new Float32Array(e.inputBuffer.getChannelData(0));
			this.frames.push(frame);
			if (!chunker.feed(rms(frame), (frame.length / this.rate) * 1000)) return;
			// Encoded now: a third of the memory.
			const audio = this.take();
			if (audio) oncut(audio);
		};
	}

	/** What was heard since the last cut, once. */
	take(): string | undefined {
		if (!this.frames.length) return;
		const audio = speechWav(this.frames, this.rate);
		this.frames = [];
		return audio;
	}
	/** Stops listening. What was heard stays for `take`. */
	stop(): void {
		this.processor.onaudioprocess = null;
		try {
			this.source.disconnect();
			this.processor.disconnect();
			this.mute.disconnect();
		} catch {}
	}
}
