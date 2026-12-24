// What a sheet about one of your messages follows while it is open.

import { getSessionsStore } from "../../sessions/sessions.svelte.ts";
import { getTranscriptStore } from "../transcript.svelte.ts";
import { GONE, presence, Presence, type YourMessage } from "./message.ts";

/** Why the message can't be sent again from where it was now, in words; empty while it can. Call it while a component initialises. */
export function whyNotRedo(item: YourMessage, agent: string): () => string {
	const sessions = getSessionsStore();
	const transcript = getTranscriptStore();
	const why = $derived(sessions.unavailable(agent) || (presence(item, agent, transcript) === Presence.Gone ? GONE : ""));
	return () => why;
}
