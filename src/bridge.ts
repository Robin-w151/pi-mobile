// The bridge runs inside one pi session: it publishes the session's activity to the hub,
// serves snapshots, executes remote commands, and lets a phone answer extension dialogs.

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { ExtensionAPI, ExtensionContext, SessionCompactEvent } from "@earendil-works/pi-coding-agent";
import { randomId } from "./crypto.ts";
import { actionKey, Once } from "./once.ts";

/** Phone requests that change the session: run at most once per idempotency key. */
const ACTIONS = new Set(["send", "answer", "abort", "setModel", "setThinking", "setWebSearch", "compact", "spawn", "rename", "close", "redo", "resume"]);
import { HubLink, type LinkState } from "./link.ts";
import {
	type AgentEvent,
	type AgentInfo,
	ATTACHED_FILE_MAX,
	type CompactReason,
	ATTACHED_TOTAL_MAX,
	branchToItems,
	clip,
	contentText,
	findImage,
	findToolOutput,
	findUserMessage,
	type Item,
	messageToItem,
	type Prompt,
	redoContent,
	type Status,
	type UserImage,
	splitAttachedFiles,
	taskOf,
	toolTitle,
	withAttachedFiles,
} from "./protocol.ts";
import { listDocuments, readDocument } from "./documents.ts";
import { type Config, stateDir } from "./store.ts";
import { inHerdr, sessionFolder, spawnPi, startableModel } from "./herdr.ts";
import { settleTrust } from "./project-trust.ts";
import { isTrust } from "./trust.ts";
import { CLOSE_DESCRIPTION } from "./close.ts";
import { closedSessions, customSessionDir, openSessions } from "./closed-sessions.ts";
import { resumeSession } from "./resume.ts";
import { dropRedo, queueRedo, REDO_DESCRIPTION, redoTiming } from "./redo.ts";
import type { WebSearch } from "./websearch.ts";
import type { VoiceHost } from "../packages/pi-speech/src/host.ts";
import { countWord, describeActivity, firstSentences, speakable } from "../packages/pi-speech/src/speech.ts";

const AGENT_KEY = Symbol.for("pilark.agent");
const COUNTER_KEY = Symbol.for("pilark.counter");
const BRIDGE_KEY = Symbol.for("pilark.bridge");
const PATCHED = Symbol.for("pilark.patched");
const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh"];

type G = typeof globalThis & { [AGENT_KEY]?: string; [BRIDGE_KEY]?: Bridge; [COUNTER_KEY]?: number };

/**
 * Per-process event counter, monotonic across bridges. A snapshot reports the last value, so a
 * phone merging a snapshot with live events drops exactly those already reflected in it.
 */
function eventCounter(next: boolean): number {
	const g = globalThis as G;
	g[COUNTER_KEY] = (g[COUNTER_KEY] ?? 0) + (next ? 1 : 0);
	return g[COUNTER_KEY];
}

/** Stable per process, so a phone keeps following this terminal across /new and /resume. */
export function agentId(): string {
	const g = globalThis as G;
	g[AGENT_KEY] ??= randomId(6);
	return g[AGENT_KEY];
}

function activeBridge(): Bridge | undefined {
	const b = (globalThis as G)[BRIDGE_KEY];
	return b?.isLinked ? b : undefined;
}

interface OpenPrompt {
	prompt: Prompt;
	answer: (value: unknown) => void;
}

interface RunningTool {
	id: string;
	name: string;
	title: string;
	output: string;
	lastSent: number;
	timer?: NodeJS.Timeout;
}

export class Bridge {
	private link: HubLink;
	private ctx: ExtensionContext;
	private status: Status = "idle";
	private prompts = new Map<string, OpenPrompt>();
	private terminalPrompt = 0;
	private streamKey?: string;
	private partial: unknown;
	private streamBuf = new Map<string, { i: number; kind: "text" | "thinking" | "tool"; delta: string; name?: string }>();
	private streamTimer?: NodeJS.Timeout;
	private tools = new Map<string, RunningTool>();
	private runStartedAt = 0;
	private compacting?: { since: number; reason: CompactReason };
	private infoTimer?: NodeJS.Timeout;
	private keyCounter = 0;
	private readonly pi: ExtensionAPI;
	voice?: VoiceHost;
	webSearch?: WebSearch;
	onState: (s: LinkState) => void = () => {};
	onMessage: (msg: any) => void = () => {};

	constructor(pi: ExtensionAPI, ctx: ExtensionContext, config: () => Config, secret: string) {
		this.pi = pi;
		this.ctx = ctx;
		this.link = new HubLink({
			config,
			secret,
			info: () => this.info(),
			onRequest: (m, p) => this.handle(m, p),
			onMessage: (msg) => this.onMessage(msg),
			onState: (s) => {
				if (s.kind === "linked" && this.presencePending) {
					this.presencePending = false;
					this.presence();
				}
				this.onState(s);
			},
		});
	}

