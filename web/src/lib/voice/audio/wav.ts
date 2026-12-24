// Audio as the computer takes it: 16-bit mono WAV, and base64.

/** What speech recognition works with. */
const SPEECH_RATE = 16_000;

/** 16-bit mono WAV from samples in -1..1. */
function wavBytes(samples: Float32Array, rate: number): Uint8Array<ArrayBuffer> {
	const bytes = new Uint8Array(44 + samples.length * 2);
	const v = new DataView(bytes.buffer);
	const str = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
	str(0, "RIFF");
	v.setUint32(4, 36 + samples.length * 2, true);
	str(8, "WAVEfmt ");
	v.setUint32(16, 16, true);
	v.setUint16(20, 1, true);
	v.setUint16(22, 1, true);
	v.setUint32(24, rate, true);
	v.setUint32(28, rate * 2, true);
	v.setUint16(32, 2, true);
	v.setUint16(34, 16, true);
	str(36, "data");
	v.setUint32(40, samples.length * 2, true);
	for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 0x7fff, true);
	return bytes;
}

export const wav = (samples: Float32Array, rate: number): Blob => new Blob([wavBytes(samples, rate)], { type: "audio/wav" });

/** Recorded frames as WAV at 16 kHz in base64, averaging down (a cheap low-pass). */
export function speechWav(frames: readonly Float32Array[], rate: number): string {
	const n = frames.reduce((sum, f) => sum + f.length, 0);
	const all = new Float32Array(n);
	let at = 0;
	for (const f of frames) {
		all.set(f, at);
		at += f.length;
	}
	const ratio = Math.max(1, rate / SPEECH_RATE);
	const out = new Float32Array(Math.floor(n / ratio));
	for (let i = 0; i < out.length; i++) {
		const from = Math.floor(i * ratio);
		const to = Math.max(from + 1, Math.floor((i + 1) * ratio));
		let sum = 0;
		for (let j = from; j < to; j++) sum += all[j];
		out[i] = sum / (to - from);
	}
	return base64(wavBytes(out, SPEECH_RATE));
}

function base64(bytes: Uint8Array): string {
	let bin = "";
	for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(bin);
}

export function blobToBase64(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const r = new FileReader();
		r.onload = () => resolve(String(r.result).split(",")[1] || "");
		r.onerror = () => reject(r.error);
		r.readAsDataURL(blob);
	});
}
