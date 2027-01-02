// Starting pi on a computer, for a new session or a closed one: who carries the request, and what the phone waits for
// meanwhile. No runes, so tests can import it.

import type { AgentInfo } from "../../../../../src/protocol.ts";

/** What it needs of the stores. */
export interface StartStores {
	connection: {
		machineOf: (agent: string) => string | undefined;
		reachable: (agent: string) => boolean;
	};
	sessions: {
		readonly agents: ReadonlyMap<string, AgentInfo>;
		unavailable: (agent: string) => string;
	};
}

interface NamedStores extends StartStores {
	connection: StartStores["connection"] & { get: (id: string) => { name: string } | undefined };
}

/** The sessions on a computer. */
export function sessionsOn(machine: string | undefined, { connection, sessions }: StartStores): AgentInfo[] {
	return [...sessions.agents.values()].filter((a) => connection.machineOf(a.agent) === machine);
}

/** The computers to choose from, with their names: those with a session in herdr, and `machine` also when it has none any more. */
export function computersFor(machine: string | undefined, { connection, sessions }: NamedStores): [id: string, name: string][] {
	const ids = [...sessions.agents.values()].filter((a) => a.herdr || connection.machineOf(a.agent) === machine).map((a) => connection.machineOf(a.agent));
	return [...new Set(ids)].filter((id) => id !== undefined).map((id) => [id, connection.get(id)?.name || "Computer"]);
}

/**
 * Any session in herdr on a computer carries the request, one of `tooOld` only when there is no other. `why`: the reason
 * when none can, in words.
 */
export function starterOn(machine: string | undefined, where: string, stores: StartStores, tooOld: ReadonlySet<string> = new Set()): { agent?: string; why: string } {
	const there = sessionsOn(machine, stores);
	const able = there.filter((a) => a.herdr && !stores.sessions.unavailable(a.agent));
	const agent = (able.find((a) => !tooOld.has(a.agent)) ?? able[0])?.agent;
	if (agent) return { agent, why: "" };
	return { why: there.some((a) => !stores.connection.reachable(a.agent)) ? `${where} can't be reached right now.` : `No pi in herdr is shared on ${where} right now.` };
}

/** The session the phone opens when it arrives. */
export interface Waiting {
	begin: () => void;
	/** Nothing was started. Leaves it alone when the phone waits for another session by now. */
	end: () => void;
	/** Whether pi may have started in spite of this error, so that the phone goes on waiting. Without it, never. */
	goesOn?: (error: unknown) => boolean;
}

/**
 * Sends the request that starts pi. `trust`: nothing was started, because pi would ask in its terminal whether to trust
 * this folder. Otherwise `reply` is what the computer answered. Throws what the request throws.
 */
export async function startPi<Reply>(waiting: Waiting, request: () => Promise<Reply>): Promise<{ trust: string } | { trust?: undefined; reply: Reply }> {
	try {
		waiting.begin();
		const reply = await request();
		const trust = (reply as { trust?: unknown } | null | undefined)?.trust;
		if (typeof trust !== "string") return { reply };
		waiting.end();
		return { trust };
	} catch (e) {
		if (!waiting.goesOn?.(e)) waiting.end();
		throw e;
	}
}

/** When the sheet that could ask about trust is closed by then. */
export const needsTrust = (path: string): string => `pi didn't start: it needs to know if you trust ${path}`;
