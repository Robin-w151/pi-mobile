// The pi sessions of this computer that no linked pi has open, for the phone's Resume.
// pi reads its own files: this only asks it, and never parses a session file itself.

import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import type { SessionInfo } from "@earendil-works/pi-coding-agent";
import type { HubRequest } from "./close.ts";
import { type ClosedSession, taskOf } from "./protocol.ts";

/** pi itself, as extensions get it. Imported when needed: Pilark's other entry points run without pi. */
const loadPi = () => import("@earendil-works/pi-coding-agent");

/** The most sessions the phone gets. */
export const CLOSED_MAX = 100;

/** What pi gives for a prompt without text. */
const NO_TEXT = "(no messages)";

/** A session on disk. Its path stays on this computer. */
export interface StoredSession extends Omit<ClosedSession, "missing"> {
	path: string;
}

/** Every session of the last reading by its ID, also open ones and those beyond the limit. */
let known = new Map<string, StoredSession>();

/** A session of the last reading; undefined also when nothing was read yet. */
export function storedSession(id: string): StoredSession | undefined {
	return known.get(id);
}

/**
 * The sessions open in the pis linked to the hub: session ID → agent. Throws when the hub can't say.
 * An older hub answers `agents` without the sessions, or not at all; then `status` has each pi's info.
 */
export async function openSessions(request: HubRequest): Promise<Map<string, string>> {
	const sessions = await request<{ sessions?: Record<string, string> }>("agents").then(
		(r) => r?.sessions,
		() => undefined,
	);
	if (sessions) return new Map(Object.entries(sessions));
	const agents = await request<{ agents?: { agent: string; sessionId: string }[] }>("status").then(
		(r) => r?.agents,
		() => undefined,
	);
	if (!agents) throw new Error("can't tell which sessions are open; try again");
	return new Map(agents.map((a) => [a.sessionId, a.agent]));
}

/** The custom session folder of a pi that has one. pi's manager can say so, though its type for extensions doesn't. */
export function customSessionDir(manager: object): string | undefined {
	const sm = manager as { usesDefaultSessionDir?: () => boolean; getSessionDir?: () => string };
	// Empty for a session that is only in memory.
	return sm.usesDefaultSessionDir?.() === false ? sm.getSessionDir?.() || undefined : undefined;
}

/** The closed sessions, the latest activity first. `more`: there are older ones. */
export async function closedSessions(open: ReadonlyMap<string, string>, customDir?: string): Promise<{ sessions: ClosedSession[]; more?: true }> {
	const closed = (await read(open, customDir)).filter((s) => !open.has(s.id));
	const sessions = await Promise.all(
		closed.slice(0, CLOSED_MAX).map(async ({ path: _path, ...s }): Promise<ClosedSession> => {
			const there = await stat(s.cwd).then((f) => f.isDirectory(), () => false);
			return there ? s : { ...s, missing: true };
		}),
	);
	return { sessions, ...(closed.length > CLOSED_MAX ? { more: true as const } : {}) };
}

let reading: { key: string; sessions: Promise<StoredSession[]> } | undefined;

/** Requests at the same time share one reading, unless a session opened or closed in between. */
function read(open: ReadonlyMap<string, string>, customDir?: string): Promise<StoredSession[]> {
	const key = JSON.stringify([customDir, [...open.keys()].sort()]);
	if (reading?.key === key) return reading.sessions;
	const sessions = readSessions(open, customDir).finally(() => {
		if (reading?.sessions === sessions) reading = undefined;
	});
	reading = { key, sessions };
	return sessions;
}

async function readSessions(open: ReadonlyMap<string, string>, customDir?: string): Promise<StoredSession[]> {
	const { SessionManager } = await loadPi();
	const [own, custom] = await Promise.all([
		readDefaultFolder(open),
		// By file name, not by time, so nothing tells when the latest are there: read all of it.
		customDir ? SessionManager.listAll(customDir) : [],
	]);
	const sessions = stored([...own, ...custom]);
	known = new Map(sessions.map((s) => [s.id, s]));
	return sessions;
}

/** pi reads the files changed last first. Stops it once the latest closed sessions are there: there can be gigabytes. */
async function readDefaultFolder(open: ReadonlyMap<string, string>): Promise<readonly SessionInfo[]> {
	const { getAgentDir, SessionManager } = await loadPi();
	const changed = await changeTimes(join(getAgentDir(), "sessions"));
	const stop = new AbortController();
	let soFar: readonly SessionInfo[] = [];
	const enough = (sessions: readonly SessionInfo[]) => {
		const closed = stored(sessions).filter((s) => !open.has(s.id));
		if (closed.length <= CLOSED_MAX) return false;
		// pi reads several files at once, so a large recent one can still be missing.
		const last = closed[CLOSED_MAX - 1].active;
		const read = new Set(sessions.map((s) => s.path));
		return ![...changed].some(([path, at]) => at >= last && !read.has(path));
	};
	try {
		return await SessionManager.listAll((_loaded, _total, sessions) => {
			if (!sessions || stop.signal.aborted || !enough(sessions)) return;
			soFar = sessions;
			stop.abort();
		}, stop.signal);
	} catch (e) {
		// Stopping makes pi throw.
		if (stop.signal.aborted) return soFar;
		throw e;
	}
}

/** When each session file of pi's default folder last changed. */
async function changeTimes(dir: string): Promise<Map<string, number>> {
	const names = (folder: string) => readdir(folder).catch(() => []);
	const files = await Promise.all((await names(dir)).map(async (d) => (await names(join(dir, d))).map((f) => join(dir, d, f))));
	const times = await Promise.all(
		files
			.flat()
			.filter((f) => f.endsWith(".jsonl"))
			.map(async (f) => [f, await stat(f).then((s) => s.mtimeMs, () => 0)] as const),
	);
	return new Map(times);
}

/** Each session once, the latest activity first, without those that have no message or no folder. */
function stored(infos: readonly SessionInfo[]): StoredSession[] {
	const byId = new Map<string, StoredSession>();
	for (const i of infos) {
		const active = i.modified.getTime();
		if (!i.messageCount || !i.cwd || (byId.get(i.id)?.active ?? -1) >= active) continue;
		const task = i.firstMessage === NO_TEXT ? undefined : taskOf(i.firstMessage);
		byId.set(i.id, {
			id: i.id,
			...(i.name ? { name: i.name } : {}),
			...(task ? { task } : {}),
			cwd: i.cwd,
			active,
			messages: i.messageCount,
			path: i.path,
		});
	}
	return [...byId.values()].sort((a, b) => b.active - a.active);
}