	get isLinked(): boolean {
		return this.link.linked;
	}

	get linkState(): LinkState {
		return this.link.state;
	}

	hubRequest<T = any>(m: string, p?: unknown): Promise<T> {
		return this.link.request<T>(m, p);
	}

	start(): void {
		(globalThis as G)[BRIDGE_KEY] = this;
		patchUI(this.ctx);
		this.link.start();
	}

	stop(): void {
		const g = globalThis as G;
		if (g[BRIDGE_KEY] === this) g[BRIDGE_KEY] = undefined;
		clearTimeout(this.streamTimer);
		clearTimeout(this.infoTimer);
		for (const t of this.tools.values()) clearTimeout(t.timer);
		this.link.stop();
	}

	setContext(ctx: ExtensionContext): void {
		this.ctx = ctx;
		patchUI(ctx);
	}

	/** Asks the hub to notify subscribed phones, including locked ones. */
	private attention(event: string, body: string, urgent: boolean): void {
		const name = this.info().name;
		const short = name.length > 40 ? `${name.slice(0, 39)}…` : name;
		this.link.send({ t: "attention", title: `${short} ${event}`, body, urgent });
	}

	private lastPresence = 0;

	/** You typed in this terminal: the hub holds phone notifications while you are at the computer. */
	presence(): void {
		const now = Date.now();
		if (now - this.lastPresence < 15_000) return;
		// Not linked yet (startup, hub restart): send it as soon as the link is up.
		if (!this.link.linked) {
			this.presencePending = true;
			return;
		}
		this.lastPresence = now;
		this.link.send({ t: "presence" });
	}

	private presencePending = false;

	private emit(ev: AgentEvent): void {
		this.link.send({ t: "ev", ev: { ...ev, n: eventCounter(true) } });
	}

	// ── session info ───────────────────────────────────────────────────────────────

	info(): AgentInfo {
		const ctx = this.ctx;
		const sm = ctx.sessionManager;
		const model = ctx.model;
		let cost = 0;
		let task: string | undefined;
		let last = "";
		// A new session has no messages yet, and a fork only older ones: when it was started counts as activity.
		let active = Date.parse(safe(() => sm.getHeader()?.timestamp) ?? "") || 0;
		try {
			for (const e of sm.getBranch() as any[]) {
				if (e.type !== "message") continue;
				const at = typeof e.message.timestamp === "number" ? e.message.timestamp : Date.parse(e.timestamp);
				if (at > active) active = at;
				if (e.message.role === "assistant") {
					cost += e.message.usage?.cost?.total ?? 0;
					const text = contentText(e.message.content).trim();
					if (text) last = text.split("\n")[0].slice(0, 120);
				} else if (!task && e.message.role === "user") task = taskOf(contentText(e.message.content));
			}
		} catch {}
		const usage = safe(() => ctx.getContextUsage());
		return {
			agent: agentId(),
			pid: process.pid,
			sessionId: safe(() => sm.getSessionId()) ?? "",
			name: safe(() => this.pi.getSessionName()) || basename(ctx.cwd) || ctx.cwd,
			task,
			cwd: ctx.cwd,
			model: model ? { provider: model.provider, id: model.id, name: model.name, reasoning: !!model.reasoning } : undefined,
			thinking: safe(() => this.pi.getThinkingLevel()),
			webSearch: safe(() => this.webSearch?.state),
			status: this.prompts.size || this.terminalPrompt ? "waiting" : this.status,
			context: usage ? { tokens: usage.tokens, window: usage.contextWindow, percent: usage.percent } : undefined,
			cost: Math.round(cost * 10000) / 10000,
			queued: safe(() => ctx.hasPendingMessages()) ?? false,
			last,
			herdr: inHerdr() || undefined,
			spawn: process.env.PILARK_SPAWN || undefined,
			since: this.status === "working" && this.runStartedAt ? this.runStartedAt : undefined,
			// A run that just started counts as activity before its first message lands.
			active: Math.max(active, this.status === "working" ? this.runStartedAt : 0) || undefined,
			compacting: this.compacting,
		};
	}

	/** Coalesces info updates: several pi events usually fire together. */
	pushInfo(): void {
		if (this.infoTimer) return;
		this.infoTimer = setTimeout(() => {
			this.infoTimer = undefined;
			this.emit({ type: "info", info: this.info() });
		}, 30);
	}

	reset(compacted?: { id: string; tokensBefore: number; reason: CompactReason }): void {
		this.streamKey = undefined;
		this.partial = undefined;
		this.tools.clear();
		this.emit(compacted ? { type: "reset", compacted } : { type: "reset" });
		this.pushInfo();
	}

