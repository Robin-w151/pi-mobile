// Pairing (web/src/lib/computers/pairing/pair.ts) against real hubs: by the app's address and by link, what is said when
// it fails, and that a failure never touches what is paired.

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, test } from "node:test";
import { Hub } from "../src/hub.ts";
import { DeviceStore, OfferStore, PushStore } from "../src/store.ts";
import { type Pairings, pairByAddress, pairByLink } from "../web/src/lib/computers/pairing/pair.ts";
import { open, seal, unb64u } from "../web/src/lib/connection/crypto.ts";
import { createFleet, pairingLink } from "../web/src/lib/connection/fleet.ts";
import { freePort } from "./phone.ts";

const BOX = "https://box.example.ts.net";
const cleanup: (() => void)[] = [];
after(() => {
	for (const f of cleanup) f();
});
const realFetch = globalThis.fetch;
afterEach(() => void (globalThis.fetch = realFetch));

async function computer(id: string, name: string) {
	const dir = mkdtempSync(join(tmpdir(), "remote-pairing-"));
	const port = await freePort();
	const devices = new DeviceStore(dir);
	const hub = new Hub({ config: { port, enabled: true }, secret: "s".repeat(43), devices, push: new PushStore(dir), offers: new OfferStore(dir), machine: { id, name } });
	await hub.listen();
	cleanup.push(() => (hub.close(), rmSync(dir, { recursive: true, force: true })));
	const url = `http://127.0.0.1:${port}`;
	/** A fresh link, as if this computer had the address `origin`. */
	const link = (origin = url) => `${origin}/${new URL(hub.createPairing().links[0].url).hash}`;
	return { url, link, devices };
}

/** A phone whose app is served from `origin`, and what it has stored. */
function phone(origin: string) {
	const mem = new Map<string, string>();
	const storage = { get: (k: string) => JSON.parse(mem.get(k) ?? "null"), set: (k: string, v: unknown) => void (v == null ? mem.delete(k) : mem.set(k, JSON.stringify(v))) };
	const fleet = createFleet({ seal, open, unb64u, fetch, storage, origin });
	const connection: Pairings = {
		get device() {
			const m = fleet.primary() ?? fleet.machines[0];
			return m ? { d: m.d, k: m.k, role: "control" as const, host: m.name, id: m.id } : null;
		},
		primary: fleet.primary,
		state: fleet.state,
		add: fleet.add,
		remove: fleet.remove,
	};
	return {
		fleet,
		stored: () => JSON.stringify([...mem]),
		byLink: (text: string) => pairByLink(text, connection, origin),
		byAddress: (link: string) => pairByAddress(pairingLink(link)!, connection, origin),
	};
}
/** The box is on the tailnet: its https address leads to its hub. */
const reachBox = (url: string) => {
	globalThis.fetch = ((input: string, init: RequestInit) => realFetch(input.replace(BOX, url), init)) as typeof fetch;
};

test("the address pairs with the computer that serves the app, and a new code replaces only that pairing", async () => {
	const mac = await computer("mac", "Mac");
	const box = await computer("box", "Box");
	const { fleet, byAddress, byLink } = phone(mac.url);
	assert.equal(await byAddress(mac.link()), "Mac");
	reachBox(box.url);
	await byLink(box.link(BOX));
	const first = fleet.primary()!.d;
	assert.equal(await byAddress(mac.link()), "Mac");
	assert.deepEqual(fleet.machines.map((m) => [m.machine, m.name, !!m.primary, m.origin]).sort(), [["box", "Box", false, BOX], ["mac", "Mac", true, ""]]);
	assert.notEqual(fleet.primary()!.d, first);
	assert.equal(await fleet.rpc(fleet.primary()!.id, "hub").then((h) => h.host), "Mac", "the new key works");
});

test("a link pairs with the serving computer first, then adds others", async () => {
	const mac = await computer("mac", "Mac");
	const box = await computer("box", "Box");
	const { fleet, byLink } = phone(mac.url);
	reachBox(box.url);
	await assert.rejects(byLink(box.link(BOX)), { message: `That link is for box.example.ts.net. Run /remote pair on the computer this app opens (${new URL(mac.url).host})` });
	assert.equal(fleet.machines.length, 0);
	assert.equal(await byLink(`  ${mac.link()}\n`), "Mac");
	assert.equal(await byLink(box.link(BOX)), "Box");
	assert.deepEqual(fleet.machines.map((m) => [m.name, !!m.primary, m.origin]), [["Mac", true, ""], ["Box", false, BOX]]);
	assert.equal(mac.devices.list().length, 1);
	assert.equal(box.devices.list()[0].id, fleet.machines[1].d);
});

