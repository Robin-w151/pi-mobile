// Starts the app once its page is there: reads how it was opened, pairs if the address says so, and connects.

import { tick } from "svelte";
import { connect, unpaired } from "../computers/pairing/connect.ts";
import { type Code, pairByAddress } from "../computers/pairing/pair.ts";
import { pairingLink } from "../connection/fleet.ts";
import { ToastLevel } from "../shared/toasts/toasts.svelte.ts";
import type { Stores } from "./stores.ts";

const WATCH_MS = 5000;

// `npm run dev`: a second start would connect a second time, so when the layout or the page changes, load it all
// again. Other components update in place.
import.meta.hot?.on("vite:beforeUpdate", ({ updates }) => {
	if (updates.some((u) => /\/(routes|lib\/app)\//.test(u.path))) location.reload();
});

/** Call it once the page is mounted. Returns how to stop watching the connections. */
export function start(stores: Stores): () => void {
	const { connection, notifications } = stores;
	// First of all, so nothing else sees the pairing code.
	const code = readAddress(stores);

	// Refused.svelte says it the first time; after Try again it would only seem to flicker.
	connection.listen({ refused: (id, again) => again && stores.toasts.show(`${connection.get(id)?.name || "The computer"} still refuses this phone`, ToastLevel.Error) });
	notifications.start();
	// What was tapped on a notification while the app is open (sw.js).
	navigator.serviceWorker?.addEventListener("message", ({ data }) => {
		if (data?.type === "open") stores.transcript.openAgent(data.agent);
		else if (data?.type === "accept") stores.offers.accept(data.offer);
	});

	void open(stores, code);

	// Mobile browsers silently freeze sockets in the background; the hubs ping every 15 s.
	const watching = setInterval(() => connection.watch(), WATCH_MS);
	const shown = () => {
		if (document.visibilityState === "visible") connection.watch(true);
	};
	document.addEventListener("visibilitychange", shown);
	return () => {
		clearInterval(watching);
		document.removeEventListener("visibilitychange", shown);
	};
}

/** Takes what the app was opened with out of the address: the pairing code, which it returns, or a notification's tap. */
function readAddress({ sessions, offers }: Stores): Code | null {
	const code = pairingLink(location.href);
	const query = new URLSearchParams(location.search);
	const agent = query.get("agent");
	if (agent) sessions.remember(agent);
	// Add on an offer's notification: accepted as soon as the offer arrives.
	const accepted = query.get("accept");
	if (accepted) offers.accept(accepted);
	if (code || location.search) history.replaceState(null, "", location.pathname + (code ? "" : location.hash));
	return code;
}

async function open(stores: Stores, code: Code | null): Promise<void> {
	const { toasts, connection, transcript } = stores;
	if (code) transcript.setEmpty({ kind: "pairing" });
	// What follows draws at once (`flushSync`), which it can't while the page is being mounted.
	await tick();
	if (code) {
		try {
			toasts.show(`Paired with ${await pairByAddress(code, connection, location.origin)}`);
		} catch (e: any) {
			// A used or expired code (often one Safari already took): offer to pair here with a fresh one.
			if (!connection.device) return unpaired(stores, `Pairing failed: ${e.message}`);
			toasts.show(`Pairing failed: ${e.message}`, ToastLevel.Error);
		}
	}
	if (connection.device) connect(stores);
	else unpaired(stores);
}
