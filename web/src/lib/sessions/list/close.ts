// Closing a session (`/close` in its pi): what it does there, in words, and doing it. No runes, so tests can import it.

import type { AgentInfo } from "../../../../../src/protocol.ts";
import { ToastLevel } from "../../shared/toasts/toasts.svelte.ts";
import type { Questions } from "../rules.ts";
import { canResume } from "./closed.ts";

export interface CloseText {
	/** The last session on a computer doesn't quit: it starts a new session, so the phone can still reach that computer. */
	last: boolean;
	label: string;
	icon: string;
	/** For the menu's row. */
	short: string;
	confirm: string;
	/** For the session's sheet. */
	note: string;
}

/** What it needs of the stores. */
export interface CloseStores {
	connection: {
		call: (m: string, p: unknown, agent: string) => Promise<unknown>;
		machineOf: (agent: string) => string | undefined;
		machineName: (agent: string) => string;
		agentsOf: (id: string) => string[];
		readonly device: { host: string } | null;
		readonly features: ReadonlyMap<string, ReadonlySet<string>>;
	};
	sessions: {
		readonly agents: ReadonlyMap<string, AgentInfo>;
		readonly prompts: ReadonlyMap<string, Questions>;
		readonly closing: ReadonlySet<string>;
		startClosing: (agent: string) => void;
		stopClosing: (agent: string) => boolean;
	};
	toasts: { show: (text: string, level?: "error") => void };
}

type TextStores = Pick<CloseStores, "connection"> & { sessions: Pick<CloseStores["sessions"], "agents" | "closing"> };

/** How the session comes back: from the phone, if its computer can resume it and a pi in herdr is still there afterwards. */
function wayBack(info: AgentInfo, last: boolean, { connection, sessions }: TextStores): string {
	const machine = connection.machineOf(info.agent);
	const stays = ({ agent }: AgentInfo) => (agent === info.agent ? last : !sessions.closing.has(agent));
	const inHerdr = [...sessions.agents.values()].some((a) => a.herdr && connection.machineOf(a.agent) === machine && stays(a));
	return inHerdr && canResume(connection, machine) ? "Resume in the session list opens it again." : "/resume opens it.";
}

export function closeText(info: AgentInfo, stores: TextStores): CloseText {
	const { connection } = stores;
	const computer = connection.machineName(info.agent) || connection.device?.host || "your computer";
	if (connection.agentsOf(connection.machineOf(info.agent) ?? "").length <= 1)
		return {
			last: true,
			label: "Start a new session",
			icon: "refresh",
			short: `Last pi on ${computer}: it stays open`,
			confirm: `Start a new session in ${info.name}? The last pi on ${computer} stays open so this phone can reach it.`,
			note: `This is the only pi on ${computer}, so it starts a new session instead of quitting. The old one stays on disk: ${wayBack(info, true, stores)}`,
		};
	const quits = `uits pi on ${computer}${info.herdr ? " and closes its herdr tab" : ""}`;
	return {
		last: false,
		label: "Close session",
		icon: "x",
		short: info.herdr ? "Quits pi and closes its herdr tab" : `Q${quits}`,
		confirm: `Close ${info.name}? This q${quits}.`,
		note: `Q${quits}. The session stays on disk: ${wayBack(info, false, stores)}`,
	};
}

/** Closes being sent, so a second tap (menu row, sheet button) doesn't send another. */
const sending = new Set<string>();

/** Confirms, then closes the session (stopping it first if busy). Calls `done` and returns true once it was sent. */
export async function closeSession(agent: string, stores: CloseStores, done: () => void): Promise<boolean> {
	const { connection, sessions, toasts } = stores;
	const info = sessions.agents.get(agent);
	if (!info || sending.has(agent)) return false;
	const text = closeText(info, stores);
	const busy = info.status !== "idle" || !!sessions.prompts.get(agent)?.size;
	if (!confirm(`${text.confirm}${busy ? " It's working: this stops it first." : ""}`)) return false;
	sending.add(agent);
	try {
		// `/close` waits for pi to be idle: stop the run first, or it would wait for all of it.
		if (busy) await connection.call("abort", {}, agent);
		if (!text.last) {
			sessions.startClosing(agent);
			// If it doesn't leave (pi decided otherwise), a later stop must still be reported.
			setTimeout(() => sessions.stopClosing(agent), 30_000);
		}
		await connection.call("close", {}, agent);
		done();
		toasts.show(text.last ? "Starting a new session…" : `Closing ${info.name}…`);
		return true;
	} catch (e: any) {
		sessions.stopClosing(agent);
		toasts.show(e.message, ToastLevel.Error);
		return false;
	} finally {
		sending.delete(agent);
	}
}
