// The sheets about one of your messages (web/src/lib/transcript/actions/message.ts).

import assert from "node:assert/strict";
import { test } from "node:test";
import { aboutMessage, editOf, presence, Presence, type YourMessage } from "../web/src/lib/transcript/actions/message.ts";
import type { Page } from "../web/src/lib/transcript/items.svelte.ts";

const mine = (id: string, ts: number, more: Partial<YourMessage> = {}): YourMessage => ({ k: "user", id, ts, text: "Fix the totals", images: 0, ...more });
const page = (...items: YourMessage[]): Page => ({ entries: items.map((item) => ({ kind: "plain", item })) });
const view = { agent: "a", loading: false, start: 0, total: 2 };

test("a message is found by its id, or by its timestamp once it got its final id", () => {
	const pages = [page(mine("e1", 1)), page(mine("e2", 2))];
	assert.equal(presence(mine("e1", 0), "a", { view, pages }), Presence.Here);
	assert.equal(presence(mine("live-7", 2), "a", { view, pages }), Presence.Here);
	assert.equal(presence(mine("live-8", 3), "a", { view, pages }), Presence.Gone);
});

test("whether a message is gone is unknown while the phone can't tell", () => {
	const lost = mine("x", 9);
	assert.equal(presence(lost, "a", { view: { ...view, loading: true }, pages: [] }), Presence.Unknown);
	assert.equal(presence(lost, "a", { view: { ...view, start: 40 }, pages: [] }), Presence.Unknown, "older messages aren't loaded");
	assert.equal(presence(lost, "b", { view, pages: [] }), Presence.Unknown, "another session is on screen");
	assert.equal(presence(lost, "a", { view: null, pages: [] }), Presence.Unknown);
});

test("a message in one line: its start, else what it carries", () => {
	assert.equal(aboutMessage(mine("m", 1, { text: "\n Fix it\nplease" })), "Fix it");
	assert.equal(aboutMessage(mine("m", 1, { text: "x".repeat(81) })), `${"x".repeat(79)}…`);
	const without = (images: number, ...files: string[]) => aboutMessage(mine("m", 1, { text: "", images, files }));
	assert.deepEqual([without(0, "report.pdf"), without(1), without(3), without(1, "a"), without(2, "a", "b")], ["report.pdf", "An image", "3 images", "An image and a file", "2 images and 2 files"]);
});

test("an edit names what it keeps of the message's attachments, and carries the new ones", () => {
	const files = [{ name: "new.txt", mimeType: "text/plain", data: "eA==" }];
	const list = [
		{ kind: "file", orig: 1, name: "b.txt" },
		{ kind: "image", orig: 0, load: Promise.resolve("") },
		{ kind: "file", name: "new.txt", mimeType: "text/plain", data: "eA==", size: 1 },
	] as const;
	assert.deepEqual(editOf("words", { list, images: [], files }), { text: "words", keepImages: [0], keepFiles: [1], images: [], files });
});
