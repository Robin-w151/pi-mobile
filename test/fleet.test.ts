// The phone's machine list (web/src/lib/connection/fleet.ts) against real hubs: one list from two machines, routing by
// machine, a machine going away without touching the other, and coming back.

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { open, seal, unb64u } from "../src/crypto.ts";
import { Hub } from "../src/hub.ts";
import { HubLink } from "../src/link.ts";
import type { AgentInfo } from "../src/protocol.ts";
import { DeviceStore, machineIdentity, OfferStore, PushStore } from "../src/store.ts";
import { createFleet, mayHaveArrived, Unauthorized } from "../web/src/lib/connection/fleet.ts";
import { store } from "../web/src/lib/shared/storage.ts";
import { freePort, Phone, until } from "./phone.ts";

const dirs: string[] = [];
const cleanup: (() => void)[] = [];
after(() => {
	for (const f of cleanup.reverse()) f();
	for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
function tmp(): string {
	const d = mkdtempSync(join(tmpdir(), "remote-fleet-"));
	dirs.push(d);
	return d;
}
const info = (agent: string, name: string): AgentInfo => ({ agent, pid: 1, sessionId: "s", name, cwd: "/tmp", status: "idle" });

/** One machine: a hub with its own state, one pi session linked to it. */
async function machine(name: string, agent: string, port?: number, dir = tmp()) {
	writeFileSync(join(dir, "machine.json"), JSON.stringify({ id: `${name}-id`, name }));
	port ??= await freePort();
	const secret = `${name}`.padEnd(43, "x");
	const hub = new Hub({
		config: { port, enabled: true },
		secret,
		devices: new DeviceStore(dir),
		push: new PushStore(dir),
		offers: new OfferStore(dir),
		machine: machineIdentity(dir),
	});
	await hub.listen();
	const calls: string[] = [];
	const keys: (string | undefined)[] = [];
	const link = new HubLink({
		config: () => ({ port: port!, enabled: true }),
		secret,
		info: () => info(agent, `${name} session`),
		onRequest: (m, p) => {
			calls.push(m);
			keys.push(p?._k);
			return { from: name, m };
		},
	});
	link.start();
	await until(() => link.linked);
	const stop = () => {
		link.stop();
		hub.close();
	};
	cleanup.push(stop);
	return { hub, link, calls, keys, port, dir, url: `http://127.0.0.1:${port}`, stop };
}

function phoneFleet(origin: string, seed: Record<string, unknown> = {}, fetchImpl: typeof fetch = fetch) {
	const mem = new Map<string, unknown>(Object.entries(seed));
	const events: { id: string; ev: any }[] = [];
	const states: string[] = [];
	const refused: [string, boolean][] = [];
	const fleet = createFleet({
		seal,
		open: (k: Uint8Array, s: string) => {
			const o = open<any>(k, s);
			if (!o) throw new Error("could not decrypt");
			return o.value;
		},
		unb64u,
		fetch: fetchImpl,
		origin,
		storage: { get: (k: string) => mem.get(k) ?? null, set: (k: string, v: unknown) => (v == null ? mem.delete(k) : mem.set(k, v)) },
		onHello: async (id: string) => {
			const hub = await fleet.rpc(id, "hub");
			fleet.identify(id, hub.machine);
			fleet.adopt(id, hub.agents.map((a: AgentInfo) => a.agent));
		},
		onEvent: (id: string, ev: any) => events.push({ id, ev }),
		onState: (id: string) => states.push(`${id}:${fleet.state(id)}`),
		onRefused: (id: string, again: boolean) => refused.push([id, again]),
		onChange: () => (told = seen()),
	});
	// What the connection store shows: it reads the fleet again only when onChange says so.
	const seen = () => JSON.stringify([fleet.machines, fleet.machines.map((m) => fleet.agentsOf(m.id))]);
	let told = "";
	const upToDate = () => assert.equal(told, seen(), "onChange came after the last change");
	cleanup.push(() => fleet.stop());
	return { fleet, mem, events, states, refused, upToDate };
}

/** Pairs a test phone with a hub and returns the device (as the app stores it). */
async function pairWith(hub: Hub) {
	const p = new Phone();
	await p.pair(hub.createPairing().links[0].url, "iPhone");
	return { d: p.d, k: Buffer.from(p.key).toString("base64url") };
}

test("a pairing without the computer's id learns who it is", async () => {
	const laptop = await machine("laptop", "A");
	const dev = await pairWith(laptop.hub);
	const { fleet, mem } = phoneFleet(laptop.url);
	fleet.add({ ...dev, name: "laptop", primary: true });
	assert.equal(fleet.machines.length, 1);
	assert.equal(fleet.primary()!.d, dev.d);
	fleet.start();
	await until(() => fleet.machines[0].machine === "laptop-id");
	assert.equal(fleet.machineOf("A"), fleet.primary()!.id);
	assert.deepEqual(await fleet.call("A", "snapshot", {}), { from: "laptop", m: "snapshot" });
	assert.deepEqual((mem.get("pilark-machines") as any[]).map((m) => [m.machine, m.d]), [["laptop-id", dev.d]]);
});

test("two machines in one list: calls route by session, and one going away leaves the other alone", async () => {
	const laptop = await machine("laptop", "A");
	const box = await machine("box", "B");
	const { fleet, events, upToDate } = phoneFleet(laptop.url);
	fleet.add({ ...(await pairWith(laptop.hub)), primary: true });
	const boxEntry = fleet.add({ ...(await pairWith(box.hub)), machine: "box-id", name: "box", origin: box.url });
	upToDate();
	fleet.start();
	await until(() => !!(fleet.machineOf("A") && fleet.machineOf("B")));
	upToDate();
	assert.deepEqual(await fleet.call("B", "status", {}), { from: "box", m: "status" });
	assert.deepEqual(await fleet.call("A", "status", {}), { from: "laptop", m: "status" });
	assert.deepEqual(box.calls, ["status"]);
	assert.deepEqual(laptop.calls, ["status"]);

	// Detailed events only from the machine of the session on screen.
	await fleet.focus("B");
	box.link.send({ t: "ev", ev: { type: "stream_start", messageId: "m1" } });
	laptop.link.send({ t: "ev", ev: { type: "stream_start", messageId: "m2" } });
	await until(() => events.some((e) => e.ev.type === "stream_start"));
	await new Promise((r) => setTimeout(r, 150));
	assert.deepEqual(
		events.filter((e) => e.ev.type === "stream_start").map((e) => e.ev.agent),
		["B"],
	);

	// The box goes away: only its machine goes offline; the laptop still answers.
	box.stop();
	await until(() => fleet.state(boxEntry.id) === "offline");
	upToDate();
	assert.equal(fleet.state(fleet.primary()!.id), "online");
	assert.deepEqual(await fleet.call("A", "status", {}), { from: "laptop", m: "status" });
	await assert.rejects(fleet.call("B", "status", {}), (e: Error) => /box is offline/.test(e.message) && !mayHaveArrived(e));

	// It comes back on the same address with the same state: the phone reconnects within seconds.
	const again = await machine("box", "B", box.port, box.dir);
	await until(() => fleet.state(boxEntry.id) === "online", 10_000);
	await until(() => !!fleet.machineOf("B"));
	assert.deepEqual(await fleet.call("B", "status", {}), { from: "box", m: "status" });
	assert.deepEqual(again.calls, ["status"]);
	upToDate();
});

test("actions carry an idempotency key: reused when retrying after a lost reply, new after an edit or a known outcome", async () => {
	const laptop = await machine("laptop", "A");
	let dropReply = false;
	// Mobile networks lose replies: the request reaches the computer, the answer never arrives.
	const flaky = (async (url: string, init: RequestInit) => {
		const res = await fetch(url, init);
		if (dropReply && String(url).endsWith("/api/rpc")) {
			dropReply = false;
			throw new TypeError("Load failed");
		}
		return res;
	}) as typeof fetch;
	const { fleet } = phoneFleet(laptop.url, {}, flaky);
	fleet.add({ ...(await pairWith(laptop.hub)), primary: true });
	fleet.start();
	await until(() => !!fleet.machineOf("A"));

	dropReply = true;
	await assert.rejects(fleet.call("A", "send", { text: "run the tests" }), /Load failed/);
	await fleet.call("A", "send", { text: "run the tests" });
	const [first, retry] = laptop.keys;
	assert.match(first!, /^[0-9a-f]{24}$/);
	assert.equal(retry, first, "the retry is the same action");

	await fleet.call("A", "send", { text: "run the tests" });
	assert.notEqual(laptop.keys[2], first, "after a reply, sending the same text again is a new action");

	dropReply = true;
	await assert.rejects(fleet.call("A", "send", { text: "run the tests" }));
	await fleet.call("A", "send", { text: "run the tests, then lint" });
	assert.notEqual(laptop.keys[4], laptop.keys[3], "an edited composer is a new action");

	await fleet.call("A", "snapshot", {});
	assert.equal(laptop.keys[5], undefined, "reads carry no key");
	for (const m of ["answer", "abort", "setModel", "setThinking", "setWebSearch", "compact", "spawn", "rename", "close", "redo", "resume"]) await fleet.call("A", m, {});
	assert.ok(laptop.keys.slice(6).every((k) => typeof k === "string"));
});

test("a machine that refuses this phone stays until you try again or remove it; removing one forgets its sessions", async () => {
	const laptop = await machine("laptop", "A");
	const box = await machine("box", "B");
	const { fleet, mem, refused, upToDate } = phoneFleet(laptop.url);
	fleet.add({ ...(await pairWith(laptop.hub)), primary: true });
	const dev = await pairWith(box.hub);
	const entry = fleet.add({ ...dev, machine: "box-id", name: "box", origin: box.url });
	fleet.start();
	await until(() => !!fleet.machineOf("B"));

	await fleet.rpc(entry.id, "revoke", { ids: [dev.d] });
	await until(() => refused.length === 1);
	assert.deepEqual(refused, [[entry.id, false]]);
	assert.equal(fleet.state(entry.id), "refused");
	assert.equal((mem.get("pilark-machines") as any[]).length, 2, "still paired");
	await assert.rejects(fleet.call("B", "status", {}), fleet.Unauthorized);
	assert.equal(fleet.state(fleet.primary()!.id), "online");
	upToDate();

	fleet.retry(entry.id);
	await until(() => refused.length === 2);
	assert.deepEqual(refused[1], [entry.id, true]);
	assert.equal(fleet.state(entry.id), "refused");

	// It knows the phone again, e.g. a clock was put right: the same pairing works.
	new DeviceStore(box.dir).add({ id: dev.d, key: dev.k, name: "iPhone", role: "control", createdAt: Date.now() });
	fleet.retry(entry.id);
	await until(() => fleet.state(entry.id) === "online");
	await until(() => !!fleet.machineOf("B"));
	assert.deepEqual(await fleet.call("B", "status", {}), { from: "box", m: "status" });
	assert.equal(refused.length, 2);
	upToDate();

	assert.deepEqual(fleet.remove(entry.id), ["B"]);
	upToDate();
	assert.equal(fleet.machines.length, 1);
	assert.equal(fleet.machineOf("B"), undefined);
});

test("adding the same computer again replaces it instead of listing it twice", async () => {
	const laptop = await machine("laptop", "A");
	const box = await machine("box", "B");
	const { fleet } = phoneFleet(laptop.url);
	fleet.add({ ...(await pairWith(laptop.hub)), primary: true });
	fleet.add({ ...(await pairWith(box.hub)), machine: "box-id", name: "box", origin: box.url });
	fleet.add({ ...(await pairWith(box.hub)), machine: "box-id", name: "box", origin: `${box.url}/` });
	assert.deepEqual(
		fleet.machines.map((m: any) => [m.machine, m.origin]),
		[
			["", ""],
			["box-id", box.url],
		],
	);
});

// What the app stores in localStorage, written by its own code: at 1.0.0, the first version called Pilark, which reads
// nothing from before. The keys and ids are invented. Losing one of these costs the user a pairing: when the format
// changes, add what the new version writes, and never change what is here to get this green.
const stored: Record<string, Record<string, string>> = JSON.parse(readFileSync(new URL("./fixtures/stored-pairings.json", import.meta.url), "utf8"));
const MAC = "https://macbook.example.ts.net"; // serves the app
const BOX = "https://box.example.ts.net";

for (const [version, data] of Object.entries(stored))
	test(`pairings stored by ${version} still work, and stay in the same format`, async () => {
		const mem = new Map(Object.entries(data));
		Object.defineProperty(globalThis, "localStorage", {
			configurable: true,
			value: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) },
		});
		const before = JSON.parse(data["pilark-machines"]);
		const asked: [string, string | null, Uint8Array][] = [];
		const fleet = createFleet({
			seal: (key, value) => (asked.push(["", null, key]), seal(key, value)),
			open: (key, s) => open<any>(key, s)?.value,
			unb64u,
			fetch: (async (url: string) => {
				const at = new URL(url);
				Object.assign(asked.at(-1)!, [at.origin, at.searchParams.get("d")]);
				return new Response(null, { status: 503 });
			}) as typeof fetch,
			origin: MAC,
			storage: store,
		});
		cleanup.push(() => fleet.stop());
		const key = (first: number) => Uint8Array.from({ length: 32 }, (_, i) => first + i);

		assert.equal(fleet.primary()?.d, "phoneOnMac");
		assert.deepEqual(fleet.machines.map((m) => m.name), ["MacBook Pro", "hetzner-box"]);
		assert.deepEqual(fleet.machines.map(({ state: _s, ...m }) => m), before);
		fleet.start();
		assert.deepEqual(asked, [[MAC, "phoneOnMac", key(1)], [BOX, "phoneOnBox", key(101)]], "each is asked at its address, as this phone, with its key");

		// A change writes them again, in the format every version reads.
		fleet.identify(fleet.primary()!.id, { id: "mac-1f0c", name: "Mac mini" });
		const [mac, box] = before;
		assert.deepEqual(JSON.parse(mem.get("pilark-machines")!), [{ ...mac, name: "Mac mini" }, box]);
		assert.deepEqual([...mem.keys()], ["pilark-machines"]);

		// And a new pairing has the same fields.
		const added = fleet.add({ d: "x", k: mac.k, machine: "third", name: "third", origin: "https://third.example.ts.net" });
		assert.deepEqual(Object.keys(added).sort(), Object.keys(mac).sort());
	});

test("a request that failed may have arrived only when its answer got lost", () => {
	assert.equal(mayHaveArrived(new TypeError("Failed to fetch")), true);
	assert.equal(mayHaveArrived(new Error("HTTP 502")), true);
	assert.equal(mayHaveArrived(Object.assign(new Error("no such folder"), { answered: true })), false);
	for (const lost of ["link closed", "resume timed out"]) assert.equal(mayHaveArrived(Object.assign(new Error(lost), { answered: true })), true, lost);
	assert.equal(mayHaveArrived(Object.assign(new Error("herdr agent.start timed out"), { answered: true })), false, "that one comes from pi");
	assert.equal(mayHaveArrived(new Unauthorized("box refused this phone")), false);
});
