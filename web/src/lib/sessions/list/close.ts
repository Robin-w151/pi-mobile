// Closing a session (`/close` in its pi): what it does there, in words, and doing it. No runes, so tests can import it.

import type { AgentInfo } from "../../../../../src/protocol.ts";
import { ToastLevel } from "../../shared/toasts/toasts.svelte.ts";
import type { Questions } from "../rules.ts";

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
	};
	sessions: {
		readonly agents: ReadonlyMap<string, AgentInfo>;
		readonly prompts: ReadonlyMap<string, Questions>;
		startClosing: (agent: string) => void;
		stopClosing: (agent: string) => boolean;
	};
	toasts: { show: (text: string, level?: "error") => void };
}

export function closeText(info: AgentInfo, { connection }: Pick<CloseStores, "connection">): CloseText {
	const computer = connection.machineName(info.agent) || connection.device?.host || "your computer";
	if (connection.agentsOf(connection.machineOf(info.agent) ?? "").length <= 1)
		return {
			last: true,
			label: "Start a new session",
			icon: "refresh",
			short: `Last pi on ${computer}: it stays open`,
			confirm: `Start a new session in ${info.name}? The last pi on ${computer} stays open so this phone can reach it.`,
			note: `This is the only pi on ${computer}, so it starts a new session instead of quitting. The old one stays on disk: /resume opens it.`,
		};
	const quits = `uits pi on ${computer}${info.herdr ? " and closes its herdr tab" : ""}`;
	return {
		last: false,
		label: "Close session",
		icon: "x",
		short: info.herdr ? "Quits pi and closes its herdr tab" : `Q${quits}`,
		confirm: `Close ${info.name}? This q${quits}.`,
		note: `Q${quits}. The session stays on disk: /resume opens it.`,
	};
}

/** Closes being sent, so a second tap (menu row, sheet button) doesn't send another. */
const sending = new Set<string>();

/** Confirms, then closes the session (stopping it first if busy) and the sheet that asked. True once it was sent. */
export async function closeSession(agent: string, stores: CloseStores, sheet: { close: () => void }): Promise<boolean> {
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
		sheet.close();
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
