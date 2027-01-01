// The built service worker's list of files. What the worker does with them is checked in a browser: test/ui/sw.mjs.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const BUILD = new URL("../web/build/", import.meta.url);

/** Runs the built worker's install step and returns the cache it fills and the files it puts there. */
async function install(): Promise<{ cache: string; files: string[] }> {
	const listeners = new Map<string, (e: { waitUntil(p: Promise<unknown>): void }) => void>();
	let cache = "";
	let files: string[] = [];
	const self = { addEventListener: (type: string, f: any) => listeners.set(type, f), skipWaiting: async () => {} };
	const caches = {
		open: async (name: string) => {
			cache = name;
			return { addAll: async (urls: string[]) => void (files = [...urls]) };
		},
	};
	runInNewContext(readFileSync(new URL("sw.js", BUILD), "utf8"), { self, caches });
	let done: Promise<unknown> | undefined;
	listeners.get("install")!({ waitUntil: (p) => (done = p) });
	await done;
	return { cache, files };
}

test("the service worker lists what the app needs to start: files that exist, each once", async () => {
	const { cache, files } = await install();
	assert.match(cache, /^pi-shell-[0-9a-f]{8}$/);
	// One address twice makes the browser refuse the whole list.
	const paths = files.map((f) => new URL(f, "http://hub/").pathname);
	assert.equal(new Set(paths).size, paths.length);
	for (const p of paths) assert.ok(existsSync(new URL(p === "/" ? "index.html" : p.slice(1), BUILD)), `${p} exists`);
	const page = readFileSync(new URL("index.html", BUILD), "utf8");
	const named = [...page.matchAll(/"\.\/(_app\/[^"]+)"/g)].map((m) => `/${m[1]}`);
	assert.ok(named.length >= 2, "the page names its script and its stylesheet");
	for (const p of ["/", ...named, "/manifest.json", "/icon.svg", "/icon-192.png", "/icon-512.png", "/apple-touch-icon.png"]) assert.ok(paths.includes(p), `${p} is listed`);
	assert.ok(!paths.includes("/qr.js"), "most visits never scan");
	assert.deepEqual(paths.filter((p) => p.includes("/workers/")).map((p) => p.replace(/-.{8}\.js$/, "")), ["/_app/immutable/workers/worker"], "the highlighter, but not Mermaid, which is large");
	assert.ok(!paths.includes("/_app/version.json"));
});
