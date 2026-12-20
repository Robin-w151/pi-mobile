// Speech recognition on the computer running pi. Three providers:
//   apple  — Apple SpeechAnalyzer through a small Swift helper, compiled once into the state dir.
//            On-device, free, streaming partials, contextual strings. macOS 26+ with Xcode tools.
//   openai — gpt-4o-transcribe with OPENAI_API_KEY (any OS), vocabulary passed as a prompt. Live, it
//            transcribes the recording in pieces of about a minute cut at pauses (piecewiseLive), so a
//            long dictation gets settled text (and a draft, and a transcript on disk) while you talk.
//   local  — the same requests to your own OpenAI-compatible server (`sttUrl`), without any OpenAI key.

import { type ChildProcess, execFile, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { languageOf, type VoiceConfig } from "./config.ts";

const run = promisify(execFile);
const SWIFT_SOURCE = fileURLToPath(new URL("./apple-stt.swift", import.meta.url));

export interface Transcript {
	text: string;
	provider: string;
}

export interface LiveTranscription {
	/** Feed s16le mono PCM at `rate`. */
	write(pcm: Buffer): void;
	/** Ends input; resolves with the full text. */
	end(): Promise<Transcript>;
	cancel(): void;
	/** Everything heard so far (settled segments plus the one still being recognised). */
	onPartial: (text: string) => void;
	/** A segment that will not change any more (providers that stream only), at pauses. */
	onFinal?: (segment: string) => void;
	/** The words heard after the last settled segment, which may still change (providers that stream only). */
	onVolatile?: (tail: string) => void;
}

export interface SttProvider {
	name: "apple" | "openai" | "local";
	/** Transcribes a complete recording (any container ffmpeg or the provider can read). */
	transcribe(audio: Buffer, mime: string, hints: string[], signal?: AbortSignal): Promise<Transcript>;
	/** Streaming recognition with partial results, when supported. */
	live?(rate: number, hints: string[]): LiveTranscription;
}

// ── audio helpers ──────────────────────────────────────────────────────────────────────────────────────────────────

export function extFor(mime: string): string {
	if (/webm/.test(mime)) return "webm";
	if (/ogg/.test(mime)) return "ogg";
	if (/mp4|m4a|aac/.test(mime)) return "m4a";
	if (/wav/.test(mime)) return "wav";
	if (/mpeg|mp3/.test(mime)) return "mp3";
	return "bin";
}

let ffmpegPath: string | null | undefined;
export async function findFfmpeg(): Promise<string | null> {
	if (ffmpegPath !== undefined) return ffmpegPath;
	for (const p of [process.env.PI_SPEECH_FFMPEG, process.env.PI_MOBILE_FFMPEG, "ffmpeg", "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/usr/bin/ffmpeg"]) {
		if (!p) continue;
		try {
			await run(p, ["-version"], { timeout: 4000 });
			return (ffmpegPath = p);
		} catch {}
	}
	return (ffmpegPath = null);
}

/** Writes `audio` to a temp file, converted to 16 kHz mono WAV when ffmpeg is available. */
async function toWavFile(audio: Buffer, mime: string, signal?: AbortSignal): Promise<{ path: string; cleanup: () => void }> {
	const dir = join(tmpdir(), `pi-speech-${randomBytes(6).toString("hex")}`);
	mkdirSync(dir, { recursive: true, mode: 0o700 });
	const cleanup = () => rmSync(dir, { recursive: true, force: true });
	const src = join(dir, `in.${extFor(mime)}`);
	writeFileSync(src, audio);
	if (/wav/.test(mime)) return { path: src, cleanup };
	const ff = await findFfmpeg();
	if (!ff) return { path: src, cleanup };
	const out = join(dir, "in.wav");
	try {
		await run(ff, ["-loglevel", "error", "-i", src, "-ar", "16000", "-ac", "1", out], { timeout: 30_000, signal });
		return { path: out, cleanup };
	} catch (e) {
		cleanup();
		if (signal?.aborted) throw e;
		throw new Error(`could not decode the recording: ${String((e as any)?.stderr || e).trim().slice(0, 200)}`);
	}
}

/** `audio` as 16 kHz mono WAV, or null when there is no ffmpeg here to convert it. */
async function convertToWav(audio: Buffer, mime: string, signal?: AbortSignal): Promise<Buffer | null> {
	if (!(await findFfmpeg())) return null;
	const file = await toWavFile(audio, mime, signal);
	try {
		return readFileSync(file.path);
	} finally {
		file.cleanup();
	}
}

/** Peak level (0..1) of a recording in any format ffmpeg reads; undefined when it can't be decoded. */
export async function audioPeak(audio: Buffer, mime: string): Promise<number | undefined> {
	const ff = await findFfmpeg();
	if (!ff) return undefined;
	const file = await toWavFile(audio, mime).catch(() => undefined);
	if (!file) return undefined;
	try {
		const pcm = await new Promise<Buffer>((resolve, reject) =>
			execFile(ff, ["-loglevel", "error", "-i", file.path, "-ac", "1", "-f", "s16le", "-"], { encoding: "buffer", maxBuffer: 64 * 1024 * 1024, timeout: 30_000 }, (e, out) =>
				e ? reject(e) : resolve(out as Buffer),
			),
		);
		let peak = 0;
		for (let i = 0; i + 1 < pcm.length; i += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)));
		return peak / 32768;
	} catch {
		return undefined;
	} finally {
		file.cleanup();
	}
}

