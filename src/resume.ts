// Resumes a closed pi session in a new herdr tab, for the phone. The phone names a session by its ID: the path of its
// file comes from pi's own list, so the phone can't make pi open any other file.

import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import type { HubRequest } from "./close.ts";
import { closedSessions, openSessions, storedSession } from "./closed-sessions.ts";
import { inHerdr, mayRun, spawnPi } from "./herdr.ts";
import { settleTrust } from "./project-trust.ts";
import { isTrust, Trust } from "./trust.ts";

const STARTING_KEY = Symbol.for("pilark.startingSessions");
/** `launches`: whether the request that has the session gets through the checks and starts pi. */
interface Claim {
	launches: Promise<boolean>;
	decide: (launches: boolean) => void;
}
type G = typeof globalThis & { [STARTING_KEY]?: Map<string, Claim> };

/** The sessions this pi is starting, by ID. On globalThis, because /new and /reload load the extension again. */
const starting = (): Map<string, Claim> => ((globalThis as G)[STARTING_KEY] ??= new Map());

/** How long a started session may take to link to the hub, and how often to look. Tests shorten both. */
export const resumeTiming = { linkMs: 60_000, pollMs: 1000 };

export interface ResumeOptions {
	request: HubRequest;
	/** The custom session folder of this pi, if it has one. */
	customDir?: string;
	/** Like `request`, through the link this pi has by then: /new replaces the bridge that got the request. */
	laterRequest: HubRequest;
}

/** What the phone hears: started, open in that agent, starting already, or "trust this folder?". */
export type Resumed = { name: string; paneId: string } | { open: string } | { starting: true } | { trust: string };

export async function resumeSession(p: { id?: unknown; trust?: unknown }, { request, customDir, laterRequest }: ResumeOptions): Promise<Resumed> {
	if (!inHerdr()) throw new Error("no herdr here to start pi in");
	const id = String(p.id ?? "");
	// Before the first wait, so that two requests can't both get through the checks.
	let mine = claim(id);
	while (!mine) {
		// Another request has it. If that one gives up, e.g. to ask about trust, this one makes the checks itself.
		if (!(await starting().get(id)?.launches)) {
			mine = claim(id);
			continue;
		}
		const agent = (await openSessions(request)).get(id);
		return agent ? { open: agent } : { starting: true };
	}
	const release = () => {
		if (starting().get(id) === mine) starting().delete(id);
	};
	let started = false;
	try {
		if (!storedSession(id)) await closedSessions(await openSessions(request), customDir);
		const session = storedSession(id);
		const path = session && resolve(session.path);
		// pi starts an empty session, without a word, when the file isn't there.
		if (!path || !(await stat(path).then((f) => f.isFile(), () => false))) throw new Error("that session is no longer on this computer");
		const agent = (await openSessions(request)).get(id);
		if (agent) return { open: agent };
		const { cwd } = session;
		if (!(await stat(cwd).then((f) => f.isDirectory(), () => false)))
			throw new Error(`${cwd} no longer exists; pi's /resume in a terminal can continue the session elsewhere`);
		// Without an answer pi would ask in its terminal, before the phone can see the session.
		const { ask, trust } = await settleTrust(cwd, isTrust(p.trust) ? p.trust : Trust.Ask);
		if (ask) return { trust: cwd };
		mine.decide(true);
		try {
			const pi = await spawnPi({ cwd, session: path, trust });
			started = true;
			return pi;
		} catch (e) {
			// Another try could open the session twice.
			started = mayRun(e);
			throw e;
		}
	} finally {
		if (started) void linked(id, laterRequest).finally(release);
		else release();
		mine.decide(false); // unless it has started pi
	}
}

/** Undefined when a request has it already. */
function claim(id: string): Claim | undefined {
	if (starting().has(id)) return undefined;
	let decide = (_launches: boolean) => {};
	const launches = new Promise<boolean>((r) => (decide = r));
	const mine = { launches, decide };
	starting().set(id, mine);
	return mine;
}

/** Waits until the session is open in a linked pi, or too long. */
async function linked(id: string, request: HubRequest): Promise<void> {
	const end = Date.now() + resumeTiming.linkMs;
	while (Date.now() < end) {
		// The hub may be moving: look again.
		if ((await openSessions(request).catch(() => undefined))?.has(id)) return;
		await new Promise<void>((r) => setTimeout(r, resumeTiming.pollMs).unref());
	}
}
