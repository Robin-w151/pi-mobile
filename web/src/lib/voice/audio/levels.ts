// How loud it is: for the waveform while you dictate, voice mode's circle, and where speech pauses.

import { audioContext } from "./context.ts";

const BAR_STEP = 4;
const BAR_WIDTH = 2;

/** The level of these samples (root mean square), 0..1. */
export function rms(samples: Float32Array): number {
	let sum = 0;
	for (const x of samples) sum += x * x;
	return Math.sqrt(sum / samples.length);
}

/** Measures a stream; null when the browser can't. */
export function analyserFor(stream: MediaStream): AnalyserNode | null {
	try {
		const c = audioContext();
		const analyser = c.createAnalyser();
		analyser.fftSize = 512;
		c.createMediaStreamSource(stream).connect(analyser);
		return analyser;
	} catch {
		return null;
	}
}

/** The level right now. */
export function levelOf(analyser: AnalyserNode | null): number {
	if (!analyser) return 0;
	const samples = new Float32Array(analyser.fftSize);
	analyser.getFloatTimeDomainData(samples);
	return rms(samples);
}

/** Scrolling level bars, newest on the right, in the canvas's text colour. */
export function drawWave(canvas: HTMLCanvasElement, levels: readonly number[]): void {
	const dpr = window.devicePixelRatio || 1;
	const w = canvas.clientWidth;
	const h = canvas.clientHeight;
	if (!w || !h) return;
	if (canvas.width !== Math.round(w * dpr)) {
		canvas.width = Math.round(w * dpr);
		canvas.height = Math.round(h * dpr);
	}
	const g = canvas.getContext("2d");
	if (!g) return;
	g.setTransform(dpr, 0, 0, dpr, 0, 0);
	g.clearRect(0, 0, w, h);
	g.fillStyle = getComputedStyle(canvas).color;
	const n = Math.floor(w / BAR_STEP);
	for (let i = Math.max(0, levels.length - n); i < levels.length; i++) {
		const v = Math.min(1, Math.sqrt(levels[i]) * 2.2);
		const bar = Math.max(2, v * h);
		const x = w - (levels.length - i) * BAR_STEP;
		g.globalAlpha = 0.35 + 0.65 * v;
		g.beginPath();
		if (g.roundRect) g.roundRect(x, (h - bar) / 2, BAR_WIDTH, bar, 1);
		else g.rect(x, (h - bar) / 2, BAR_WIDTH, bar);
		g.fill();
	}
	g.globalAlpha = 1;
}
