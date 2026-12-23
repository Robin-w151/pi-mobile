// The phone's half of the sealed envelope (web/src/lib/connection/crypto.ts) against the hub's (src/crypto.ts) and the
// committed vectors.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as hub from "../src/crypto.ts";
import * as phone from "../web/src/lib/connection/crypto.ts";
import { VECTORS_PATH, type vectors } from "./vectors.ts";

const v: ReturnType<typeof vectors> = JSON.parse(readFileSync(VECTORS_PATH, "utf8"));

test("the phone opens the committed vectors, and throws on a wrong key, a changed or a short message", () => {
	const key = phone.unb64u(v.key);
	assert.ok(v.valid.length && v.invalid.length);
	for (const c of v.valid) assert.deepEqual(phone.open(key, c.sealed), c.value, c.name);
	for (const c of v.invalid) assert.throws(() => phone.open(phone.unb64u(c.key), c.sealed), /could not decrypt/, c.name);
});

test("what one side seals, the other opens", () => {
	const key = hub.randomKey();
	for (const { name, value } of v.valid) {
		assert.deepEqual(phone.open(key, hub.seal(key, value)), value, `hub to phone: ${name}`);
		assert.deepEqual(hub.open(key, phone.seal(key, value))?.value, value, `phone to hub: ${name}`);
	}
	assert.notEqual(phone.seal(key, 1), phone.seal(key, 1), "a fresh nonce each time");
});

test("base64url is the hub's, for every length and across the 32 KB pieces", () => {
	for (const n of [0, 1, 2, 3, 4, 31, 32, 0x8000 - 1, 0x8000, 0x8000 + 1, 100_000]) {
		const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 7 + n) & 0xff);
		const text = phone.b64u(bytes);
		assert.equal(text, hub.b64u(bytes), `${n} bytes`);
		assert.deepEqual(phone.unb64u(text), bytes, `${n} bytes`);
	}
});
