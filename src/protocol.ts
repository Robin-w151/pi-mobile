// Wire shapes shared by the bridge (inside each pi), the hub, and the phone app (web/src/lib/), plus the
// normalization of pi session messages into compact transcript items for a phone.

import { documentPaths } from "./documents.ts";

export const PROTOCOL = 1;

export type Status = "idle" | "working" | "waiting";

export interface AgentInfo {
	/** Stable for the life of the pi process; survives /new, /resume and /reload. */
	agent: string;
	pid: number;
	sessionId: string;
	/** The session's explicit name, else its project folder. */
	name: string;
	/** First line of the first prompt: what this session is working on. */
	task?: string;
	cwd: string;
	model?: { provider: string; id: string; name?: string; reasoning?: boolean };
	thinking?: string;
	/** Whether pi may search the web in this session; absent when it has no tool for it, or its Pilark can't switch it. */
	webSearch?: boolean;
	status: Status;
	context?: { tokens: number | null; window: number; percent: number | null };
	cost?: number;
	queued?: boolean;
	/** First line of the latest assistant text, for the phone's session list. */
	last?: string;
	/** This pi runs inside herdr, so it can start new sessions for the phone. */
	herdr?: boolean;
	/** Set on a session the phone asked herdr to start, so the phone can open it. */
	spawn?: string;
	/** When the current run started (ms epoch), for "Working · 0:42". */
	since?: number;
	/** When the session last had a message, or when it or its current run started (ms epoch), for sorting by recent activity. */
	active?: number;
	/** Set while pi summarises older messages to free context: since when, and what started it. */
	compacting?: { since: number; reason: CompactReason };
}

/** A pi session on the computer that no linked pi has open. It never says where its file is. */
export interface ClosedSession {
	id: string;
	/** The name you gave it, if any. */
	name?: string;
	/** First line of the first prompt, as in AgentInfo. */
	task?: string;
	cwd: string;
	/** When it last had a message (ms epoch). */
	active: number;
	/** How many messages it has. */
	messages: number;
	/** Its folder no longer exists. */
	missing?: true;
}

/** What started a compaction: `/compact` or the phone, the context threshold, or a context overflow. */
export type CompactReason = "manual" | "threshold" | "overflow";

export type Block =
	| { t: "text"; text: string }
	| { t: "thinking"; text: string }
	/** `docs`: how many files a write or edit names, without binary ones, which the phone can open once it succeeded. */
	| { t: "tool"; id: string; name: string; title: string; args: string; docs?: number };

export type Item = (
	| { k: "user"; id: string; text: string; images: number; files?: string[]; ts: number }
	| { k: "assistant"; id: string; blocks: Block[]; model?: string; stop?: string; error?: string; ts: number }
	| { k: "tool"; id: string; name: string; output: string; isError: boolean; truncated: boolean; diff?: string; images?: number; ts: number }
	| { k: "bash"; id: string; command: string; output: string; exitCode?: number; ts: number }
	| { k: "custom"; id: string; customType: string; text: string; ts: number }
	/** `tokens`: the context's size when it was compacted. */
	| { k: "summary"; id: string; kind: "compaction" | "branch"; text: string; tokens?: number; ts: number }
) & {
	/** Before the latest compaction's context line: pi's model no longer sees it, only its summary. */
	old?: true;
};

export type PromptKind = "select" | "confirm" | "input";

export interface Prompt {
	id: string;
	kind: PromptKind;
	title: string;
	message?: string;
	options?: string[];
	placeholder?: string;
	expiresAt?: number;
}

/** Events a bridge publishes; the hub stamps them with `agent` and a hub-wide `seq`. */
export type AgentEvent =
	| { type: "info"; info: AgentInfo }
	/** The transcript changed under the phone: reload it. `compacted`: because pi just compacted it. */
	| { type: "reset"; compacted?: { id: string; tokensBefore: number; reason: CompactReason } }
	| { type: "gone" }
	| { type: "item"; item: Item; replaces?: string }
	| { type: "stream_start"; key: string; ts: number }
	| { type: "stream"; key: string; i: number; kind: "text" | "thinking" | "tool"; delta: string; name?: string }
	| { type: "tool_start"; id: string; name: string; title: string }
	| { type: "tool_update"; id: string; output: string }
	| { type: "tool_end"; id: string; isError: boolean }
	| { type: "prompt"; prompt: Prompt }
	| { type: "prompt_end"; id: string; by: "terminal" | "remote" | "timeout"; value?: unknown }
	| { type: "notice"; level: "info" | "warning" | "error"; text: string };