	// ── compaction ─────────────────────────────────────────────────────────────────

	/** pi starts summarising older messages (from `/compact`, the phone, or on its own). */
	compactStart(reason: CompactReason): void {
		this.compacting = { since: Date.now(), reason };
		this.pushInfo();
	}

	/** It worked: the phone reloads the transcript and shows where the context now starts. */
	compacted(entry: SessionCompactEvent["compactionEntry"] | undefined, reason: CompactReason): void {
		this.compacting = undefined;
		this.reset(entry?.id ? { id: entry.id, tokensBefore: Number(entry.tokensBefore) || 0, reason } : undefined);
	}

	/** It failed, or was cancelled: say so (a cancel before it started, by another extension, stays quiet). */
	compactFailed(e: { reason: CompactReason; errorMessage?: string; aborted: boolean }): void {
		const was = this.compacting;
		this.compacting = undefined;
		this.pushInfo();
		if (e.aborted) {
			if (was) this.emit({ type: "notice", level: "info", text: "Compaction cancelled" });
		} else this.emit({ type: "notice", level: "error", text: e.errorMessage || "Compaction failed" });
	}

	// ── pi lifecycle → events ──────────────────────────────────────────────────────

	agentStart(): void {
		this.status = "working";
		this.runStartedAt = Date.now();
		this.pushInfo();
	}

	agentSettled(aborted: boolean): void {
		this.status = "idle";
		this.flushStream();
		this.pushInfo();
		const took = Date.now() - this.runStartedAt;
		if (!aborted && this.runStartedAt && took > 20_000) {
			const last = this.lastAssistantText();
			this.attention("finished", last || "pi is idle.", false);
		}
		this.runStartedAt = 0;
	}

	private lastAssistantText(): string {
		try {
			const branch = this.ctx.sessionManager.getBranch() as any[];
			for (let i = branch.length - 1; i >= 0; i--) {
				const m = branch[i].type === "message" ? branch[i].message : undefined;
				if (m?.role === "assistant") {
					const text = contentText(m.content).trim();
					if (text) return text.slice(0, 300);
				}
			}
		} catch {}
		return "";
	}

	messageStart(message: any): void {
		if (message?.role !== "assistant") return;
		this.streamKey = `s${Date.now().toString(36)}${++this.keyCounter}`;
		this.partial = message;
		this.emit({ type: "stream_start", key: this.streamKey, ts: Date.now() });
	}

	messageUpdate(message: any, ev: any): void {
		if (!this.streamKey) return;
		this.partial = message;
		const kind =
			ev?.type === "text_delta" ? "text" : ev?.type === "thinking_delta" ? "thinking" : ev?.type === "toolcall_delta" ? "tool" : undefined;
		if (!kind || typeof ev.delta !== "string") return;
		const k = `${ev.contentIndex}:${kind}`;
		const cur = this.streamBuf.get(k);
		if (cur) cur.delta += ev.delta;
		else {
			const block = message?.content?.[ev.contentIndex];
			this.streamBuf.set(k, { i: ev.contentIndex, kind, delta: ev.delta, name: kind === "tool" ? block?.name : undefined });
		}
		this.streamTimer ??= setTimeout(() => this.flushStream(), 60);
	}

	private flushStream(): void {
		clearTimeout(this.streamTimer);
		this.streamTimer = undefined;
		if (!this.streamKey) return this.streamBuf.clear();
		for (const b of this.streamBuf.values()) this.emit({ type: "stream", key: this.streamKey, ...b });
		this.streamBuf.clear();
	}

	messageEnd(message: any): void {
		if (message?.role === "assistant") {
			this.flushStream();
			const key = this.streamKey ?? `a${Date.now().toString(36)}${++this.keyCounter}`;
			const item = messageToItem(message, key);
			this.streamKey = undefined;
			this.partial = undefined;
			if (item) this.emit({ type: "item", item, replaces: key });
		} else {
			const item = messageToItem(message, `m${Date.now().toString(36)}${++this.keyCounter}`);
			if (item) this.emit({ type: "item", item });
		}
		if (message?.role === "user") this.pushInfo();
	}

	toolStart(id: string, name: string, args: unknown): void {
		const title = toolTitle(name, args);
		this.tools.set(id, { id, name, title, output: "", lastSent: 0 });
		this.emit({ type: "tool_start", id, name, title });
	}

	toolUpdate(id: string, partial: any): void {
		const t = this.tools.get(id);
		if (!t) return;
		t.output = clip(contentText(partial?.content), 4000).text;
		if (t.timer) return;
		const wait = Math.max(0, 250 - (Date.now() - t.lastSent));
		t.timer = setTimeout(() => {
			t.timer = undefined;
			t.lastSent = Date.now();
			if (this.tools.has(id)) this.emit({ type: "tool_update", id, output: t.output });
		}, wait);
	}

