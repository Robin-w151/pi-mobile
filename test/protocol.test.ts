import assert from "node:assert/strict";
import { test } from "node:test";
import {
	branchToItems,
	clip,
	findImage,
	findToolOutput,
	findUserMessage,
	messageToItem,
	redoContent,
	splitAttachedFiles,
	toolTitle,
	withAttachedFiles,
} from "../src/protocol.ts";

test("assistant messages become text, thinking and tool blocks", () => {
	const item = messageToItem(
		{
			role: "assistant",
			model: "m",
			stopReason: "toolUse",
			timestamp: 5,
			content: [
				{ type: "thinking", thinking: "hmm" },
				{ type: "text", text: "Running it" },
				{ type: "toolCall", id: "t1", name: "bash", arguments: { command: "ls -la\necho" } },
			],
		},
		"x",
	);
	assert.deepEqual(item, {
		k: "assistant",
		id: "x",
		model: "m",
		stop: "toolUse",
		error: undefined,
		ts: 5,
		blocks: [
			{ t: "thinking", text: "hmm" },
			{ t: "text", text: "Running it" },
			{ t: "tool", id: "t1", name: "bash", title: "ls -la", args: '{\n "command": "ls -la\\necho"\n}' },
		],
	});
});

test("aborted and errored assistant messages carry the reason", () => {
	const item = messageToItem({ role: "assistant", stopReason: "error", errorMessage: "rate limited", content: [] }, "a");
	assert.equal(item?.k === "assistant" && item.error, "rate limited");
});

test("tool results keep the tail of long output and the edit diff", () => {
	const long = `${"x".repeat(10_000)}END`;
	const item = messageToItem(
		{ role: "toolResult", toolCallId: "t1", toolName: "edit", isError: false, content: [{ type: "text", text: long }], details: { diff: "+a\n-b" } },
		"ignored",
	);
	assert.ok(item?.k === "tool");
	if (item?.k !== "tool") return;
	assert.equal(item.id, "t1");
	assert.equal(item.truncated, true);
	assert.ok(item.output.endsWith("END"));
	assert.equal(item.diff, "+a\n-b");
});

test("user images are counted, hidden custom messages dropped, summaries kept", () => {
	const u = messageToItem({ role: "user", content: [{ type: "text", text: "look" }, { type: "image", data: "", mimeType: "image/png" }] }, "u");
	assert.equal(u?.k === "user" && u.images, 1);
	assert.equal(messageToItem({ role: "custom", display: false, content: "x" }, "c"), undefined);
	assert.equal(messageToItem({ role: "system", content: "x" }, "s"), undefined);
	const items = branchToItems([
		{ type: "message", id: "1", timestamp: "2026-01-01T00:00:00Z", message: { role: "user", content: "hi" } },
		{ type: "model_change", id: "2", timestamp: "2026-01-01T00:00:00Z" },
		{ type: "compaction", id: "3", timestamp: "2026-01-01T00:00:00Z", summary: "sum" },
		{ type: "custom_message", id: "4", timestamp: "2026-01-01T00:00:00Z", display: true, customType: "goal", content: "status" },
		{ type: "custom_message", id: "5", timestamp: "2026-01-01T00:00:00Z", display: false, customType: "h", content: "x" },
	]);
	assert.deepEqual(
		items.map((i) => [i.k, i.id]),
		[
			["user", "1"],
			["summary", "3"],
			["custom", "4"],
		],
	);
});

