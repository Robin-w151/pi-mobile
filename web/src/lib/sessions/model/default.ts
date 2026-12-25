// The model new sessions from this phone start with. Without one, pi takes the default of its own settings.

import type { ConnectionStoreInterface } from "../../connection/connection.svelte.ts";

export interface DefaultModel {
	provider: string;
	id: string;
	name: string;
}

/** What the phone stored, if it is a model. */
export function readDefault(stored: any): DefaultModel | null {
	const { provider, id, name } = stored ?? {};
	if (typeof provider !== "string" || typeof id !== "string" || !provider || !id) return null;
	return { provider, id, name: typeof name === "string" && name ? name : id };
}

export const sameModel = (a: { provider: string; id: string } | null | undefined, b: { provider: string; id: string } | null | undefined): boolean =>
	!!a && !!b && a.provider === b.provider && a.id === b.id;

/** Whether a computer starts sessions with the model the phone names (its hub knows `spawnModel`). */
export function takesModel(connection: ConnectionStoreInterface, machine: string | undefined): boolean {
	return !!machine && !!connection.features.get(machine)?.has("spawnModel");
}