	toolEnd(id: string, isError: boolean): void {
		const t = this.tools.get(id);
		if (t) clearTimeout(t.timer);
		this.tools.delete(id);
		this.emit({ type: "tool_end", id, isError });
	}

	terminalPromptChanged(delta: 1 | -1, kind: string, title?: string): void {
		// select/confirm/input are mirrored as answerable prompts; others only mark the session as waiting.
		if (kind === "select" || kind === "confirm" || kind === "input") return;
		this.terminalPrompt = Math.max(0, this.terminalPrompt + delta);
		if (delta > 0) {
			this.emit({ type: "notice", level: "warning", text: `Waiting for input in the terminal${title ? `: ${title}` : ""}` });
			this.attention("needs you", title ? `In the terminal: ${title}` : "Input needed in the terminal", true);
		}
		this.pushInfo();
	}

	mirrorNotice(text: string, level: "info" | "warning" | "error"): void {
		this.emit({ type: "notice", level, text });
	}

	// ── remote dialogs ─────────────────────────────────────────────────────────────

	openPrompt(prompt: Prompt, answer: (value: unknown) => void): void {
		this.prompts.set(prompt.id, { prompt, answer });
		this.emit({ type: "prompt", prompt });
		this.attention("asks", prompt.title, true);
		this.pushInfo();
	}

	closePrompt(id: string, by: "terminal" | "remote" | "timeout", value?: unknown): void {
		if (!this.prompts.delete(id)) return;
		this.emit({ type: "prompt_end", id, by, value });
		this.pushInfo();
	}

	private answer(id: string, value: unknown): { ok: true } {
		const open = this.prompts.get(id);
		if (!open) throw new Error("that question was already answered");
		const p = open.prompt;
		if (p.kind === "select" && value !== undefined && !(typeof value === "string" && p.options?.includes(value)))
			throw new Error("not one of the options");
		if (p.kind === "confirm" && typeof value !== "boolean") throw new Error("expected yes or no");
		if (p.kind === "input" && value !== undefined && typeof value !== "string") throw new Error("expected text");
		open.answer(value);
		return { ok: true };
	}

	// ── remote requests ────────────────────────────────────────────────────────────

	private async handle(m: string, p: any): Promise<unknown> {
		const device = p?._device as { id: string; name: string } | undefined;
		const k = actionKey(p?._k);
		// A repeated phone action (same key) runs once; repeats get the first outcome (issue #1).
		if (k && device && ACTIONS.has(m)) return this.once.run(`${device.id}:${m}:${k}`, () => this.dispatch(m, p, device));
		return this.dispatch(m, p, device);
	}

	private readonly once = new Once();

