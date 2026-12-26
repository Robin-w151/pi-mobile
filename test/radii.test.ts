// The phone app has two corner radii (docs/ui.md §2.4): --r-s and --r-l. Everything else is derived from them, or round.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../web/src/app.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

test("app.css defines two corner radii", () => {
	assert.deepEqual([...css.matchAll(/(--r-[\w-]+):/g)].map((m) => m[1]), ["--r-s", "--r-l"]);
});

test("every corner uses a radius token, or is square or round", () => {
	const raw = [...css.matchAll(/border-(?:[a-z]+-)*radius:\s*([^;}]+)/g)]
		.map((m) => m[1].trim())
		.filter((value) => value.replace(/calc\(var\(--r-[sl]\) [-/] \d+(px)?\)|var\(--r-[sl]\)|\b(0|50%|999px)(?=\s|$)/g, "").trim() !== "");
	assert.deepEqual(raw, []);
});