/** Wraps raw s16le mono PCM in a WAV header. */
export function pcmToWav(pcm: Buffer, rate: number): Buffer {
	const h = Buffer.alloc(44);
	h.write("RIFF", 0);
	h.writeUInt32LE(36 + pcm.length, 4);
	h.write("WAVEfmt ", 8);
	h.writeUInt32LE(16, 16);
	h.writeUInt16LE(1, 20);
	h.writeUInt16LE(1, 22);
	h.writeUInt32LE(rate, 24);
	h.writeUInt32LE(rate * 2, 28);
	h.writeUInt16LE(2, 32);
	h.writeUInt16LE(16, 34);
	h.write("data", 36);
	h.writeUInt32LE(pcm.length, 40);
	return Buffer.concat([h, pcm]);
}

// ── Apple SpeechAnalyzer ────────────────────────────────────────────────────────────────────────────────────────

let appleBuild: Promise<string> | undefined;

/** Compiles the helper once per source version into `<stateDir>/bin`. */
export function appleHelper(stateDir: string): Promise<string> {
	appleBuild ??= (async () => {
		if (process.platform !== "darwin") throw new Error("Apple speech recognition needs macOS");
		const source = readFileSync(SWIFT_SOURCE);
		const hash = createHash("sha256").update(source).digest("hex").slice(0, 12);
		const dir = join(stateDir, "bin");
		const bin = join(dir, `apple-stt-${hash}`);
		if (existsSync(bin)) return bin;
		mkdirSync(dir, { recursive: true, mode: 0o700 });
		const tmp = `${bin}.${process.pid}.tmp`;
		try {
			await run("xcrun", ["swiftc", "-parse-as-library", "-O", SWIFT_SOURCE, "-o", tmp], { timeout: 180_000 });
		} catch (e: any) {
			throw new Error(
				`could not build the on-device recogniser (needs macOS 26 and Xcode command line tools: xcode-select --install): ${String(e?.stderr || e?.message || e).trim().slice(0, 300)}`,
			);
		}
		renameSync(tmp, bin);
		return bin;
	})();
	appleBuild.catch(() => {
		appleBuild = undefined;
	});
	return appleBuild;
}

function parseLines(child: ChildProcess, onLine: (obj: any) => void): void {
	const rl = createInterface({ input: child.stdout! });
	rl.on("line", (line) => {
		try {
			onLine(JSON.parse(line));
		} catch {}
	});
}

let prewarmed = false;

/**
 * Builds the on-device recogniser and installs its speech model in the background, once per
 * process, so the first dictation starts instantly instead of after a compile and a download.
 */
export function prewarmApple(stateDir: string, locale?: string): void {
	if (prewarmed || process.platform !== "darwin") return;
	prewarmed = true;
	appleHelper(stateDir)
		.then((bin) => {
			const child = spawn(bin, ["check", ...(locale ? ["--locale", locale] : [])], { stdio: "ignore" });
			child.on("error", () => {});
			child.unref();
		})
		.catch(() => {});
}

