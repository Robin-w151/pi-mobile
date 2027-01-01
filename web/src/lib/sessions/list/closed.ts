// The closed sessions of a computer, for Resume: whether it can list them, and what the phone says about them. No runes,
// so tests can import it.

import type { ClosedSession } from "../../../../../src/protocol.ts";
import type { ConnectionStoreInterface } from "../../connection/connection.svelte.ts";
import { hasWords } from "../../shared/sheet/words.ts";
import { shortPath } from "../status.ts";
import { ago, lastFolders } from "./sorting.ts";

/** What the computer answers, the latest first. `more`: it has older ones. */
export interface ClosedList {
	sessions: readonly ClosedSession[];
	more?: true;
}

/** What it answers when it resumes one (`Resumed` in src/resume.ts), apart from the question about trust. */
export type Resumed = { name: string; paneId: string } | { open: string } | { starting: true };

/** Whether a computer lists its closed sessions and resumes them (its hub knows `resume`). */
export function canResume({ features }: Pick<ConnectionStoreInterface, "features">, machine: string | undefined): boolean {
	return !!machine && !!features.get(machine)?.has("resume");
}

/** Its name, else its folder's, as an open session without a name shows it. */
export const closedName = ({ name, cwd }: ClosedSession): string => name || cwd.split(/[\\/]/).filter(Boolean).pop() || cwd;

/** "yesterday · Fix the rounding in the report"; without a first prompt the folder. */
export const closedSub = ({ active, task, cwd }: ClosedSession, now = Date.now()): string => `${ago(active, now)} · ${task || shortPath(cwd)}`;

/** Whether every word typed is in its name, first prompt or folder. */
export const closedMatches = (s: ClosedSession, query: string): boolean => hasWords([closedName(s), s.task, lastFolders(s.cwd)].filter(Boolean).join("\n"), query);

/** When the computer's Pilark doesn't know closed sessions at all. */
export const updateToResume = (where: string): string => `Update Pilark on ${where} to resume its sessions here.`;

// A pi that was started before its computer's hub was updated.
const older = (message: string) => /unknown request (closedSessions|resume)/.test(message);

/** Why the list didn't come, or a session didn't start, in words. */
export function closedError(message: string, where: string): string {
	if (older(message)) return `Restart pi on ${where} to resume its sessions here.`;
	return `${message.charAt(0).toUpperCase()}${message.slice(1).replace(/\.?$/, ".")}`;
}
/** Whether asking again could help. */
export const canAskAgain = (message: string): boolean => !older(message);
