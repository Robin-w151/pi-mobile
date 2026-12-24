// Between paired and not: starting the connections, and forgetting every computer.

import type { Stores } from "../../app/stores.ts";

/** Connects to this phone's computers: when the app opens, and right after the first pairing. */
export function connect({ connection, sessions, transcript }: Pick<Stores, "connection" | "sessions" | "transcript">): void {
	transcript.setEmpty({ kind: "connecting" });
	sessions.restore();
	connection.start();
}

/** Forgets every computer and shows how to pair. `reason`: why there is no pairing any more, or why it failed. */
export function unpaired({ connection, transcript, offers }: Pick<Stores, "connection" | "transcript" | "offers">, reason?: string): void {
	connection.stop();
	for (const m of connection.machines) connection.remove(m.id);
	// The app can pair again without a reload (Connect to pi): nothing of this pairing may linger.
	transcript.clear();
	offers.clear();
	transcript.setEmpty({ kind: "unpaired", reason });
}
