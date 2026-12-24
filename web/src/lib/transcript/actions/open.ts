// Opens the sheets of this folder.

import type { SessionsStoreInterface } from "../../sessions/sessions.svelte.ts";
import type { SheetStoreInterface } from "../../shared/sheet/sheet.svelte.ts";
import EditMessage from "./EditMessage.svelte";
import { aboutMessage, type YourMessage } from "./message.ts";
import MessageActions from "./MessageActions.svelte";

interface Stores {
	sheets: SheetStoreInterface;
	sessions: SessionsStoreInterface;
}

/** One of your messages: send it again from there (as it was, or edited), cite it or copy it. */
export function openMessage({ sheets, sessions }: Stores, item: YourMessage, agent: string): void {
	if (sessions.agents.has(agent)) sheets.open(MessageActions, { item, agent }, { title: "Your message", subtitle: aboutMessage(item) });
}

/** Changes its words and attachments, to send it from where it was. Call it in the tap: it focuses the words. */
export function openEdit({ sheets, sessions }: Stores, item: YourMessage, agent: string): void {
	let name = sessions.agents.get(agent)?.name;
	if (name !== undefined) sheets.open(EditMessage, { item, agent }, { title: "Edit and redo", subtitle: () => (name = sessions.agents.get(agent)?.name ?? name), focusSel: "textarea" });
}
