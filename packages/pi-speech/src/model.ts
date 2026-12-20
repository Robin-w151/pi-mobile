// One quick text completion for voice work (intent distillation, spoken briefs, live drafting), on
// the model selected for the session unless the voice `model` setting names another. The one
// exception: a call with a deadline (`quick`, a spoken sentence the voice is waiting for) may go to a
// fast model of the same provider when the session's model is a remote one. Never on a local server:
// there another model means swapping models on every call.

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

/** A fast tier by name: whole words only ("gemini" is not "mini"). */
const FAST = /(?:^|[^a-z])(?:haiku|mini|flash|lite|luna|spark|fast|small)(?:[^a-z]|$)/i;

interface ModelLike {
	provider: string;
	id: string;
	name?: string;
	input?: string[];
	/** Thinks before answering (pi's model metadata). */
	reasoning?: boolean;
	/** The model's own output limit. */
	maxTokens?: number;
	/** Where its API is served (pi's model metadata). */
	baseUrl?: string;
}

/**
 * Served on this machine or the local network (loopback, private and Tailscale addresses, `.local`,
 * `.ts.net`, a bare host name), where another model would be loaded in place of this one.
 */
export function isLocalModel(m: ModelLike): boolean {
	if (!m.baseUrl) return false;
	let host: string;
	try {
		host = new URL(m.baseUrl).hostname.toLowerCase().replace(/^\[|\]$/g, "");
	} catch {
		return false;
	}
	if (host === "localhost" || host === "::1" || host === "0.0.0.0" || (!host.includes(".") && !host.includes(":"))) return true;
	if (/\.(local|localhost|internal|lan|home\.arpa|ts\.net)$/.test(host)) return true;
	if (/^f[cd][0-9a-f]{2}:/.test(host) || /^fe80:/.test(host)) return true;
	const ip = host.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
	if (!ip) return false;
	const [a, b] = [Number(ip[1]), Number(ip[2])];
	return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
}

/**
 * Room for thinking on top of a call's output budget. `reasoning: "minimal"` is asked for, but an
 * OpenAI-compatible server may ignore it (a local Qwen thinks by default), and thinking counts against
 * `maxTokens`: without this a 120-token read-back would end before any text.
 */
export const THINKING_ALLOWANCE = 2048;

/** The output budget for `model`: `wanted`, plus room to think on a reasoning model, within its own limit. */
export function outputBudget(model: ModelLike, wanted: number): number {
	const n = model.reasoning ? wanted + THINKING_ALLOWANCE : wanted;
	return model.maxTokens ? Math.min(n, model.maxTokens) : n;
}

/** Text completion: `(system, user) → text`. Injectable so tests and alternative hosts need no model. */
export type Complete = (
	system: string,
	user: string,
	/** `quick`: something waits for this on a deadline (a spoken sentence), so speed beats depth. */
	opts?: { signal?: AbortSignal; maxTokens?: number; quick?: boolean },
) => Promise<string>;

function textOf(msg: any): string {
	return ((msg.content ?? []) as any[])
		.filter((b) => b.type === "text")
		.map((b) => b.text)
		.join("")
		.trim();
}

/** The answer's text; an answer that thought but said nothing is a model failure, not an empty answer. */
function answerOf(msg: any): string {
	const text = textOf(msg);
	if (!text && ((msg.content ?? []) as any[]).some((b) => b.type === "thinking")) {
		throw Object.assign(new Error(msg.stopReason === "length" ? "the model used its output on thinking" : "the model only thought"), { model: true });
	}
	return text;
}

/**
 * A `Complete` on the session's own model (the one the developer chose for the work), for the few
 * calls where quality beats speed, such as checking a finished draft against the whole transcript.
 */
export function sessionComplete(ctx: () => ExtensionContext): Complete {
	return async (system, user, opts) => {
		const c = ctx();
		const model = c.model as any;
		if (!model) throw new Error("no session model");
		const stream = (c.modelRegistry as any).streamSimple(
			model,
			{ systemPrompt: system, messages: [{ role: "user", content: [{ type: "text", text: user }], timestamp: Date.now() }] },
			{ reasoning: "minimal", maxTokens: outputBudget(model, opts?.maxTokens ?? 4000), signal: opts?.signal, cacheRetention: "none" },
		);
		const msg = await stream.result();
		if (msg.stopReason === "aborted" || opts?.signal?.aborted) throw new Error("aborted");
		if (msg.stopReason === "error") throw new Error(msg.errorMessage || "model error");
		return answerOf(msg);
	};
}

/**
 * Voice model candidates, best first: an explicit `provider/id` preference, then the session's own
 * model. Only without a session model does the first available one stand in. For a `quick` call on a
 * remote session model, fast models of the same provider come before the session's own.
 */
export function voiceModelCandidates(available: readonly ModelLike[], current: ModelLike | undefined, preferred?: string, quick = false): ModelLike[] {
	const out: ModelLike[] = [];
	const add = (m: ModelLike | undefined) => {
		if (m && !out.some((x) => x.provider === m.provider && x.id === m.id)) out.push(m);
	};
	if (preferred) {
		const [p, ...rest] = preferred.split("/");
		add(available.find((m) => m.provider === p && m.id === rest.join("/")));
	}
	if (quick && current && !isLocalModel(current)) {
		for (const m of available) if (m.provider === current.provider && (FAST.test(m.id) || FAST.test(m.name ?? ""))) add(m);
	}
	add(current ?? available[0]);
	return out;
}

const key = (m: ModelLike) => `${m.provider}/${m.id}`;

/**
 * A `Complete` backed by pi's model registry, using the session's own credentials. A preferred model
 * that fails (not offered on this account, no quota) is skipped for ten minutes for the session's,
 * then tried first again: one bad moment doesn't set the `model` setting aside for good.
 */
export function registryComplete(ctx: () => ExtensionContext, preferred?: () => string | undefined): Complete {
	const failed = new Map<string, number>();
	return async (system, user, opts) => {
		const c = ctx();
		const registry = c.modelRegistry as any;
		const scoped = (c.scopedModels ?? []).map((s: any) => s.model).filter(Boolean);
		const available: any[] = scoped.length ? scoped : (registry.getAvailable?.() ?? []);
		const now = Date.now();
		let candidates = voiceModelCandidates(available, c.model as any, preferred?.(), opts?.quick).filter((m) => !(failed.get(key(m))! > now));
		if (!candidates.length && c.model) candidates = [c.model as any];
		if (!candidates.length) throw new Error("no model available for voice");
		let lastError: unknown;
		for (const model of candidates.slice(0, 4)) {
			try {
				const stream = registry.streamSimple(
					model,
					{ systemPrompt: system, messages: [{ role: "user", content: [{ type: "text", text: user }], timestamp: Date.now() }] },
					{ reasoning: "minimal", maxTokens: outputBudget(model, opts?.maxTokens ?? 1500), signal: opts?.signal, cacheRetention: "none" },
				);
				const msg = await stream.result();
				if (msg.stopReason === "aborted" || opts?.signal?.aborted) throw new Error("aborted");
				if (msg.stopReason === "error") throw Object.assign(new Error(msg.errorMessage || "voice model error"), { model: true });
				return answerOf(msg);
			} catch (e: any) {
				if (opts?.signal?.aborted) throw e;
				lastError = e;
				failed.set(key(model), Date.now() + 10 * 60_000);
			}
		}
		throw lastError instanceof Error ? lastError : new Error(String(lastError));
	};
}
