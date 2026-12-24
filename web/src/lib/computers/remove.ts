// A computer leaves this phone: removed here, removed on another of your computers, or it removed the phone itself.

import type { Stores } from "../app/stores.ts";
import { Unauthorized } from "../connection/fleet.ts";
import { ToastLevel } from "../shared/toasts/toasts.svelte.ts";
import { unpaired } from "./pairing/connect.ts";

export type RemoveStores = Pick<Stores, "toasts" | "connection" | "sessions" | "transcript" | "notifications" | "offers">;

/** Forgets a computer with its sessions; false if it was gone already. */
function forget(stores: RemoveStores, id: string, reason: string): boolean {
	const { connection, sessions, transcript } = stores;
	if (!connection.get(id)) return false;
	for (const agent of connection.remove(id)) sessions.remove(agent);
	if (connection.machines.length) transcript.leaveMissing();
	else unpaired(stores, reason);
	return true;
}

/** Revokes this phone on a computer, then forgets the computer, also when it can't be reached. */
export async function removeComputer(stores: RemoveStores, id: string): Promise<void> {
	const { toasts, connection, notifications } = stores;
	const m = connection.get(id);
	if (!m) return;
	let revoked = true;
	try {
		await connection.rpcOn(id, "revoke", { ids: [m.d] });
	} catch (e) {
		revoked = e instanceof Unauthorized; // it had revoked this phone already
	}
	if (forget(stores, id, "You removed every computer"))
		toasts.show(`${m.name} removed${revoked ? "" : " on this phone only. To revoke its access, run /remote devices there"}`, revoked ? undefined : ToastLevel.Warning);
	// Also when it is long gone: it may still hold the key that signs this phone's notifications.
	if (connection.machines.length) void notifications.rotateKey();
}

/** A computer no longer knows this phone. */
export function computerRevoked(stores: RemoveStores, id: string, reason: string): void {
	const name = stores.connection.get(id)?.name;
	if (forget(stores, id, reason) && stores.connection.machines.length) stores.toasts.show(`${name || "A computer"} removed this phone`, ToastLevel.Warning);
}
