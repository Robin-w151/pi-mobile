// State files written before the native apps were removed still load (they may hold `apns` and `relay`).

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Hub } from "../src/hub.ts";
import { DeviceStore, loadConfig, PushStore } from "../src/store.ts";
import { generateVapid } from "../src/webpush.ts";
import { freePort, Phone } from "./phone.ts";

const dirs: string[] = [];
after(() => {
	for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
function tmp(): string {
	const d = mkdtempSync(join(tmpdir(), "remote-store-"));
	dirs.push(d);
	return d;
}
const sub = (name: string) => ({ endpoint: `https://push.example/${name}`, keys: { p256dh: "x", auth: "y" } });

test("an old push.json with apns and relay keeps its key and subscriptions; the old fields go at the next save", () => {
	const dir = tmp();
	const path = join(dir, "push.json");
	const vapid = generateVapid();
	const old = { vapid, subs: { a: sub("a"), b: sub("b") }, apns: { c: { token: "ab".repeat(32), sandbox: true } }, relay: { d: { url: "https://relay.example", cap: "cap" } } };
	writeFileSync(path, JSON.stringify(old));

	const push = new PushStore(dir);
	assert.deepEqual(push.vapid, vapid);
	assert.deepEqual(push.entries(), [["a", sub("a")], ["b", sub("b")]]);
	assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), old, "loading alone doesn't rewrite the file");

	push.set("b", undefined);
	assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), { vapid, subs: { a: sub("a") } });
	assert.deepEqual(new PushStore(dir).vapid, vapid);
});

test("a hub starts and answers a phone with an old config.json that has apns", async () => {
	const dir = tmp();
	const port = await freePort();
	writeFileSync(join(dir, "config.json"), JSON.stringify({ port, enabled: true, apns: { keyFile: "/gone/AuthKey_ABCDEFGHIJ.p8", keyId: "ABCDEFGHIJ", teamId: "TEAM", topic: "dev.example", sandbox: false } }));
	const config = loadConfig(dir);
	assert.equal(config.port, port);
	assert.equal(config.enabled, true);
	const hub = new Hub({ config, secret: "s".repeat(43), devices: new DeviceStore(dir), push: new PushStore(dir) });
	await hub.listen();
	try {
		const phone = new Phone();
		await phone.pair(hub.createPairing().links[0].url, "phone");
		const reply = await phone.rpc("hub");
		assert.equal(reply.pushOn, false);
		for (const k of ["apns", "apnsOn", "relay", "relayOn"]) assert.ok(!(k in reply), `${k} is gone from the hub reply`);
	} finally {
		hub.close();
	}
});
