// Opens the sheets for this computer's devices once it has answered, unless you went on meanwhile.

import type { ConnectionStoreInterface } from "../../connection/connection.svelte.ts";
import type { SheetStoreInterface } from "../../shared/sheet/sheet.svelte.ts";
import { ToastLevel, type ToastsStoreInterface } from "../../shared/toasts/toasts.svelte.ts";
import Devices, { type PairedDevice } from "./Devices.svelte";
import PairDevice from "./PairDevice.svelte";

interface Stores {
	toasts: ToastsStoreInterface;
	sheets: SheetStoreInterface;
	connection: ConnectionStoreInterface;
}

/** A link that pairs another device. */
export async function openPairing({ toasts, sheets, connection }: Stores): Promise<void> {
	const from = sheets.current;
	try {
		const { links }: { links: { url: string }[] } = await connection.rpc("pair");
		if (sheets.current !== from) return;
		// Only a secure link: the page's own origin first, else any https one, never a plain-http loopback fallback.
		const secure = links.map((l) => l.url).filter((url) => url.startsWith("https://"));
		const url = secure.find((u) => u.startsWith(`${location.origin}/`)) ?? secure[0];
		if (!url) return toasts.show("This computer has no secure address yet. Run /remote on it to set one up.", ToastLevel.Error);
		sheets.open(PairDevice, { url }, { title: "Pair another device" });
	} catch (e: any) {
		toasts.show(e.message, ToastLevel.Error);
	}
}

/** The devices paired with the computer that serves this app. */
export async function openDevices({ toasts, sheets, connection }: Stores): Promise<void> {
	const from = sheets.current;
	try {
		const devices: PairedDevice[] = await connection.rpc("devices");
		if (sheets.current !== from) return;
		sheets.open(Devices, { devices }, { title: "Devices", subtitle: () => `Paired with ${connection.device?.host || "your computer"}` });
	} catch (e: any) {
		toasts.show(e.message, ToastLevel.Error);
	}
}
