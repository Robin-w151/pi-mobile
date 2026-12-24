// What happens to pi's events around loading a transcript, and what pi is doing. No runes, so tests can import it.
//
// A transcript is a snapshot plus the events after it. Both travel separately, so an event can arrive before the
// snapshot that already contains it, or after a snapshot that doesn't. `n`, pi's own count, tells them apart.

import type { AgentInfo, Block, HubEvent, Item, Prompt } from "../../../../src/protocol.ts";
import { toolLook } from "./tools/look.ts";

/** pi's answer to `snapshot` (src/bridge.ts). */
export interface Snapshot {
	/** The last event it contains. */
	n?: number;
	info: AgentInfo;
	items: Item[];
	/** How many older items aren't in it. */
	start: number;
	total: number;
	/** The message pi is writing. */
	streaming?: { id: string; blocks: Block[] };
	/** The tools that run. */
	tools: { id: string; name: string; title: string; output: string }[];
	prompts: Prompt[];
}

/** Events that change what is known about a session, not its transcript. They apply to every session, at once. */
export const isSessionEvent = (ev: HubEvent): boolean => ev.type === "info" || ev.type === "prompt" || ev.type === "prompt_end";

/** What to do with a transcript event. */
export const Route = {
	/** It belongs to a session that isn't on screen. */
	Other: "other",
	/** It waits for the snapshot. */
	Queue: "queue",
	/** It is in the snapshot already. */
	Drop: "drop",
	/** It is news. */
	Apply: "apply",
} as const;
export type Route = (typeof Route)[keyof typeof Route];

export function route(ev: HubEvent, current: string | null, view: { agent: string; loading: boolean; n: number } | null): Route {
	if (!view || ev.agent !== current || ev.agent !== view.agent) return Route.Other;
	// No snapshot contains notices, so none is dropped for being older than it.
	if (ev.type === "notice") return Route.Apply;
	if (view.loading) return Route.Queue;
	return ev.n !== undefined && ev.n <= view.n ? Route.Drop : Route.Apply;
}

/**
 * What to do with the events that waited for a snapshot, whose last event is `n`: which to `apply`, in order, and
 * which session events to repeat, because they are newer than what the snapshot says (`session`). A reset loads the
 * transcript again, so it is the last to apply; what came after it waits for the new snapshot (`again`).
 */
export function afterSnapshot(pending: readonly HubEvent[], n: number): { session: HubEvent[]; apply: HubEvent[]; again: HubEvent[] } {
	const session = pending.filter((ev) => isSessionEvent(ev) && ev.n !== undefined && ev.n > n);
	const reset = pending.findIndex((ev) => ev.type === "reset" && (ev.n === undefined || ev.n > n));
	const until = reset < 0 ? pending.length : reset + 1;
	const apply = pending.slice(0, until).filter((ev) => !isSessionEvent(ev) && (ev.n === undefined || ev.n > n));
	return { session, apply, again: pending.slice(until) };
}

/** The answer to a request made for `view`, or undefined when another view took its place meanwhile. */
export async function answerFor<V, T>(view: V, now: () => V | null, request: () => Promise<T>): Promise<T | undefined> {
	const answer = await request();
	return now() === view ? answer : undefined;
}

export interface StreamBlock {
	t: Block["t"];
	text: string;
	/** A tool's. */
	name?: string;
}
/** The message pi is writing. Its blocks grow in place, many times a second. */
export interface Stream {
	key: string;
	/** May have holes while a later block has started first. */
	blocks: StreamBlock[];
}

export function streamOf(s: NonNullable<Snapshot["streaming"]>): Stream {
	return { key: s.id, blocks: s.blocks.map((b) => (b.t === "tool" ? { t: b.t, text: b.args, name: b.name } : { t: b.t, text: b.text })) };
}

/**
 * Adds a piece of text to the message pi is writing. False when it belongs to another one: every message starts with an
 * event or in a snapshot, so that one is over, or went with a reset.
 */
export function grow(stream: Stream | null | undefined, ev: Extract<HubEvent, { type: "stream" }>): boolean {
	if (stream?.key !== ev.key) return false;
	const b = (stream.blocks[ev.i] ||= { t: ev.kind, text: "", name: ev.name });
	b.text += ev.delta;
	if (ev.name) b.name = ev.name;
	return true;
}

/** What pi is writing, in one word: its answer, a tool call, or thoughts (also before the first word). */
export function writing(stream: Stream | null | undefined): string {
	const last = stream?.blocks.filter(Boolean).at(-1);
	if (last?.t === "tool") return toolLook(last.name).doing;
	return last?.t === "text" ? "Writing" : "Thinking";
}

export interface RunningTool {
	id: string;
	name: string;
}
export function toolStarted(running: readonly RunningTool[], id: string, name: string): RunningTool[] {
	return [...toolEnded(running, id), { id, name }];
}
export function toolEnded(running: readonly RunningTool[], id: string): readonly RunningTool[] {
	return running.some((t) => t.id === id) ? running.filter((t) => t.id !== id) : running;
}
