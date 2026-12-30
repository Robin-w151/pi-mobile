// Opens the sheets of this folder.

import type { Stores } from "../app/stores.ts";
import { awayLine } from "../connection/away.ts";
import { MachineState } from "../connection/fleet.ts";
import AddComputer from "./AddComputer.svelte";
import Computer from "./Computer.svelte";
import Scan from "./scan/Scan.svelte";

type OpenStores = Pick<Stores, "sheets" | "connection">;

/** One computer: where it is, its sessions, and removing it. */
export function openComputer({ sheets, connection }: OpenStores, id: string): void {
	const now = () => connection.machines.find((m) => m.id === id);
	let known = now();
	if (!known) return;
	/** Once it is removed, what was known last. */
	const machine = () => (known = now() ?? known!);
	sheets.open(Computer, { id, machine }, {
		title: () => machine().name || "Computer",
		subtitle: () => (now() ? (machine().state === MachineState.Online ? "Online" : awayLine(machine())) : undefined),
	});
}

export interface AddOptions {
	/** From a scan: filled in and used at once, as if pasted. */
	link?: string;
	/** Goes straight to the field, with the keyboard. Call it in the tap. */
	paste?: boolean;
}

/** Pairs this app with the computer that serves it (while unpaired), or adds another computer, by a pairing link. */
export function openAddComputer({ sheets, connection }: OpenStores, { link, paste }: AddOptions = {}): void {
	sheets.open(AddComputer, { link }, { title: () => (connection.device ? "Add a computer" : "Connect to pi"), focusSel: paste ? 'input[type="url"]' : undefined });
}

/** Reads a pairing link with the camera. Call it in the tap, which iOS needs to ask for the camera. */
export function openScan({ sheets }: Pick<OpenStores, "sheets">): void {
	sheets.open(Scan, {}, { title: "Scan the code" });
}