export function appleProvider(stateDir: string, locale?: string): SttProvider {
	const common = (hints: string[]) => [...(hints.length ? ["--words", hints.join("\n")] : []), ...(locale ? ["--locale", locale] : [])];
	return {
		name: "apple",
		async transcribe(audio, mime, hints, signal) {
			const bin = await appleHelper(stateDir);
			const file = await toWavFile(audio, mime);
			try {
				const { stdout } = await run(bin, ["file", file.path, ...common(hints)], { timeout: 120_000, signal, maxBuffer: 8 * 1024 * 1024 });
				const out = JSON.parse(stdout.trim().split("\n").pop() || "{}");
				if (out.error) throw new Error(out.error);
				return { text: String(out.text ?? ""), provider: "apple" };
			} catch (e: any) {
				const msg = (() => {
					try {
						return JSON.parse(String(e?.stdout ?? "").trim().split("\n").pop() || "{}").error;
					} catch {
						return undefined;
					}
				})();
				throw new Error(msg || e?.message || String(e));
			} finally {
				file.cleanup();
			}
		},
		live(rate, hints) {
			let child: ChildProcess | undefined;
			let queued: Buffer[] = [];
			let ended = false;
			let cancelled = false;
			let finals = "";
			let failure: string | undefined;
			let resolveDone!: (t: Transcript) => void;
			let rejectDone!: (e: Error) => void;
			const done = new Promise<Transcript>((res, rej) => {
				resolveDone = res;
				rejectDone = rej;
			});
			done.catch(() => {});
			const live: LiveTranscription = {
				onPartial: () => {},
				write(pcm) {
					if (ended || cancelled) return;
					if (child?.stdin?.writable) child.stdin.write(pcm);
					else queued.push(pcm);
				},
				end() {
					ended = true;
					if (child) child.stdin?.end();
					return done;
				},
				cancel() {
					cancelled = true;
					child?.kill();
					rejectDone(new Error("cancelled"));
				},
			};
			// Audio is buffered while the helper starts (or compiles on first use), so nothing is lost.
			appleHelper(stateDir).then(
				(bin) => {
					if (cancelled) return;
					child = spawn(bin, ["stream", "--rate", String(rate), ...common(hints)], { stdio: ["pipe", "pipe", "ignore"] });
					child.stdin!.on("error", () => {});
					parseLines(child, (o) => {
						// The helper sends only the unsettled words; everything heard is the settled text plus those.
						if (typeof o.volatile === "string") {
							live.onVolatile?.(o.volatile);
							live.onPartial(`${finals} ${o.volatile}`.trim());
						} else if (typeof o.partial === "string") live.onPartial(o.partial);
						else if (typeof o.final === "string") {
							finals = `${finals} ${o.final}`.trim();
							if (o.final.trim()) live.onFinal?.(o.final.trim());
							live.onVolatile?.("");
							live.onPartial(finals);
						} else if (o.done) resolveDone({ text: String(o.text ?? finals), provider: "apple" });
						else if (o.error) failure = String(o.error);
					});
					child.on("close", (code) => {
						if (code === 0) resolveDone({ text: finals, provider: "apple" });
						else rejectDone(new Error(failure || `recogniser exited with ${code}`));
					});
					for (const b of queued) child.stdin!.write(b);
					queued = [];
					if (ended) child.stdin!.end();
				},
				(e) => rejectDone(e),
			);
			return live;
		},
	};
}

// ── OpenAI ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export function openaiProvider(apiKey: string, fetchImpl: typeof fetch = fetch): SttProvider {
	return transcriptionProvider({ name: "openai", label: "OpenAI transcription", base: "https://api.openai.com/v1", key: apiKey, model: "gpt-4o-transcribe" }, fetchImpl);
}

/**
 * How long a transcription may take before it is given up: a minute (a local server may first load its
 * model), plus about two seconds per second of 16 kHz WAV.
 */
export const ANSWER_WITHIN_MS = 60_000;
const answerWithin = (base: number, bytes: number) => base + bytes / 16;

/** Your own OpenAI-compatible server (`sttUrl`). */
export function localProvider(config: VoiceConfig, fetchImpl: typeof fetch = fetch, answerWithinMs = ANSWER_WITHIN_MS): SttProvider {
	if (!config.sttModel) throw new Error("speech recognition needs sttModel: the id of the speech model on your server (sttUrl)");
	return transcriptionProvider(
		{
			name: "local",
			label: "Local transcription",
			base: String(config.sttUrl).replace(/\/+$/, ""),
			key: config.sttKey,
			model: config.sttModel,
			// Only when `locale` says so: unlike voice mode, no guess from the system language here. A
			// local model detects the language itself, and a wrong hint is worse than none.
			language: languageOf(config.locale),
			toWav: true,
			answerWithinMs,
		},
		fetchImpl,
	);
}