test("a compaction's summary marks the context line at its first kept message", () => {
	const at = "2026-01-01T00:00:00Z";
	const msg = (id: string, role: string, text: string) => ({
		type: "message",
		id,
		timestamp: at,
		message: role === "user" ? { role, content: text } : { role, content: [{ type: "text", text }] },
	});
	const items = branchToItems([
		msg("1", "user", "old ask"),
		msg("2", "assistant", "old answer"),
		msg("3", "user", "kept ask"),
		msg("4", "assistant", "kept answer"),
		{ type: "compaction", id: "c1", timestamp: at, summary: "first", firstKeptEntryId: "3", tokensBefore: 180000 },
		msg("5", "user", "next ask"),
		msg("6", "assistant", "next answer"),
		{ type: "compaction", id: "c2", timestamp: at, summary: "second", firstKeptEntryId: "6", tokensBefore: 90000 },
		msg("7", "user", "latest"),
	]);
	assert.deepEqual(
		items.map((i) => [i.id, !!i.old]),
		[
			["1", true],
			["2", true],
			["c1", true],
			["3", true],
			["4", true],
			["5", true],
			["c2", false],
			["6", false],
			["7", false],
		],
	);
	const c1 = items.find((i) => i.id === "c1");
	assert.equal(c1?.k === "summary" && c1.tokens, 180000);
	// A kept start pi no longer has: the summary stays where it was written.
	const lone = branchToItems([msg("1", "user", "a"), { type: "compaction", id: "c", timestamp: at, summary: "s", firstKeptEntryId: "gone" }]);
	assert.deepEqual(
		lone.map((i) => [i.id, !!i.old]),
		[
			["1", true],
			["c", false],
		],
	);
});

test("findImage finds user images by entry id or timestamp and tool images by call id", () => {
	const png = { type: "image", data: "UE5H", mimeType: "image/png" };
	const entries = [
		{ type: "message", id: "e1", message: { role: "user", timestamp: 42, content: [{ type: "text", text: "look" }, png, { ...png, data: "Mg==" }] } },
		{ type: "message", id: "e2", message: { role: "toolResult", toolCallId: "t1", content: [{ type: "text", text: "Read image" }, png] } },
	];
	assert.deepEqual(findImage(entries, "e1", 1), { data: "Mg==", mimeType: "image/png" });
	assert.deepEqual(findImage(entries, "m-live", 0, 42), { data: "UE5H", mimeType: "image/png" });
	assert.deepEqual(findImage(entries, "t1", 0), { data: "UE5H", mimeType: "image/png" });
	assert.equal(findImage(entries, "e1", 2), undefined);
	assert.equal(findImage(entries, "m-live", 0, 7), undefined);
	const tool = messageToItem({ role: "toolResult", toolCallId: "t1", toolName: "read", content: entries[1].message.content }, "x");
	assert.equal(tool?.k === "tool" && tool.images, 1);
});

test("findToolOutput returns the latest result for a call id", () => {
	const entries = [{ type: "message", message: { role: "toolResult", toolCallId: "a", content: [{ type: "text", text: "full output" }] } }];
	assert.equal(findToolOutput(entries, "a"), "full output");
	assert.equal(findToolOutput(entries, "b"), undefined);
});

test("toolTitle and clip", () => {
	assert.equal(toolTitle("read", { path: "/a/b.ts" }), "/a/b.ts");
	assert.equal(toolTitle("custom", { x: 1 }), "");
	assert.equal(toolTitle("edit", { edits: [{ path: "a.ts" }, { path: "b.ts" }, { path: "a.ts" }] }), "a.ts, b.ts");
	assert.deepEqual(clip("abc", 5), { text: "abc", truncated: false });
	assert.deepEqual(clip("abcdef", 2), { text: "…\nef", truncated: true });
});