test("once only the serving computer is unpaired, its link pairs with it again as the one that serves the app", async () => {
	const mac = await computer("mac", "Mac");
	const box = await computer("box", "Box");
	const { fleet, byLink } = phone(mac.url);
	reachBox(box.url);
	await byLink(mac.link());
	await byLink(box.link(BOX));
	fleet.remove(fleet.primary()!.id);
	assert.equal(await byLink(mac.link()), "Mac");
	assert.deepEqual(fleet.machines.map((m) => [m.name, !!m.primary, m.origin]), [["Box", false, BOX], ["Mac", true, ""]]);
});

test("a fresh code replaces the pairing with the serving computer once that refuses the phone", async () => {
	const mac = await computer("mac", "Mac");
	const { fleet, byLink } = phone(mac.url);
	await byLink(mac.link());
	const old = fleet.primary()!;
	mac.devices.remove([old.d]);
	await assert.rejects(fleet.rpc(old.id, "hub"), fleet.Unauthorized);
	assert.equal(fleet.state(old.id), "refused");
	await assert.rejects(byLink(mac.link().replace("#p=", "#p=x")), /expired or already used/);
	assert.equal(fleet.primary()!.d, old.d, "a code that fails changes nothing");
	assert.equal(await byLink(mac.link()), "Mac");
	assert.deepEqual(fleet.machines.map((m) => [m.name, !!m.primary]), [["Mac", true]]);
	assert.notEqual(fleet.primary()!.d, old.d);
	assert.equal(await fleet.rpc(fleet.primary()!.id, "hub").then((h) => h.host), "Mac");
});

test("a pairing that fails says why and leaves everything that is paired as it was", async () => {
	const mac = await computer("mac", "Mac");
	const box = await computer("box", "Box");
	const { stored, byAddress, byLink } = phone(mac.url);
	const used = mac.link();
	await byAddress(used);
	reachBox(box.url);
	const usedBox = box.link(BOX);
	await byLink(usedBox);
	const before = stored();
	assert.match(before, /^\[\["pilark-machines",/);

	const cases: [() => Promise<string>, RegExp][] = [
		[() => byAddress(used), /expired or already used/],
		[() => byLink(usedBox), /expired or already used/],
		[() => byLink("not a pairing link"), /^That isn't a pairing link$/],
		[() => byLink(""), /^That isn't a pairing link$/],
		[() => byLink(`${BOX}/`), /^That link has no pairing code; run \/remote pair on the computer$/],
		[() => byLink(mac.link()), /^That's the computer this app runs on$/],
		[() => byLink("http://box.lan:7979/#p=abc.def"), /^Only HTTPS addresses work here/],
		// The right code with another key: someone else's answer, or a damaged link.
		[() => byLink(`${box.link(BOX).split(".").slice(0, -1).join(".")}.${"A".repeat(43)}`), /./],
	];
	for (const [attempt, message] of cases) await assert.rejects(attempt, { message });
	assert.equal(stored(), before);

	globalThis.fetch = (() => Promise.reject(new TypeError("Load failed"))) as typeof fetch;
	await assert.rejects(byLink(box.link(BOX)), { message: "Couldn't reach box.example.ts.net. Is it on your tailnet, with pi running?" });
	await assert.rejects(byAddress(mac.link()), /Load failed/);
	// A proxy answers in the computer's place.
	globalThis.fetch = (async () => new Response("<h1>502</h1>", { status: 502 })) as typeof fetch;
	await assert.rejects(byAddress(mac.link()));
	// An answer sealed with another key.
	globalThis.fetch = (async () => Response.json({ b: seal(new Uint8Array(32), { d: "x", k: "y", host: "evil" }) })) as typeof fetch;
	await assert.rejects(byAddress(mac.link()), /could not decrypt/);
	assert.equal(stored(), before);
});
