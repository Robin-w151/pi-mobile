// An open document on the phone (web/src/lib/documents/reading.ts).

import assert from "node:assert/strict";
import { test } from "node:test";
import type { DocumentText } from "../src/documents.ts";
import { about, canRetry, documentError, documentSub, isLost, NOT_SHARED, pathOf, read, type Reading } from "../web/src/lib/documents/reading.ts";

const doc = (text: string, version: string, more: Partial<DocumentText> = {}): DocumentText => ({ id: "t1", i: 0, name: "plan.md", folder: "docs", ts: 1000, text, version, ...more });
const none: Reading = { shown: null, next: null };
const first = read(none, doc("one", "v1"));

test("a change is offered, and the text on screen stays", () => {
	assert.deepEqual(first, { shown: doc("one", "v1"), next: null });
	assert.deepEqual(read(first, { same: true }), first);
	const changed = read(first, doc("two", "v2"));
	assert.equal(changed.shown, first.shown);
	assert.equal(changed.next?.text, "two");
	assert.equal(read(changed, doc("three", "v3")).next?.text, "three");
	assert.deepEqual(read(changed, doc("one", "v4")), { shown: doc("one", "v4"), next: null }, "changed back: nothing to offer");
	assert.deepEqual(read(first, doc("one", "v5")), { shown: doc("one", "v5"), next: null }, "saved again unchanged");
});

test("one deleted while you read keeps the newest text the phone has", () => {
	const gone = doc("as pi wrote it first", "gone:1", { gone: true, older: true });
	const kept = read(first, gone);
	assert.deepEqual([kept.shown?.text, kept.shown?.version, kept.next], ["one", "gone:1", null]);
	assert.match(about(kept.shown!), /stays here until you close it/);
	const offered = read(read(first, doc("two", "v2")), gone);
	assert.deepEqual([offered.shown?.text, offered.next?.text, offered.next?.version], ["one", "two", "gone:1"]);
	// Deleted before you opened it: what pi wrote.
	assert.equal(about(read(none, gone).shown!), "Deleted on the computer. This is how pi wrote it, without its later edits.");
});

test("what a document's sheet says", () => {
	const now = 1_000_000_000;
	assert.equal(documentSub({ gone: true, folder: "docs/plans", ts: now - 5 * 60_000 }, now), "Deleted · docs/plans · edited 5 min ago");
	assert.equal(documentSub({ name: "a.md" }, now), "");
	assert.deepEqual([{ folder: "docs/plans" }, { folder: "" }, {}].map((d) => pathOf({ name: "a.md", ...d })), ["docs/plans/a.md", "a.md", "a.md"]);
	assert.equal(about(doc("x", "v1")), "");
	assert.equal(about(doc("x", "v1", { truncated: true })), "Only the start: this file is too long to show here whole.");
});

test("errors: in words, whether to try again, and whether the document is gone", () => {
	assert.equal(documentError("can't read plan.md (EACCES)"), "Can't read plan.md (EACCES).");
	assert.equal(documentError(NOT_SHARED), NOT_SHARED);
	assert.equal(documentError("unknown request document"), "Update pi-mobile in that pi to read its files on the phone.");
	// A file's name stays as it is.
	assert.equal(documentError("data is not a text file"), "data is not a text file.");
	assert.equal(documentError("run.log was deleted, and pi only edited it, so there is no copy in the session"), "run.log was deleted, and pi only edited it, so there is no copy in the session.");
	// An older pi calls it a document.
	for (const what of ["file", "document"]) assert.equal(documentError(`that ${what} is no longer in this session`), "That file is no longer in this session.");
	assert.deepEqual([NOT_SHARED, "unknown request documents", "timed out"].map(canRetry), [false, false, true]);
	assert.deepEqual(["that file is no longer in this session", "that document is no longer in this session", "plan.md was deleted, and pi only edited it", "timed out"].map(isLost), [true, true, true, false]);
});