/** `n`: the bridge's per-process event counter (absent on hub-generated events). */
export type HubEvent = AgentEvent & { agent: string; seq: number; n?: number };

export const TOOL_OUTPUT_LIMIT = 6000;
const ARGS_LIMIT = 2000;

export function clip(text: string, limit: number): { text: string; truncated: boolean } {
	if (text.length <= limit) return { text, truncated: false };
	// Keep the tail: the end of command output is what tells you how it went.
	return { text: `…\n${text.slice(text.length - limit)}`, truncated: true };
}

type Content = string | ReadonlyArray<{ type: string; text?: string }> | undefined;

export function contentText(content: Content): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.filter((c) => c.type === "text" && typeof c.text === "string")
		.map((c) => c.text)
		.join("\n");
}

/** The largest file a phone may attach (decoded bytes); the bridge saves it for pi to read. */
export const ATTACHED_FILE_MAX = 10 * 1024 * 1024;
/**
 * The most a phone attaches to one message, images included (decoded bytes): base64 in the JSON, then
 * sealed and base64url'd again, makes ×16/9 on the wire (35.6 MB), under the hub's MAX_BODY (40 MB).
 */
export const ATTACHED_TOTAL_MAX = 20 * 1024 * 1024;

// Only paths in the bridge's inbox, so a message that merely looks like one stays text.
const ATTACHED_LINE = /^\[attached file: (.*[\\/]pilark[\\/]inbox[\\/][^\\/]+)\]$/;
/** The inbox name's prefix: `<ms>-<4-char id>-`. */
const INBOX_PREFIX = /^\d+-[A-Za-z0-9_-]{4}-/;

/**
 * The text pi gets for a message with files the bridge saved: the message, then one line per file.
 * The message comes first so a slash command, skill or prompt template still starts the text.
 */
export function withAttachedFiles(paths: readonly string[], text: string): string {
	if (!paths.length) return text;
	const lines = paths.map((p) => `[attached file: ${p}]`).join("\n");
	return text ? `${text}\n\n${lines}` : lines;
}

/**
 * Splits withAttachedFiles' lines off the end of a user message: the files' display names, their saved
 * paths, and the message.
 */
export function splitAttachedFiles(text: string): { files: string[]; paths: string[]; text: string } {
	const lines = text.split("\n");
	let i = lines.length;
	while (i > 0 && ATTACHED_LINE.test(lines[i - 1])) i--;
	if (i === lines.length) return { files: [], paths: [], text };
	const paths = lines.slice(i).map((l) => ATTACHED_LINE.exec(l)![1]);
	const files = paths.map((p) => p.replace(/^.*[\\/]/, "").replace(INBOX_PREFIX, ""));
	if (i > 0 && lines[i - 1] === "") i--;
	return { files, paths, text: lines.slice(0, i).join("\n") };
}

/** What a session is working on, from its first prompt: the first line of its own words, or its first file's name. */
export function taskOf(prompt: string): string | undefined {
	const { files, text } = splitAttachedFiles(prompt);
	return (text.trim() || files[0] || "").split("\n")[0].slice(0, 100) || undefined;
}

export type UserImage = { type: "image"; data: string; mimeType: string };
export type UserContent = string | ({ type: "text"; text: string } | UserImage)[];

/** How an edit changes a message's attachments: which of its own to keep (by position), and what to add. */
export interface AttachmentEdit {
	/** Positions of the message's images to keep; all of them when absent. */
	keepImages?: readonly number[];
	/** Positions of the message's attached files to keep; all of them when absent. */
	keepFiles?: readonly number[];
	/** New images. */
	images?: readonly UserImage[];
	/** Paths of new files, already saved where pi reads them. */
	paths?: readonly string[];
}

/**
 * What to send again when the phone redoes a user message: its own content, or with `text` (an edit)
 * that text in place of its words, with the attachments `change` keeps and adds (all of its own by default).
 */
