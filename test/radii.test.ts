// The phone app has two corner radii (docs/ui.md §2.4): --r-s and --r-l. Everything else is derived from them, or round.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

/** What may be fully round without being a circle. A button with words may not. */
const ROUND = [".sheet-grip", ".switch", ".badge", ".grace-bar"];
/** Inside a padded control, and marks as small as text. */
const DERIVED = ["calc(var(--r-s) - 3px)", "calc(var(--r-s) - 4px)", "calc(var(--r-s) / 2)"];
const ALLOWED = ["var(--r-s)", "var(--r-l)", "0", "50%", ...DERIVED];

const css = readFileSync(new URL("../web/src/app.css", import.meta.url), "utf8");

/** The rules whose corners aren't allowed, as "selector: value". */
function wrongCorners(source: string): string[] {
	const wrong: string[] = [];
	for (const [, selector, body] of source.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		const name = selector.trim();
		for (const [, value] of body.matchAll(/border-(?:[a-z]+-)*radius:\s*([^;]+)/g)) {
			// One to four corners: split at the spaces outside calc().
			const corners = value.trim().split(/\s+(?![^(]*\))/);
			if (!corners.every((corner) => ALLOWED.includes(corner) || (corner === "999px" && ROUND.includes(name)))) wrong.push(`${name}: ${value.trim()}`);
		}
	}
	return wrong;
}

test("app.css defines two corner radii", () => {
	assert.deepEqual([...css.matchAll(/(--r-[\w-]+):/g)].map((m) => m[1]), ["--r-s", "--r-l"]);
});

test("every corner uses a radius token, or is square or round", () => {
	assert.deepEqual(wrongCorners(css), []);
});

test("a raw radius, a third one in disguise and a pill are found", () => {
	for (const value of ["12px", "var(--r-m)", "calc(var(--r-l) - 8px)", "999px", "var(--r-l) var(--r-l) 6px var(--r-l)"])
		assert.deepEqual(wrongCorners(`.pill { height: 36px; border-radius: ${value}; }`), [`.pill: ${value}`]);
	assert.deepEqual(wrongCorners(".badge { border-radius: 999px; } .x { border-radius: calc(var(--r-s) - 3px) 0 }"), []);
});
