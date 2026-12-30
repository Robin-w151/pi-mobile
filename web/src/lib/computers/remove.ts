// A computer leaves this phone: removed here, or on another of your computers.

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

/** Revokes this phone on a computer, then forgets the computer, also when it can't be reached. `reason`: for the pairing screen, if it was the last one. */
export async function removeComputer(stores: RemoveStores, id: string, reason = "You removed every computer"): Promise<void> {
	const { toasts, connection, notifications } = stores;
	const m = connection.get(id);
	if (!m) return;
	let open = ""; // what may be left to do there
	try {
		await connection.rpcOn(id, "revoke", { ids: [m.d] });
	} catch (e) {
		// Refused: it probably removed this phone, but a wrong clock looks the same.
		open = e instanceof Unauthorized ? ". If it still lists this phone, revoke it there with /remote devices" : " on this phone only. To revoke its access, run /remote devices there";
	}
	if (forget(stores, id, reason)) toasts.show(`${m.name || "Computer"} removed${open}`, open ? ToastLevel.Warning : undefined);
	// Also when it is long gone: it may still hold the key that signs this phone's notifications.
	if (connection.machines.length) void notifications.rotateKey();
}
