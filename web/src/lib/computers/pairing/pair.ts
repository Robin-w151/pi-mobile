// Pairing with a computer by the code in its link (`https://host/#p=<id>.<key>`). The key in it seals the request and
// opens the answer, which holds this phone's id and key there. Nothing that is paired changes before that answer was
// opened. No runes, so tests can import it.

import type { ConnectionStoreInterface } from "../../connection/connection.svelte.ts";
import { open, seal, unb64u } from "../../connection/crypto.ts";
import { MachineState, pairingLink } from "../../connection/fleet.ts";

/** The part of the connection store that pairing needs. */
export type Pairings = Pick<ConnectionStoreInterface, "device" | "primary" | "state" | "add" | "remove">;

/** A pairing code, as `pairingLink` finds it in a link. */
export type Code = Pick<NonNullable<ReturnType<typeof pairingLink>>, "id" | "key">;

/** How the computer lists this phone. */
function deviceName(): string {
	const ua = navigator.userAgent;
	const kind = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Browser";
	const browser = /CriOS|Chrome/.test(ua) ? "Chrome" : /FxiOS|Firefox/.test(ua) ? "Firefox" : /Safari/.test(ua) ? "Safari" : "";
	return browser ? `${kind} · ${browser}` : kind;
}

const ask = (origin: string, { id, key }: Code): Promise<Response> =>
	fetch(`${origin}/api/pair`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ p: id, b: seal(unb64u(key), { t: Date.now(), name: deviceName() }) }),
	});

/** The pairing in the computer's answer; throws what it said when it refused, e.g. a used code. */
async function answer(res: Response, { key }: Code): Promise<{ d: string; k: string; host: string; machine?: { id: string } }> {
	const body = await res.json();
	if (!res.ok || !body.b) throw new Error(body.error || `HTTP ${res.status}`);
	return open(unb64u(key), body.b);
}

function isUrl(text: string): boolean {
	try {
		return !!new URL(text.trim());
	} catch {
		return false;
	}
}

/** Pairs with the computer that serves this app, by the code in the app's own address. Returns its name. */
export async function pairByAddress(code: Code, connection: Pairings, origin: string): Promise<string> {
	const out = await answer(await ask(origin, code), code);
	const old = connection.primary();
	if (old) connection.remove(old.id);
	connection.add({ d: out.d, k: out.k, machine: out.machine?.id, name: out.host, primary: true });
	return out.host;
}

/**
 * Pairs by a link that was pasted, scanned or in a picture: with the computer that serves this app while it isn't paired
 * or refuses this phone, with another one after that. Returns its name.
 */
export async function pairByLink(text: string, connection: Pairings, origin: string): Promise<string> {
	const link = pairingLink(text);
	if (!link && !isUrl(text)) throw new Error("That isn't a pairing link");
	if (!link) throw new Error("That link has no pairing code; run /remote pair on the computer");
	const { url } = link;
	// While unpaired, the link must come from the computer that serves this app: it becomes the primary.
	const primary = url.origin === origin;
	const old = primary ? connection.primary() : undefined;
	// One that refuses this phone may have removed it: a fresh code replaces that pairing.
	if (old && connection.state(old.id) !== MachineState.Refused) throw new Error("That's the computer this app runs on");
	if (!primary && !connection.device) throw new Error(`That link is for ${url.host}. Run /remote pair on the computer this app opens (${new URL(origin).host})`);
	if (!primary && url.protocol !== "https:") throw new Error("Only HTTPS addresses work here (for example its Tailscale address)");
	let res: Response;
	try {
		res = await ask(url.origin, link);
	} catch {
		throw new Error(`Couldn't reach ${url.host}. Is it on your tailnet, with pi running?`);
	}
	const out = await answer(res, link);
	if (old) connection.remove(old.id);
	const entry = { d: out.d, k: out.k, machine: out.machine?.id, name: out.host };
	connection.add(primary ? { ...entry, primary: true } : { ...entry, origin: url.origin });
	return out.host;
}
