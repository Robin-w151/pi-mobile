// Opens the sheets of this folder. Each gets the stores its head needs; its content gets its own.

import type { ConnectionStoreInterface } from "../../connection/connection.svelte.ts";
import type { SheetStoreInterface } from "../../shared/sheet/sheet.svelte.ts";
import type { SessionsStoreInterface } from "../sessions.svelte.ts";
import { shortPath } from "../status.ts";
import { canResume } from "./closed.ts";
import ClosedSessions from "./ClosedSessions.svelte";
import NewSession from "./NewSession.svelte";
import SessionActions from "./SessionActions.svelte";
import Sessions from "./Sessions.svelte";

interface Stores {
	sheets: SheetStoreInterface;
	connection: ConnectionStoreInterface;
	sessions: SessionsStoreInterface;
}

/** Where you were in the session list, to come back to from a session's sheet. */
export interface ListPlace {
	typed: string;
	/** The list's height when the search began. */
	height: number;
	scroll: number;
	/** The session whose sheet you opened. */
	agent: string;
}

/** The session list, at its top or at `place`. */
export function openSessions({ sheets, connection }: Pick<Stores, "sheets" | "connection">, place?: ListPlace): void {
	sheets.open(Sessions, { place }, {
		title: "Sessions",
		subtitle: () => (connection.several ? `On ${connection.machines.length} computers` : `On ${connection.device?.host || "your computer"}`),
		cls: "col",
		// Not the search: focusing that would bring up the keyboard over the list.
		focusSel: place ? `.row-wrap[data-agent="${CSS.escape(place.agent)}"] .row` : ".sessions-list .row",
	});
}

/** One session: rename or close it. `onback` opens what led here. */
export function openSession({ sheets, connection, sessions }: Stores, agent: string, onback: () => void): void {
	let known = sessions.agents.get(agent);
	if (!known) return onback();
	let computer = connection.machineName(agent);
	/** What the sheet shows once the session has left: what was known last. */
	const info = () => (known = sessions.agents.get(agent) ?? known!);
	sheets.open(SessionActions, { agent, info, onback }, {
		title: () => info().name,
		subtitle: () => {
			computer = connection.machineName(agent) || computer;
			return [connection.several ? computer : "", info().task || shortPath(info().cwd)].filter(Boolean).join(" · ");
		},
		focusTitle: true,
	});
}

/** The computers that can start pi now: a session in herdr there can be reached. */
const startsPi = ({ connection, sessions }: Stores): Set<string | undefined> =>
	new Set([...sessions.agents.values()].filter((a) => a.herdr && connection.reachable(a.agent)).map((a) => connection.machineOf(a.agent)));

/** Whether some computer can resume a closed session now. */
export const offersResume = (stores: Stores): boolean => [...startsPi(stores)].some((id) => canResume(stores.connection, id));

/**
 * Starts pi in a new herdr tab, on `machine` or else the computer of the session on screen, if it can. `prompt`: what
 * was typed already.
 */
export function openNewSession(stores: Stores, machine?: string, prompt = ""): void {
	const { sheets, connection, sessions } = stores;
	const able = startsPi(stores);
	const target = [machine, connection.machineOf(sessions.current), ...able].find((id) => able.has(id)) ?? machine;
	const where = () => connection.get(target)?.name || "your computer";
	sheets.open(NewSession, { machine: target, where, typed: prompt }, {
		title: "New session",
		subtitle: () => `Starts pi in a new herdr tab on ${where()}`,
		// Not the folder: it is filled in already, and focusing it would bring up the keyboard over Start pi. After a
		// change of computer, the one you chose.
		focusTitle: !machine,
		focusSel: machine && '.seg [aria-pressed="true"]',
	});
}

/**
 * The closed sessions of `machine`, or else of the computer of the session on screen, if it can resume them. `words`:
 * what was searched for already.
 */
export function openClosedSessions(stores: Stores, machine?: string, words = ""): void {
	const { sheets, connection, sessions } = stores;
	const able = [...startsPi(stores)].filter((id) => canResume(connection, id));
	const home = connection.machineOf(sessions.current);
	// One you chose also when it can't: the sheet says why.
	const target = machine ?? (able.includes(home) ? home : able[0]);
	const where = () => connection.get(target)?.name || "your computer";
	sheets.open(ClosedSessions, { machine: target, where, words }, {
		title: "Resume a session",
		subtitle: () => `Opens in a new herdr tab on ${where()}`,
		cls: "col",
		// The sessions aren't there yet, and the search would bring up the keyboard.
		focusTitle: !machine,
		focusSel: machine && '.seg [aria-pressed="true"]',
	});
}