	private async dispatch(m: string, p: any, device: { id: string; name: string } | undefined): Promise<unknown> {
		switch (m) {
			case "snapshot":
				return this.snapshot(Number(p.limit) || 120, p.before === undefined ? undefined : Number(p.before));
			// What may have changed without an event of pi's, such as a tool an MCP server brought: it comes as an info event,
			// so it can't overtake a newer one.
			case "info":
				this.pushInfo();
				return { ok: true };
			case "toolOutput":
				return { output: findToolOutput(this.ctx.sessionManager.getBranch(), String(p.id)) ?? "" };
			case "image": {
				const ts = typeof p.ts === "number" ? p.ts : undefined;
				const img = findImage(this.ctx.sessionManager.getBranch(), String(p.id), Number(p.i) || 0, ts);
				if (!img) throw new Error("that image is no longer in this session");
				return img;
			}
			// Text files pi wrote or edited, on every branch (src/documents.ts): the list, and one of them.
			case "documents":
				return { documents: await listDocuments(this.ctx.sessionManager.getEntries(), this.ctx.cwd) };
			case "document":
				return readDocument(this.ctx.sessionManager.getEntries(), this.ctx.cwd, String(p.id), Number(p.i) || 0, typeof p.since === "string" ? p.since : undefined);
			case "send":
				return this.send(p, device?.name ?? "remote");
			case "abort":
				this.ctx.abort();
				return { ok: true };
			case "answer":
				return this.answer(String(p.id), p.value);
			case "models":
				return this.models();
			case "setModel": {
				const model = this.ctx.modelRegistry.find(String(p.provider), String(p.id));
				if (!model) throw new Error("unknown model");
				if (!(await this.pi.setModel(model))) throw new Error(`no credentials for ${model.provider}`);
				this.pushInfo();
				return { ok: true };
			}
			case "setThinking":
				if (!THINKING_LEVELS.includes(String(p.level))) throw new Error("unknown thinking level");
				this.pi.setThinkingLevel(p.level);
				this.pushInfo();
				return { ok: true, level: this.pi.getThinkingLevel() };
			case "setWebSearch":
				if (typeof p.on !== "boolean") throw new Error("expected on or off");
				if (!this.webSearch) throw new Error("this session has no web search");
				this.webSearch.set(p.on);
				originalNotify(this.ctx)?.(`From ${device?.name ?? "remote"}: web search ${p.on ? "on" : "off"} for this session`, "info");
				this.pushInfo();
				return { ok: true };
			case "compact":
				this.ctx.compact(p.instructions ? { customInstructions: String(p.instructions) } : undefined);
				// `reports`: this pi shows the compaction in its info and transcript (an older one only says ok).
				return { ok: true, reports: true };
			case "rename": {
				// Empty clears the name: pi then goes by the project folder again.
				const name = String(p.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
				this.pi.setSessionName(name);
				this.pushInfo();
				return { ok: true, name };
			}
			case "close": {
				// `/close` (src/close.ts) needs a command's context: waiting for idle, starting a new session.
				// Send it by its invocation name: with another extension's `/close` loaded, ours is `close:N`,
				// and a bare "/close" would reach the model as a prompt.
				const cmd = this.pi
					.getCommands()
					.find((c: any) => c.source === "extension" && /^close(:\d+)?$/.test(c.name) && c.description === CLOSE_DESCRIPTION);
				if (!cmd) throw new Error("this pi has no /close from Pilark; update Pilark there");
				originalNotify(this.ctx)?.(`From ${device?.name ?? "remote"}: /${cmd.name}`, "info");
				void Promise.resolve(this.pi.sendUserMessage(`/${cmd.name}`, { expandPromptTemplates: true })).catch(() => {});
				return { ok: true };
			}
			case "redo":
				return this.redo(p, device?.name ?? "remote");
			// Sessions on disk that no linked pi has open (src/closed-sessions.ts).
			case "closedSessions": {
				const open = await openSessions((m, p) => this.hubRequest(m, p));
				return closedSessions(open, customSessionDir(this.ctx.sessionManager));
			}
			case "spawn": {
				const cwd = sessionFolder(String(p.cwd ?? ""));
				// A phone with an older app says nothing about trust: pi asks in its terminal.
				const { ask, trust } = await settleTrust(cwd, isTrust(p.trust) ? p.trust : undefined);
				// Nothing is started: the phone asks, and sends the request again with the answer.
				if (ask) return { trust: cwd };
				const model = startableModel(p.model, safe(() => this.ctx.modelRegistry.getAvailable()) ?? []);
				const started = await spawnPi({ cwd, prompt: typeof p.prompt === "string" ? p.prompt : undefined, model, trust, spawnId: String(p.spawnId ?? "") });
				// `model`: whether it starts with the one the phone asked for. `asksTrust`: this Pilark would have asked about trust.
				return { ...started, model: !!model, asksTrust: true };
			}
			// Opens a closed session again (src/resume.ts). The phone's `attempt` only makes each tap a request of its own:
			// the same one would get its first answer again, also after the session was closed once more.
			case "resume":
				return resumeSession(p, {
					request: (m, p) => this.hubRequest(m, p),
					customDir: customSessionDir(this.ctx.sessionManager),
					laterRequest: async (m, p) => {
						const bridge = activeBridge();
						if (!bridge) throw new Error("not connected to the Pilark hub");
						return bridge.hubRequest(m, p);
					},
				});
			case "commands":
				return this.pi
					.getCommands()
					.map((c: any) => ({ name: c.name, description: c.description ?? "", source: c.source ?? "" }))
					.concat([{ name: "compact", description: "Compact the conversation context", source: "remote" }]);
			case "voiceStatus":
				return this.voiceStatus();
			case "transcribe":
			case "distill":
			case "brief":
			case "details":
			case "voiceSession":
			case "speak":
			case "voices":
			case "learn":
			case "voiceState":
			case "draftStart":
			case "draftChunk":
			case "draftState":
			case "draftFinish":
			case "draftEdit":
			case "draftClose": {
				const v = this.voice;
				if (!v) throw new Error("voice is not available in this pi");
				if (m === "transcribe") return v.transcribe(p);
				// Long dictation as a draft: chunks of the recording (each at most MAX_CHUNK, checked by the host).
				if (m === "draftStart") return v.drafts.start(p);
				if (m === "draftChunk") return v.drafts.chunk(p);
				if (m === "draftState") return v.drafts.state(p);
				if (m === "draftFinish") return v.drafts.finish(p);
				if (m === "draftEdit") return v.drafts.edit(p);
				if (m === "draftClose") return v.drafts.close(p);
				if (m === "distill") return v.distill(p);
				if (m === "brief") return v.brief(p);
				if (m === "details") return v.details(p);
				if (m === "voiceSession") return v.voiceSession(p);
				if (m === "speak") return v.speak(p);
				if (m === "voices") return v.voices();
				if (m === "learn") return v.learn(p);
				return v.setListening(p);
			}
			default:
				throw new Error(`unknown request ${m}`);
		}
	}

	/** "What is it doing?" in one spoken sentence, from local state: no model, instant. */
	voiceStatus() {
		const info = this.info();
		const prompts = [...this.prompts.values()].map((o) => o.prompt);
		const tools = [...this.tools.values()];
		const elapsed = this.runStartedAt ? Date.now() - this.runStartedAt : 0;
		let speech: string;
		if (prompts.length) speech = `Pi is waiting for your answer: ${prompts[0].title}`;
		else if (this.terminalPrompt) speech = "Pi is waiting for input in the terminal.";
		else if (info.compacting) speech = "Pi is compacting its context: summarising older messages to free up room.";
		else if (info.status === "working") {
			const mins = Math.round(elapsed / 60_000);
			const took = mins >= 1 ? `for ${mins === 1 ? "a minute" : countWord(mins, "minute")}` : "for a few seconds";
			const last = tools[tools.length - 1];
			const now = last ? `, now ${describeActivity(last.name, last.title)}` : "";
			// What pi last said it is doing tells more than which tool is running.
			const said = firstSentences(speakable(this.narration()), 1);
			speech = `Working ${took}${now}.${said && said.split(" ").length <= 30 ? ` It last said: ${said}` : ""}`;
		} else speech = "Pi is idle.";
		return {
			speech,
			status: info.status,
			elapsedMs: elapsed,
			tools: tools.map((t) => ({ name: t.name, title: t.title })),
			prompts,
			queued: info.queued,
			name: info.name,
		};
	}

	/** The latest thing pi wrote in this run (streaming text first), for status by voice. */
	private narration(): string {
		const partial = contentText((this.partial as any)?.content).trim();
		if (partial) return partial.split("\n").filter(Boolean).pop() ?? "";
		const last = this.lastAssistantText();
		return last.split("\n").filter(Boolean).pop() ?? "";
	}

	snapshot(limit: number, before?: number) {
		const items = branchToItems(this.ctx.sessionManager.getBranch());
		const end = before === undefined ? items.length : Math.max(0, Math.min(before, items.length));
		const start = Math.max(0, end - limit);
		const streaming = this.streamKey && this.partial ? messageToItem(this.partial, this.streamKey) : undefined;
		return {
			n: eventCounter(false),
			info: this.info(),
			items: items.slice(start, end),
			start,
			total: items.length,
			streaming,
			tools: [...this.tools.values()].map((t) => ({ id: t.id, name: t.name, title: t.title, output: t.output })),
			prompts: [...this.prompts.values()].map((o) => o.prompt),
		};
	}

	private send(p: any, from: string): { ok: true; delivered: "prompt" | "steer" | "followUp" | "command" } {
		const text = typeof p.text === "string" ? p.text : "";
		const images = phoneImages(p.images);
		const files = attachedFiles(p.files);
		if (!text.trim() && !images.length && !files.length) throw new Error("empty message");
		const compact = /^\/compact(?:\s+([\s\S]*))?$/.exec(text.trim());
		if (compact && !images.length && !files.length) {
			this.ctx.compact(compact[1] ? { customInstructions: compact[1] } : undefined);
			return { ok: true, delivered: "command" };
		}
		const snippet =
			text.trim().split("\n")[0].slice(0, 60) ||
			[images.length && `${images.length} image(s)`, files.length && `${files.length} file(s)`].filter(Boolean).join(", ");
		const body = withAttachedFiles(saveFiles(files), text);
		const content = images.length ? [{ type: "text" as const, text: body }, ...images] : body;
		originalNotify(this.ctx)?.(`From ${from}: ${snippet}`, "info");
		if (this.ctx.isIdle()) {
			this.pi.sendUserMessage(content, { expandPromptTemplates: true });
			return { ok: true, delivered: "prompt" };
		}
		const deliverAs = p.mode === "followUp" ? "followUp" : "steer";
		this.pi.sendUserMessage(content, { deliverAs, expandPromptTemplates: true });
		this.pushInfo();
		return { ok: true, delivered: deliverAs };
	}

	/**
	 * Goes back to just before one of your messages and sends it again, or `p.text` in its place (an edit).
	 * Going back needs a command's context, so it runs as `/redo <token>` (src/redo.ts); this waits for
	 * the outcome, so the phone hears if pi couldn't.
	 */
	private redo(p: any, from: string): Promise<{ ok: true }> {
		const ts = typeof p.ts === "number" ? p.ts : undefined;
		const entry = findUserMessage(this.ctx.sessionManager.getBranch(), String(p.id ?? ""), ts);
		if (!entry) throw new Error("that message is no longer in this session");
		// Stopping pi can't dismiss every dialog (one opened without pi's signal, or the terminal's own), and
		// going back would wait for it: say what to do instead.
		if (this.prompts.size || this.terminalPrompt) throw new Error("pi is waiting for an answer: answer it first, then redo");
		const cmd = this.pi
			.getCommands()
			.find((c: any) => c.source === "extension" && /^redo(:\d+)?$/.test(c.name) && c.description === REDO_DESCRIPTION);
		if (!cmd) throw new Error("this pi can't redo; update Pilark there");
		const edit = typeof p.text === "string";
		let content;
		let saved: string[] = [];
		if (!edit) content = redoContent(entry.message.content);
		else {
			// An edit may drop the message's attachments and add new ones, checked as a send checks them.
			const files = attachedFiles(p.files);
			const change = { keepImages: positions(p.keepImages), keepFiles: positions(p.keepFiles), images: phoneImages(p.images) };
			// With no new files it can be empty (redoContent refuses it); with some it can't, so save them only then.
			saved = files.length ? saveFiles(files) : [];
			content = redoContent(entry.message.content, p.text, { ...change, paths: saved });
		}
		const words = edit ? p.text : splitAttachedFiles(contentText(entry.message.content)).text;
		const snippet = String(words).trim().split("\n")[0].slice(0, 60);
		const what = `${edit ? "edit and redo" : "redo"}${snippet ? ` "${snippet}"` : ""}`;
		const notify = originalNotify(this.ctx);
		notify?.(`From ${from}: ${what}`, "info");
		return new Promise<{ ok: true }>((resolve, reject) => {
			let timer: NodeJS.Timeout | undefined;
			const token = queueRedo({
				entryId: entry.id,
				content,
				expand: edit,
				// Once pi runs the command it may wait for a long tool to stop; that is worth waiting for.
				started: () => clearTimeout(timer),
				done: (e) => (e ? reject(e) : resolve({ ok: true })),
			});
			timer = setTimeout(() => dropRedo(token) && reject(new Error("pi didn't get to it; try again")), redoTiming.pickupMs);
			void Promise.resolve(this.pi.sendUserMessage(`/${cmd.name} ${token}`, { expandPromptTemplates: true })).catch((e) => {
				clearTimeout(timer);
				dropRedo(token);
				reject(e);
			});
		}).catch((e) => {
			// pi never got the message, so nothing will read the files saved for it.
			for (const path of saved) rmSync(path, { force: true });
			// The terminal saw "From …: redo"; it hears that it didn't happen too.
			notify?.(`${from}'s ${what} didn't happen: ${e instanceof Error ? e.message : e}`, "warning");
			throw e;
		});
	}

	private models() {
		const scoped = this.ctx.scopedModels?.map((s: any) => s.model).filter(Boolean) ?? [];
		const list = scoped.length ? scoped : safe(() => this.ctx.modelRegistry.getAvailable()) ?? [];
		return {
			current: this.ctx.model ? { provider: this.ctx.model.provider, id: this.ctx.model.id } : undefined,
			thinking: safe(() => this.pi.getThinkingLevel()),
			levels: THINKING_LEVELS,
			models: list.map((m: any) => ({ provider: m.provider, id: m.id, name: m.name ?? m.id, reasoning: !!m.reasoning })),
		};
	}
}

/** A phone's images, as pi takes them: only the formats models read. */
function phoneImages(raw: unknown): UserImage[] {
	return Array.isArray(raw)
		? raw
				.filter((i: any) => typeof i?.data === "string" && /^image\/(png|jpeg|gif|webp)$/.test(i?.mimeType))
				.map((i: any) => ({ type: "image" as const, data: i.data, mimeType: i.mimeType }))
		: [];
}

/** Positions in a list (which of a message's attachments to keep); undefined keeps them all. */
function positions(raw: unknown): number[] | undefined {
	if (raw === undefined) return undefined;
	if (!Array.isArray(raw) || !raw.every((n) => Number.isInteger(n) && n >= 0)) throw new Error("expected a list of positions");
	return raw;
}

/** At most this many files in one message. */
const ATTACHED_FILES_MAX = 10;

/** A phone's attached files, checked and decoded; throws on anything the bridge won't save. */
export function attachedFiles(raw: unknown): { name: string; bytes: Buffer }[] {
	if (raw === undefined) return [];
	if (!Array.isArray(raw)) throw new Error("files must be a list");
	if (raw.length > ATTACHED_FILES_MAX) throw new Error(`too many files (max ${ATTACHED_FILES_MAX})`);
	const files = raw.map((f: any) => {
		if (typeof f?.data !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(f.data)) throw new Error("file data must be base64");
		const bytes = Buffer.from(f.data, "base64");
		if (bytes.length > ATTACHED_FILE_MAX) throw new Error(`file too large (max ${ATTACHED_FILE_MAX / 1024 / 1024} MB)`);
		return { name: typeof f.name === "string" ? f.name : "", bytes };
	});
	if (files.reduce((n, f) => n + f.bytes.length, 0) > ATTACHED_TOTAL_MAX) {
		throw new Error(`files too large together (max ${ATTACHED_TOTAL_MAX / 1024 / 1024} MB)`);
	}
	return files;
}

/** A file name safe to write in the inbox: its last path part, plain characters only. */
export function safeFileName(name: string): string {
	const base = name.replace(/^.*[\\/]/, "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^[._]+/, "");
	return base.slice(-100) || "file";
}

/** Saves attached files where pi can read them (private to this user); returns their paths. */
function saveFiles(files: { name: string; bytes: Buffer }[]): string[] {
	if (!files.length) return [];
	const dir = join(stateDir(), "inbox");
	mkdirSync(dir, { recursive: true, mode: 0o700 });
	return files.map((f) => {
		// A random part, so two sends in the same millisecond (two phones, two sessions) never collide.
		const path = join(dir, `${Date.now()}-${randomId(3)}-${safeFileName(f.name)}`);
		writeFileSync(path, f.bytes, { mode: 0o600, flag: "wx" });
		return path;
	});
}

function safe<T>(fn: () => T): T | undefined {
	try {
		return fn();
	} catch {
		return undefined;
	}
}

// ── dialog bridging ──────────────────────────────────────────────────────────────
//
// ctx.ui is one object shared by every extension in the runtime, so wrapping its dialog methods
// lets a phone answer any extension's select/confirm/input (permission gates included).
// The terminal dialog stays open; whichever side answers first wins and the other is dismissed.

type UI = ExtensionContext["ui"] & { [PATCHED]?: Record<string, (...a: any[]) => any> };

function originalNotify(ctx: ExtensionContext): ((m: string, t?: "info" | "warning" | "error") => void) | undefined {
	const ui = ctx.ui as UI;
	const orig = ui[PATCHED]?.notify;
	return orig ? (m, t) => orig.call(ui, m, t) : (m, t) => ui.notify(m, t);
}

function patchUI(ctx: ExtensionContext): void {
	if (!ctx.hasUI) return;
	const ui = ctx.ui as UI;
	if (ui[PATCHED]) return;
	const orig = { select: ui.select, confirm: ui.confirm, input: ui.input, notify: ui.notify };
	ui[PATCHED] = orig;

	ui.select = (title, options, opts) =>
		race({ kind: "select", title, options: [...options] }, (signal) => orig.select.call(ui, title, options, { ...opts, signal }), opts);
	ui.confirm = (title, message, opts) =>
		race({ kind: "confirm", title, message }, (signal) => orig.confirm.call(ui, title, message, { ...opts, signal }), opts);
	ui.input = (title, placeholder, opts) =>
		race({ kind: "input", title, placeholder }, (signal) => orig.input.call(ui, title, placeholder, { ...opts, signal }), opts);
	ui.notify = (message, type) => {
		orig.notify.call(ui, message, type);
		activeBridge()?.mirrorNotice(String(message), type ?? "info");
	};
}

async function race<T>(
	spec: Omit<Prompt, "id">,
	local: (signal: AbortSignal | undefined) => Promise<T>,
	opts: { signal?: AbortSignal; timeout?: number } | undefined,
): Promise<T> {
	const bridge = activeBridge();
	if (!bridge || opts?.signal?.aborted) return local(opts?.signal);
	const ctrl = new AbortController();
	const signal = opts?.signal ? AbortSignal.any([opts.signal, ctrl.signal]) : ctrl.signal;
	const id = randomId();
	let remote!: (v: unknown) => void;
	const remoteAnswer = new Promise<{ by: "remote"; v: T }>((resolve) => {
		remote = (v) => resolve({ by: "remote", v: v as T });
	});
	bridge.openPrompt({ id, ...spec, ...(opts?.timeout ? { expiresAt: Date.now() + opts.timeout } : {}) }, remote);
	try {
		const terminal = local(signal).then((v) => ({ by: "terminal" as const, v }));
		terminal.catch(() => {}); // a dialog dismissed after the phone answered may reject; nobody awaits it then
		const winner = await Promise.race([terminal, remoteAnswer]);
		if (winner.by === "remote") ctrl.abort();
		bridge.closePrompt(id, winner.by, winner.v);
		return winner.v;
	} catch (e) {
		bridge.closePrompt(id, "terminal");
		throw e;
	}
}
