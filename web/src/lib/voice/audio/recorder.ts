// Records a dictation as one piece, which is the fallback for everything else made of it.

import { analyserFor, levelOf } from "./levels.ts";
import { release } from "./microphone.ts";

/** How often the recorder hands over what it has. */
const SLICE_MS = 250;

function recorderMime(): string {
	const types = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"];
	return types.find((t) => window.MediaRecorder?.isTypeSupported?.(t)) ?? "";
}

export class Recording {
	readonly stream: MediaStream;
	readonly started: number;
	/** The levels so far, for the waveform. */
	readonly levels: number[] = [];
	private readonly recorder: MediaRecorder;
	private readonly slices: Blob[] = [];
	/** The recorder has handed over everything. The browser may end it by itself, when the microphone is taken away. */
	private readonly ended: Promise<unknown>;
	private analyser: AnalyserNode | null = null;

	/** Starts recording at once. */
	constructor(stream: MediaStream) {
		this.stream = stream;
		const mimeType = recorderMime();
		this.recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
		this.recorder.ondataavailable = (e) => {
			if (e.data.size) this.slices.push(e.data);
		};
		this.ended = new Promise((r) => (this.recorder.onstop = r));
		this.recorder.start(SLICE_MS);
		this.started = Date.now();
	}

	/** Starts the levels. After recording has begun: that comes first. */
	measure(): void {
		this.analyser = analyserFor(this.stream);
	}
	/** Notes the level right now. */
	listen(): void {
		this.levels.push(levelOf(this.analyser));
	}
	/** Ends the recording, turns the microphone off and returns everything recorded. */
	async stop(): Promise<Blob> {
		if (this.recorder.state !== "inactive") this.recorder.stop();
		await this.ended;
		release(this.stream);
		this.analyser = null;
		return new Blob(this.slices, { type: this.recorder.mimeType || "audio/webm" });
	}
}
