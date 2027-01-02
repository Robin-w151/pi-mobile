// The session list's order and search; a computer's sheet sorts by `byRecency` too. Who needs you first is in
// ../rules.ts, which the whole app uses. No runes, so tests can import it.

import type { AgentInfo } from "../../../../../src/protocol.ts";
import { byWords, hasWords } from "../../shared/sheet/words.ts";

export const Sort = {
	/** Needs you → Working → Idle, each as `byUrgency` sorts it: the most recent first. */
	Status: "status",
	Recent: "recent",
	Name: "name",
} as const;
export type Sort = (typeof Sort)[keyof typeof Sort];
export const SORTS: ReadonlyArray<readonly [Sort, string]> = [
	[Sort.Status, "Status"],
	[Sort.Recent, "Recent"],
	[Sort.Name, "Name"],
];
/** The words for each `urgency`. */
export const STATUS_WORDS = ["Needs you", "Working", "Idle"] as const;

/** The sort this phone remembers, or the default. */
export function sessionSort(saved: unknown): Sort {
	return SORTS.find(([key]) => key === saved)?.[0] ?? Sort.Status;
}

export interface SessionGroup {
	/** The words over it; "" for a list that isn't split. */
	name: string;
	sessions: AgentInfo[];
}

const byName = (a: AgentInfo, b: AgentInfo) => byWords(a.name, b.name);
/** The most recently active first, by name among equals. */
export const byRecency = (a: AgentInfo, b: AgentInfo): number => (b.active || 0) - (a.active || 0) || byName(a, b);

/** The sessions as the list shows them, without empty groups. By status, each group keeps the order of `infos`. */
export function sessionGroups(infos: readonly AgentInfo[], sort: Sort, urgency: (info: AgentInfo) => 0 | 1 | 2): SessionGroup[] {
	const groups =
		sort === Sort.Status
			? STATUS_WORDS.map((name, u) => ({ name, sessions: infos.filter((a) => urgency(a) === u) }))
			: [{ name: "", sessions: [...infos].sort(sort === Sort.Name ? byName : byRecency) }];
	return groups.filter((g) => g.sessions.length);
}

/**
 * A folder as a search sees it: its last two parts, which the rows show. The whole path ("/Users/you/work/…") would
 * match "you" or "work" in every session.
 */
export const lastFolders = (cwd: string): string => cwd.split(/[\\/]/).filter(Boolean).slice(-2).join("/");

/** Whether a session matches what was typed: every word is in its name, task, folder, last reply or computer. */
export function sessionMatches(info: AgentInfo, query: string, computer = ""): boolean {
	return hasWords([info.name, info.task, lastFolders(info.cwd), info.last, computer].filter(Boolean).join("\n"), query);
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago" */
export function ago(ts: number, now = Date.now()): string {
	const min = Math.floor((now - ts) / 60_000);
	if (min < 1) return "just now";
	if (min < 60) return `${min} min ago`;
	const h = Math.floor(min / 60);
	if (h < 24) return `${h} h ago`;
	const d = Math.floor(h / 24);
	return d === 1 ? "yesterday" : `${d} days ago`;
}
