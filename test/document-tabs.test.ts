// The tabs of the documents beside the chat, and the place in each (web/src/lib/documents/tabs.ts and shared/place.ts).

import assert from "node:assert/strict";
import { test } from "node:test";
import { firstBelow, inkAt, lineAt, within } from "../web/src/lib/shared/place.ts";
import type { DocumentRef } from "../web/src/lib/documents/reading.ts";
import { findTab, keyOf, labels, moveTo, nextAfter, type Tab, twinOf } from "../web/src/lib/documents/tabs.ts";

/** Opened from a step, which knows only the file's name, and loaded or not. */
const tab = (id: string, name: string, folder?: string): Tab => ({ doc: { id, i: 0, name }, shown: folder === undefined ? null : { id: `${id}-latest`, i: 0, name, folder } });
const row = (id: string, name: string, folder: string): DocumentRef => ({ id, i: 0, name, folder, ts: 1 });

test("a document that is open is found by its call, or by its file once that is known", () => {
	const [plan, readme] = [tab("t1", "plan.md", "docs"), tab("t2", "README.md")];
	const tabs = [plan, readme];
	assert.equal(findTab(tabs, { id: "t1", i: 0, name: "plan.md" }), plan, "the same step");
	assert.equal(findTab(tabs, { id: "t1-latest", i: 0, name: "plan.md" }), plan, "the step that changed it last");
	assert.equal(findTab(tabs, row("t9", "plan.md", "docs")), plan, "the list");
	assert.equal(findTab(tabs, row("t9", "plan.md", "notes")), undefined, "another folder");
	assert.equal(findTab(tabs, { id: "t9", i: 0, name: "plan.md" }), undefined, "not known yet");
	assert.equal(findTab(tabs, { id: "t2", i: 1, name: "other.md" }), undefined, "another file of the same call");
	assert.equal(findTab(tabs, { id: "t9", i: 0, name: "README.md" }), undefined, "neither is known");
	assert.equal(keyOf({ id: "t1", i: 0, name: "plan.md" }), undefined);
	assert.equal(keyOf(row("t1", "plan.md", "")), "/plan.md", "the session's own folder");
});

test("a document that has loaded finds the other tab with its file", () => {
	const [a, b, other] = [tab("t1", "plan.md", "docs"), tab("t2", "plan.md", "docs"), tab("t3", "plan.md", "notes")];
	assert.equal(twinOf([a, other, b], b), a);
	assert.equal(twinOf([a, other, b], a), b);
	assert.equal(twinOf([a, other], a), undefined);
	assert.equal(twinOf([a, tab("t2", "plan.md")], a), undefined, "the other one hasn't loaded");
});

test("after closing comes the tab to the right, else the one to the left", () => {
	assert.equal(nextAfter(["a", "b", "c"], "b"), "c");
	assert.equal(nextAfter(["a", "b", "c"], "c"), "b");
	assert.equal(nextAfter(["a"], "a"), null);
});

test("only equal names show their folders", () => {
	const says = (...tabs: Tab[]) => labels(tabs).map(({ name, folder }) => (folder ? `${name} · ${folder}` : name));
	assert.deepEqual(says(tab("t1", "README.md", "docs/plans"), tab("t2", "a.md", "docs")), ["README.md", "a.md"]);
	assert.deepEqual(says(tab("t1", "README.md", "docs/plans"), tab("t2", "README.md", ""), tab("t3", "README.md")), ["README.md · docs/plans", "README.md", "README.md"]);
	assert.deepEqual(says(tab("t1", "README.md", "docs/plans"), tab("t2", "README.md")), ["README.md", "README.md"], "the second is loading, and may be the first");
});

test("the keys of the tabs", () => {
	assert.deepEqual(["ArrowRight", "ArrowLeft", "Home", "End", "a"].map((k) => moveTo(k, 1, 3)), [2, 0, 0, 2, undefined]);
	assert.deepEqual([moveTo("ArrowRight", 2, 3), moveTo("ArrowLeft", 0, 3), moveTo("ArrowRight", 0, 1)], [0, 2, 0]);
});

test("a place in a text", () => {
	assert.equal(inkAt("one  two", 3), 5, "spaces may have no box");
	assert.equal(inkAt("one\n", 3), 2, "nothing after it");
	assert.equal(inkAt(" \n", 0), -1);
	assert.equal(inkAt("", 0), -1);
	assert.deepEqual(within([3, 0, 4], 2), [0, 2]);
	assert.deepEqual(within([3, 0, 4], 3), [2, 0]);
	assert.deepEqual(within([3, 0, 4], 6), [2, 3]);
});

test("the first of many below the top of the view, asking only a few", () => {
	const bottoms = Array.from({ length: 10_000 }, (_, i) => i >> 2); // four on each line
	let asked = 0;
	const below = (y: number, from = 0, to = bottoms.length) => firstBelow(from, to, (_, last) => (asked++, bottoms[last] > y));
	assert.deepEqual([-1, 0, 1234, 2498].map((y) => below(y)), [0, 4, 4940, 9996]);
	assert.ok(asked <= 4 * 14, `${asked}`);
	assert.equal(below(2499), 10_000, "none");
	assert.equal(firstBelow(0, 0, () => true), 0, "nothing there");
	assert.equal(firstBelow(0, 9, (from, last) => (assert.ok(from <= last), last >= 5)), 5);
});

test("the line at a part of a text whose lines are equally high", () => {
	const at = (text: string, ...parts: number[]) => parts.map((part) => lineAt(text, part));
	assert.deepEqual(at("a\nbc\n\nd", 0, 0.24, 0.25, 0.5, 0.99, 1, 2), [0, 0, 2, 5, 6, 6, 6]);
	assert.deepEqual(at("a\nbc\n", 0, 0.49, 0.5, 1), [0, 0, 2, 2], "nothing after the last line end");
	assert.deepEqual([...at("one", 0, 1), ...at("", 0, 1), ...at("a\nb", -0.1, Number.NaN)], [0, 0, 0, 0, 0, 0]);
});
