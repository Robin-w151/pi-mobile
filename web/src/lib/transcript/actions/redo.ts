// Going back to one of your messages.

import type { ConnectionStoreInterface } from "../../connection/connection.svelte.ts";

/** Whether a session can go back to one of your messages (its computer knows `redo`). */
export function canRedo(connection: ConnectionStoreInterface, agent: string | null | undefined): boolean {
	const machine = connection.machineOf(agent);
	return !!machine && !!connection.features.get(machine)?.has("redo");
}
