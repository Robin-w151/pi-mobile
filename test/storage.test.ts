// What the phone remembers (web/src/lib/shared/storage.ts), with storage that works, holds broken values, or throws.

import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { store } from "../web/src/lib/shared/storage.ts";

const mem = new Map<string, string>();
const working = {
	getItem: (k: string) => mem.get(k) ?? null,
	setItem: (k: string, v: string) => void mem.set(k, v),
	removeItem: (k: string) => void mem.delete(k),
};
const use = (get: () => unknown) => Object.defineProperty(globalThis, "localStorage", { configurable: true, get });
beforeEach(() => {
	mem.clear();
	use(() => working);
});

test("values come back as they were stored; null and undefined remove", () => {
	assert.equal(store.get("a"), null);
	for (const v of [{ d: "x", n: [1, 2] }, "steer", 0, false]) {
		store.set("a", v);
		assert.deepEqual(store.get("a"), v);
	}
	assert.equal(mem.get("a"), "false", "stored as JSON, as earlier versions of the app did");
	for (const none of [null, undefined]) {
		store.set("a", 1);
		store.set("a", none);
		assert.equal(mem.has("a"), false);
	}
});

test("broken JSON reads as nothing, and can be replaced", () => {
	for (const broken of ["{\"d\":", "undefined", "not json", ""]) {
		mem.set("a", broken);
		assert.equal(store.get("a"), null, broken);
	}
	store.set("a", { ok: true });
	assert.deepEqual(store.get("a"), { ok: true });
});

test("storage that throws: reading gives nothing, writing is skipped", () => {
	const fail = () => {
		throw new Error("QuotaExceededError");
	};
	use(() => ({ getItem: fail, setItem: fail, removeItem: fail }));
	assert.equal(store.get("a"), null);
	store.set("a", 1);
	store.set("a", null);
	// Blocked altogether: the browser throws on the name itself.
	use(fail);
	assert.equal(store.get("a"), null);
	store.set("a", 1);
	store.set("a", null);
});
