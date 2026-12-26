// Opens the sheets of this folder: the Markdown files pi wrote or edited in a session (src/documents.ts).

import type { ConnectionStoreInterface } from "../connection/connection.svelte.ts";
import type { SessionsStoreInterface } from "../sessions/sessions.svelte.ts";
import type { SheetStoreInterface } from "../shared/sheet/sheet.svelte.ts";
import Document from "./Document.svelte";
import Documents from "./Documents.svelte";
import { Reader } from "./reader.svelte.ts";
import type { DocumentRef } from "./reading.ts";

interface Stores {
	sheets: SheetStoreInterface;
	connection: ConnectionStoreInterface;
	sessions: SessionsStoreInterface;
}

/** Whether the files pi wrote in a session can be read here (its computer knows `documents`). */
export function hasDocuments(connection: ConnectionStoreInterface, agent: string | null | undefined): boolean {
	const machine = connection.machineOf(agent);
	return !!machine && !!connection.features.get(machine)?.has("documents");
}

/** The session's name, also once it has left. */
function nameOf(sessions: SessionsStoreInterface, agent: string): () => string {
	let name = "pi";
	return () => (name = sessions.agents.get(agent)?.name || name);
}

/** Every document of a session, latest change first. */
export function openDocuments({ sheets, sessions }: Stores, agent: string): void {
	sheets.open(Documents, { agent }, { title: "Documents", subtitle: nameOf(sessions, agent), focusTitle: true });
}

/** One document, to read. */
export function openDocument({ sheets, connection, sessions }: Stores, doc: DocumentRef, agent: string): void {
	const reader = new Reader(connection, sessions, doc, agent);
	const name = nameOf(sessions, agent);
	const title = () => document.getElementById("sheetTitle")!;
	sheets.open(Document, { reader, title }, { title: doc.name, subtitle: () => reader.where || name(), cls: "col doc doc-frame", focusTitle: true });
}