interface TranscriptionTarget {
	name: "openai" | "local";
	/** What error messages call it. */
	label: string;
	base: string;
	key?: string;
	model: string;
	language?: string;
	/** Convert phone recordings (WebM, MP4) to WAV first when ffmpeg is here: not every server can read them. */
	toWav?: boolean;
	/** Base time to answer in (see ANSWER_WITHIN_MS). */
	answerWithinMs?: number;
}

function transcriptionProvider(target: TranscriptionTarget, fetchImpl: typeof fetch): SttProvider {
	const provider: SttProvider = {
		name: target.name,
		async transcribe(audio, mime, hints, signal) {
			if (target.toWav && !/wav/.test(mime || "wav")) {
				const wav = await convertToWav(audio, mime, signal);
				if (wav) [audio, mime] = [wav, "audio/wav"];
			}
			// A server that takes the request and never answers would leave the dictation waiting for good.
			const ms = Math.round(answerWithin(target.answerWithinMs ?? ANSWER_WITHIN_MS, audio.length));
			const timeout = AbortSignal.timeout(ms);
			const fd = new FormData();
			fd.append("file", new Blob([new Uint8Array(audio)], { type: mime || "audio/wav" }), `audio.${extFor(mime)}`);
			fd.append("model", target.model);
			if (target.language) fd.append("language", target.language);
			// The prompt biases recognition toward these names; it is not an instruction.
			if (hints.length) fd.append("prompt", `Software development dictation. Names: ${hints.slice(0, 80).join(", ")}`.slice(0, 2000));
			let res: Response;
			let body: any;
			try {
				res = await fetchImpl(`${target.base}/audio/transcriptions`, {
					method: "POST",
					headers: target.key ? { authorization: `Bearer ${target.key}` } : {},
					body: fd,
					signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
				});
				body = await res.json().catch(() => ({}));
			} catch (e) {
				if (timeout.aborted && !signal?.aborted) throw new Error(`${target.label}: no answer within ${Math.round(ms / 1000)} s`);
				throw e;
			}
			if (!res.ok) throw new Error(`${target.label}: ${body?.error?.message ?? (typeof body?.detail === "string" ? body.detail : `HTTP ${res.status}`)}`);
			const text = String(body.text ?? "");
			// On near-silent audio the transcriber can return its prompt as the transcript; that is no speech.
			return { text: /Software development dictation\. Names:/i.test(text) ? "" : text, provider: target.name };
		},
		// No streaming over plain HTTP: pieces of about a minute, cut at pauses, each transcribed as it ends.
		live(rate, hints) {
			return piecewiseLive(async (wav, signal) => (await provider.transcribe(wav, "audio/wav", hints, signal)).text, rate, target.name);
		},
	};
	return provider;
}

/** A piece is cut at the first pause after this much audio… */
export const PIECE_MIN_MS = 50_000;
/** …or, with no pause, at the quietest moment of its last PIECE_SEARCH_MS once it is this long. */
export const PIECE_MAX_MS = 75_000;
const PIECE_SEARCH_MS = 15_000;
/** This much audio below VOICE_LEVEL is a pause. */
const PIECE_PAUSE_MS = 700;
/** Peak level of speech (as dictation's level meter counts it). */
const VOICE_LEVEL = 0.04;
/** A piece that never gets above this (about -46 dBFS) is silence: it isn't sent. */
const QUIET_PIECE = 0.005;

/** Peak level of an s16le chunk, 0..1. */
function peakOf(pcm: Buffer): number {
	let peak = 0;
	for (let i = 0; i + 1 < pcm.length; i += 2) {
		const v = Math.abs(pcm.readInt16LE(i));
		if (v > peak) peak = v;
	}
	return peak / 32768;
}

/**
 * Live recognition with a recogniser that only transcribes whole recordings: the PCM is cut into
 * pieces of about a minute at pauses (PIECE_MIN_MS..PIECE_MAX_MS), each transcribed as soon as it
 * ends (concurrently, delivered in order). Each piece's text is a final (`onFinal`) and everything so
 * far a partial; `end()` transcribes the rest and resolves with all of it. A piece that fails is tried
 * once more; if it fails again, `end()` rejects (the pieces before it were already delivered).
 */