export function redoContent(content: Content | readonly any[], text?: string, change: AttachmentEdit = {}): UserContent {
	if (text === undefined) {
		if (typeof content === "string") return content;
		return (Array.isArray(content) ? content : []).filter((c: any) => c?.type === "text" || c?.type === "image");
	}
	const keep = <T>(list: T[], at?: readonly number[]) => (at ? list.filter((_, i) => at.includes(i)) : list);
	// Numbered as the phone counts them (every image part, as imageCount does); malformed ones drop after.
	const own = Array.isArray(content) ? content.filter((c: any) => c?.type === "image") : [];
	const images: UserImage[] = [...keep(own, change.keepImages).filter((c: any) => typeof c.data === "string"), ...(change.images ?? [])];
	const paths = [...keep(splitAttachedFiles(contentText(content as Content)).paths, change.keepFiles), ...(change.paths ?? [])];
	const body = withAttachedFiles(paths, text);
	if (!body.trim() && !images.length) throw new Error("empty message");
	return images.length ? [{ type: "text", text: body }, ...images] : body;
}

function imageCount(content: Content): number {
	return Array.isArray(content) ? content.filter((c) => c.type === "image").length : 0;
}

export function toolTitle(name: string, args: unknown): string {
	const a = (args && typeof args === "object" ? args : {}) as Record<string, unknown>;
	const pick = (...keys: string[]) => keys.map((k) => a[k]).find((v) => typeof v === "string" && v) as string | undefined;
	const title = pick("command", "path", "file_path", "pattern", "query", "url", "description", "prompt", "name");
	if (title) return title.split("\n")[0].slice(0, 200);
	// Batched tools (e.g. a multi-file edit: { edits: [{ path }] }) name their targets inside arrays.
	const paths = new Set<string>();
	for (const v of Object.values(a)) {
		if (!Array.isArray(v)) continue;
		for (const el of v) {
			const p = el && typeof el === "object" ? (el.path ?? el.file_path ?? el.glob) : undefined;
			if (typeof p === "string" && p) paths.add(p);
		}
	}
	return [...paths].join(", ").slice(0, 200);
}

function argsText(args: unknown): string {
	try {
		const s = typeof args === "string" ? args : JSON.stringify(args, null, 1);
		return s.length > ARGS_LIMIT ? `${s.slice(0, ARGS_LIMIT)}…` : s;
	} catch {
		return "";
	}
}

// pi messages are an open union with custom roles; read them structurally.
type AnyMessage = any;

/** Converts one pi AgentMessage to a transcript item, or undefined for messages a phone need not show. */
export function messageToItem(message: AnyMessage, id: string): Item | undefined {
	const ts = typeof message?.timestamp === "number" ? message.timestamp : Date.now();
	switch (message?.role) {
		case "user": {
			const { files, text } = splitAttachedFiles(contentText(message.content));
			return { k: "user", id, text, images: imageCount(message.content), ...(files.length ? { files } : {}), ts };
		}
		case "assistant": {
			const blocks: Block[] = [];
			for (const c of message.content ?? []) {
				if (c.type === "text" && c.text) blocks.push({ t: "text", text: c.text });
				else if (c.type === "thinking" && c.thinking) blocks.push({ t: "thinking", text: c.thinking });
				else if (c.type === "toolCall") {
					const docs = documentPaths(c.name, c.arguments).length;
					blocks.push({ t: "tool", id: c.id, name: c.name, title: toolTitle(c.name, c.arguments), args: argsText(c.arguments), ...(docs ? { docs } : {}) });
				}
			}
			return {
				k: "assistant",
				id,
				blocks,
				model: message.model,
				stop: message.stopReason,
				error: message.stopReason === "error" || message.stopReason === "aborted" ? message.errorMessage || message.stopReason : undefined,
				ts,
			};
		}
		case "toolResult": {
			const out = clip(contentText(message.content), TOOL_OUTPUT_LIMIT);
			const diff = typeof message.details?.diff === "string" ? clip(message.details.diff, TOOL_OUTPUT_LIMIT * 2).text : undefined;
			const images = imageCount(message.content);
			return {
				k: "tool",
				id: message.toolCallId,
				name: message.toolName,
				output: out.text,
				isError: !!message.isError,
				truncated: out.truncated,
				...(diff ? { diff } : {}),
				...(images ? { images } : {}),
				ts,
			};
		}
		case "bashExecution": {
			const out = clip(String(message.output ?? ""), TOOL_OUTPUT_LIMIT);
			return { k: "bash", id, command: message.command, output: out.text, exitCode: message.exitCode, ts };
		}
		case "custom":
			if (message.display === false) return undefined;
			return { k: "custom", id, customType: message.customType, text: contentText(message.content), ts };
		case "compactionSummary":
			return { k: "summary", id, kind: "compaction", text: message.summary, ts };
		case "branchSummary":
			return { k: "summary", id, kind: "branch", text: message.summary, ts };
		default:
			return undefined;
	}
}

