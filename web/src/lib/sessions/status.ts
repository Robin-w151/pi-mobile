// What a session is doing, in words: the line under its name (header, voice mode, a computer's sheet) and the work
// bar's. No runes, so tests can import it.

import type { AgentInfo, Prompt } from "../../../../src/protocol.ts";

/** The colour of the line. */
export const StatusClass = { Waiting: "waiting", Working: "working", Idle: "" } as const;
export type StatusClass = (typeof StatusClass)[keyof typeof StatusClass];

export interface StatusLine {
	text: string;
	cls: StatusClass;
}

/** Its status dot (`.dot`): compacting between runs counts as working. */
export function dotState(info: AgentInfo): AgentInfo["status"] {
	return info.status === "idle" && info.compacting ? "working" : info.status;
}

/** 0:07, 12:34 or 1:02:03. */
export function elapsed(ms: number): string {
	const s = Math.max(0, Math.floor(ms / 1000));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const ss = String(s % 60).padStart(2, "0");
	return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function shortPath(path: string | undefined): string {
	const parts = String(path || "").split("/").filter(Boolean);
	return parts.length > 2 ? `…/${parts.slice(-2).join("/")}` : path || "";
}

export function shortModel(name: string): string {
	return String(name).replace(/\s*\(.*\)\s*$/, "").replace(/^Claude\s+/, "");
}

/** "Working · 0:42 · message queued" */
function running(what: string, since: number | undefined, queued: boolean | undefined, now: number): string {
	return `${what}${since ? ` · ${elapsed(now - since)}` : ""}${queued ? " · message queued" : ""}`;
}

/** One line under the session name that says what is going on. `question`: the oldest one it asks. */
export function statusLine(info: AgentInfo, question?: Prompt, now = Date.now()): StatusLine {
	if (question) return { text: `Needs you · ${question.title}`, cls: StatusClass.Waiting };
	if (info.status === "waiting") return { text: "Needs you in the terminal", cls: StatusClass.Waiting };
	if (info.compacting) return { text: running("Compacting context", info.compacting.since, info.queued, now), cls: StatusClass.Working };
	if (info.status === "working") return { text: running("Working", info.since, info.queued, now), cls: StatusClass.Working };
	const bits = [info.task || shortPath(info.cwd)];
	if (info.context?.percent != null) bits.push(`${Math.round(info.context.percent)}% context`);
	if (info.cost) bits.push(`$${info.cost.toFixed(2)}`);
	return { text: bits.filter(Boolean).join(" · "), cls: StatusClass.Idle };
}

/** The work bar's line. `phase`: what pi does right now (the transcript store's). */
export function workLine(info: AgentInfo, phase: string, now = Date.now()): string {
	return info.compacting ? running("Compacting context", info.compacting.since, info.queued, now) : running(phase, info.since, info.queued, now);
}