test("attached files: the bridge's lines round-trip and the transcript shows their names", () => {
	const inbox = "/h/.pi/agent/pi-mobile/inbox";
	const text = withAttachedFiles([`${inbox}/1700000000000-Ab_9-report.pdf`, `${inbox}/1700000000001-x-Yz-a.csv`], "/review these\n[attached file: /tmp/not-mine.txt]");
	assert.equal(text.split("\n")[0], "/review these", "the message comes first");
	assert.deepEqual(splitAttachedFiles(text), {
		files: ["report.pdf", "a.csv"],
		paths: [`${inbox}/1700000000000-Ab_9-report.pdf`, `${inbox}/1700000000001-x-Yz-a.csv`],
		text: "/review these\n[attached file: /tmp/not-mine.txt]",
	});
	assert.equal(withAttachedFiles([], "plain"), "plain");
	assert.deepEqual(splitAttachedFiles("plain"), { files: [], paths: [], text: "plain" });
	// A line that only looks like one (not in the inbox) stays text.
	assert.deepEqual(splitAttachedFiles("see\n[attached file: /etc/passwd]"), { files: [], paths: [], text: "see\n[attached file: /etc/passwd]" });
	const u = messageToItem({ role: "user", content: [{ type: "text", text: withAttachedFiles([`${inbox}/1-abcd-n.txt`], "") }] }, "u");
	assert.deepEqual(u, { k: "user", id: "u", text: "", images: 0, files: ["n.txt"], ts: (u as any).ts });
	const plain = messageToItem({ role: "user", content: "hi" }, "p");
	assert.equal("files" in plain!, false);
});

test("redo: the message as it was, or edited with its images and files kept", () => {
	const inbox = "/h/.pi/agent/pi-mobile/inbox";
	const img = { type: "image", data: "AAAA", mimeType: "image/png" };
	assert.equal(redoContent("fix the bug"), "fix the bug");
	assert.equal(redoContent("fix the bug", "fix the other bug"), "fix the other bug");
	const withFile = withAttachedFiles([`${inbox}/1-abcd-log.txt`], "why does this fail?");
	assert.equal(redoContent(withFile, "why does this crash?"), `why does this crash?\n\n[attached file: ${inbox}/1-abcd-log.txt]`);
	// Only the words are edited: a file alone still sends with the words emptied.
	assert.equal(redoContent(withFile, ""), `[attached file: ${inbox}/1-abcd-log.txt]`);
	const both = [{ type: "text", text: "what is this?" }, img];
	assert.deepEqual(redoContent(both), both);
	assert.deepEqual(redoContent(both, "and this?"), [{ type: "text", text: "and this?" }, img]);
	assert.throws(() => redoContent("fix it", "  "), /empty message/);

	// An edit's attachments: keep some of the message's own (by position), add new ones.
	const img2 = { type: "image", data: "BBBB", mimeType: "image/jpeg" };
	const new1 = { type: "image" as const, data: "CCCC", mimeType: "image/png" };
	const rich = [{ type: "text", text: withAttachedFiles([`${inbox}/1-abcd-a.txt`, `${inbox}/2-efgh-b.txt`], "look") }, img, img2];
	assert.deepEqual(redoContent(rich, "look again", { keepImages: [1], keepFiles: [0], images: [new1], paths: [`${inbox}/3-ijkl-c.txt`] }), [
		{ type: "text", text: `look again\n\n[attached file: ${inbox}/1-abcd-a.txt]\n[attached file: ${inbox}/3-ijkl-c.txt]` },
		img2,
		new1,
	]);
	assert.equal(redoContent(rich, "just words", { keepImages: [], keepFiles: [] }), "just words", "everything removed");
	assert.throws(() => redoContent(rich, "", { keepImages: [], keepFiles: [] }), /empty message/);
	// Only attachments, no words.
	assert.deepEqual(redoContent("fix it", "", { images: [new1] }), [{ type: "text", text: "" }, new1]);

	const branch = [
		{ type: "message", id: "u1", message: { role: "user", content: "one", timestamp: 10 } },
		{ type: "message", id: "a1", message: { role: "assistant", content: [], timestamp: 11 } },
		{ type: "message", id: "u2", message: { role: "user", content: "two", timestamp: 12 } },
	];
	assert.equal(findUserMessage(branch, "u1")?.id, "u1");
	assert.equal(findUserMessage(branch, "m-live", 12)?.id, "u2", "a live item by its timestamp");
	assert.equal(findUserMessage(branch, "a1"), undefined, "only your messages");
	assert.equal(findUserMessage(branch, "gone"), undefined);
});