type AnyEntry = any;

/**
 * Converts the active branch (root → leaf) to transcript items.
 *
 * A compaction's summary goes where its kept messages start (`firstKeptEntryId`), not where it was
 * written: pi keeps the latest messages and reads the summary before them, so that is the context
 * line. Everything before the latest one is marked `old`.
 */
export function branchToItems(entries: readonly AnyEntry[]): Item[] {
	const items: Item[] = [];
	/** Where each entry's items start, to place a summary at its first kept entry. */
	const at = new Map<string, number>();
	let line = -1;
	for (const e of entries) {
		const ts = Date.parse(e.timestamp) || Date.now();
		if (typeof e.id === "string") at.set(e.id, items.length);
		if (e.type === "message") {
			const item = messageToItem(e.message, e.id);
			if (item) items.push(item);
		} else if (e.type === "custom_message" && e.display) {
			items.push({ k: "custom", id: e.id, customType: e.customType, text: contentText(e.content), ts });
		} else if (e.type === "compaction") {
			const tokens = typeof e.tokensBefore === "number" ? { tokens: e.tokensBefore } : {};
			const summary: Item = { k: "summary", id: e.id, kind: "compaction", text: e.summary, ...tokens, ts };
			// An older compaction's kept start can't be before the previous line.
			const i = Math.max(at.get(e.firstKeptEntryId) ?? items.length, line + 1);
			items.splice(i, 0, summary);
			// Later entries' starts shift with the insert.
			for (const [id, n] of at) if (n >= i) at.set(id, n + 1);
			line = i;
		} else if (e.type === "branch_summary") {
			items.push({ k: "summary", id: e.id, kind: "branch", text: e.summary, ts });
		}
	}
	for (let i = 0; i < line; i++) items[i].old = true;
	return items;
}

/**
 * The `index`th image of a transcript item on the branch: a user message (by entry id, or by its
 * timestamp for live items, which carry a temporary id) or a tool result (by tool call id).
 */
export function findImage(
	entries: readonly AnyEntry[],
	id: string,
	index: number,
	ts?: number,
): { data: string; mimeType: string } | undefined {
	for (let i = entries.length - 1; i >= 0; i--) {
		const e = entries[i];
		const m = e?.type === "message" ? e.message : undefined;
		if (!m) continue;
		const hit =
			e.id === id || (m.role === "toolResult" && m.toolCallId === id) || (m.role === "user" && ts !== undefined && m.timestamp === ts);
		if (!hit || !Array.isArray(m.content)) continue;
		const img = m.content.filter((c: any) => c?.type === "image" && typeof c.data === "string")[index];
		if (img) return { data: img.data, mimeType: String(img.mimeType ?? "image/png") };
	}
	return undefined;
}

/** Full (untruncated, but bounded) output of one tool call on the branch. */
export function findToolOutput(entries: readonly AnyEntry[], toolCallId: string, limit = 200_000): string | undefined {
	for (let i = entries.length - 1; i >= 0; i--) {
		const m = entries[i]?.type === "message" ? entries[i].message : undefined;
		if (m?.role === "toolResult" && m.toolCallId === toolCallId) return clip(contentText(m.content), limit).text;
	}
	return undefined;
}

/**
 * One of your messages on the branch, by entry id, or by its timestamp for a live item (which carries a
 * temporary id until the phone reloads the transcript).
 */
export function findUserMessage(entries: readonly AnyEntry[], id: string, ts?: number): AnyEntry | undefined {
	for (let i = entries.length - 1; i >= 0; i--) {
		const e = entries[i];
		const m = e?.type === "message" ? e.message : undefined;
		if (m?.role === "user" && (e.id === id || (ts !== undefined && m.timestamp === ts))) return e;
	}
	return undefined;
}
