// Keeps a sheet about a session's documents true.

import { untrack } from "svelte";
import { getConnectionStore } from "../connection/connection.svelte.ts";
import { getSessionsStore } from "../sessions/sessions.svelte.ts";
import { getTranscriptStore } from "../transcript/transcript.svelte.ts";

/**
 * Runs `load` now, and again whenever the session moves on (it does something, leaves, comes back) or its computer
 * does: one at a time, and what happens during a load runs it again a second after it. Returns how to run it for
 * another reason, e.g. Try again. Call it while the component initialises; it ends with it.
 */
export function followSession(agent: string, load: () => Promise<void>): () => void {
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const transcript = getTranscriptStore();
	let busy = false;
	let again = false;
	let ended = false;

	async function refresh(): Promise<void> {
		if (busy) return void (again = true);
		busy = true;
		again = false;
		await load();
		if (again) await new Promise((r) => setTimeout(r, 1000));
		busy = false;
		if (again && !ended) void refresh();
	}

	const computer = $derived.by(() => {
		const id = connection.machineOf(agent);
		return id && connection.state(id);
	});
	$effect(() => {
		void [sessions.agents.get(agent), computer]; // an info is a new object each time
		untrack(refresh);
	});
	$effect(() => {
		const stop = transcript.listen({
			event(ev) {
				if (!("agent" in ev) || ev.agent !== agent) return;
				// A step that ended may have changed a file; a reset may have left the call that wrote it.
				if (ev.type === "reset" || (ev.type === "item" && ev.item.k === "tool")) void refresh();
			},
		});
		return () => {
			stop();
			ended = true;
		};
	});
	return () => void refresh();
}
