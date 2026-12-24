// Going back to one of your messages.

import type { ConnectionStoreInterface } from "../../connection/connection.svelte.ts";
import { ToastLevel, type ToastsStoreInterface } from "../../shared/toasts/toasts.svelte.ts";
import type { Edit, YourMessage } from "./message.ts";

/** Whether a session can go back to one of your messages (its computer knows `redo`). */
export function canRedo(connection: ConnectionStoreInterface, agent: string | null | undefined): boolean {
	const machine = connection.machineOf(agent);
	return !!machine && !!connection.features.get(machine)?.has("redo");
}

/**
 * Sends a message again from where it was, as it was or edited. True once pi has gone back and sent it, which can take
 * a while when it stops a long step first. An error is told in a toast.
 */
export async function redo({ connection, toasts }: { connection: ConnectionStoreInterface; toasts: ToastsStoreInterface }, { id, ts }: YourMessage, agent: string, edit?: Edit): Promise<boolean> {
	try {
		await connection.call("redo", { id, ts, ...edit }, agent);
		toasts.show(edit ? "Sent from there" : "Sent again from there");
		return true;
	} catch (e: any) {
		// A pi older than its computer's hub doesn't know the request.
		toasts.show(/unknown request redo/.test(e.message) ? "Update pi-mobile in that pi to redo from the phone" : e.message, ToastLevel.Error);
		return false;
	}
}