export function piecewiseLive(
	transcribe: (wav: Buffer, signal: AbortSignal) => Promise<string>,
	rate: number,
	provider: string,
	opts: { minMs?: number; maxMs?: number } = {},
): LiveTranscription {
	const minMs = opts.minMs ?? PIECE_MIN_MS;
	const maxMs = opts.maxMs ?? PIECE_MAX_MS;
	const perMs = (rate * 2) / 1000;
	const ctrl = new AbortController();
	let chunks: { pcm: Buffer; level: number }[] = [];
	let bytes = 0;
	let quiet = 0;
	let ended = false;
	let chain: Promise<void> = Promise.resolve();
	const finals: string[] = [];
	let failure: unknown;
	const attempt = async (wav: Buffer): Promise<string> => {
		try {
			return await transcribe(wav, ctrl.signal);
		} catch (e) {
			if (ctrl.signal.aborted) throw e;
			await new Promise((r) => setTimeout(r, 1000));
			return transcribe(wav, ctrl.signal);
		}
	};
	/** Sends chunks[0..n) as one piece; the rest starts the next one. */
	const cut = (n: number) => {
		const piece = chunks.slice(0, n);
		chunks = chunks.slice(n);
		bytes = chunks.reduce((s, c) => s + c.pcm.length, 0);
		quiet = 0;
		if (!piece.some((c) => c.level >= QUIET_PIECE)) return;
		const job = attempt(pcmToWav(Buffer.concat(piece.map((c) => c.pcm)), rate));
		job.catch(() => {});
		chain = chain.then(async () => {
			try {
				const text = (await job).replace(/\s+/g, " ").trim();
				if (!text || ctrl.signal.aborted) return;
				finals.push(text);
				live.onFinal?.(text);
				live.onPartial(finals.join(" "));
			} catch (e) {
				failure ??= e;
			}
		});
	};
	const live: LiveTranscription = {
		onPartial: () => {},
		write(pcm) {
			if (ended || ctrl.signal.aborted || !pcm.length) return;
			const level = peakOf(pcm);
			chunks.push({ pcm, level });
			bytes += pcm.length;
			quiet = level < VOICE_LEVEL ? quiet + pcm.length : 0;
			const ms = bytes / perMs;
			if (ms >= minMs && quiet >= PIECE_PAUSE_MS * perMs) return cut(chunks.length);
			if (ms < maxMs) return;
			// No pause: cut after the quietest chunk of the last stretch (the latest of equals).
			let best = chunks.length - 1;
			for (let i = chunks.length - 1, at = bytes; i >= 0 && at >= (maxMs - PIECE_SEARCH_MS) * perMs; at -= chunks[i]!.pcm.length, i--)
				if (chunks[i]!.level < chunks[best]!.level) best = i;
			cut(best + 1);
		},
		async end() {
			if (!ended) {
				ended = true;
				cut(chunks.length);
			}
			await chain;
			if (ctrl.signal.aborted) throw new Error("cancelled");
			if (failure) throw failure instanceof Error ? failure : new Error(String(failure));
			return { text: finals.join(" "), provider };
		},
		cancel() {
			ctrl.abort();
		},
	};
	return live;
}

/**
 * The configured provider, or the first usable one: your own server (`sttUrl`, also on a Mac), Apple on
 * macOS, else OpenAI with a key.
 */
export function chooseStt(config: VoiceConfig | undefined, stateDir: string, env = process.env): SttProvider {
	const want = config?.stt ?? "auto";
	const key = env.OPENAI_API_KEY;
	if (want === "local" || (want === "auto" && config?.sttUrl)) {
		if (!config?.sttUrl) throw new Error('speech recognition "local" needs sttUrl: the /v1 address of your speech server');
		return localProvider(config);
	}
	if (want === "openai" || (want === "auto" && process.platform !== "darwin")) {
		if (!key) throw new Error("speech recognition needs your own server (sttUrl) or OPENAI_API_KEY on this system (or macOS 26 for on-device recognition)");
		return openaiProvider(key);
	}
	return appleProvider(stateDir, config?.locale);
}
