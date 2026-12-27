// The files pi wrote or edited in a session (src/documents.ts): whether there are any, and the list of them. One
// to read is opened by the store (documents.svelte.ts).

import type { ConnectionStoreInterface } from "../connection/connection.svelte.ts";
import type { SessionsStoreInterface } from "../sessions/sessions.svelte.ts";
import type { SheetStoreInterface } from "../shared/sheet/sheet.svelte.ts";
import Documents from "./Documents.svelte";

interface Stores {
	sheets: SheetStoreInterface;
	sessions: SessionsStoreInterface;
}

/** Whether the files pi wrote in a session can be read here (its computer knows `documents`). */
export function hasDocuments(connection: ConnectionStoreInterface, agent: string | null | undefined): boolean {
	const machine = connection.machineOf(agent);
	return !!machine && !!connection.features.get(machine)?.has("documents");
}

/** The session's name, also once it has left. */
export function nameOf(sessions: SessionsStoreInterface, agent: string): () => string {
	let name = "pi";
	return () => (name = sessions.agents.get(agent)?.name || name);
}

/** Every document of a session, latest change first. */
export function openDocuments({ sheets, sessions }: Stores, agent: string): void {
	sheets.open(Documents, { agent }, { title: "Documents", subtitle: nameOf(sessions, agent), cls: "col lift", focusTitle: true });
}
