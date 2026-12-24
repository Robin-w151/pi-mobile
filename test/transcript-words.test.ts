// Words and diffs in the transcript (web/src/lib/transcript/).

import assert from "node:assert/strict";
import { test } from "node:test";
import { isShort, preview, tokenCount } from "../web/src/lib/transcript/messages/words.ts";
import { diffParts } from "../web/src/lib/transcript/tools/diff/parts.ts";

test("an extension message's preview is its start as plain words", () => {
	assert.equal(preview("## Review\n\n- `calc.py` is **right**\n1. next\n```python\nx = 1\n```"), "Review calc.py is right next x = 1");
	assert.equal(preview("a".repeat(500)).length, 400);
	assert.equal(isShort("Saved the review."), true);
	assert.equal(isShort("Two\nlines"), false);
	assert.equal(isShort("a".repeat(121)), false);
});

test("token counts read at a glance", () => {
	assert.deepEqual([950, 182_000, 1_000_000, 1_240_000].map(tokenCount), ["950", "182k", "1M", "1.2M"]);
});

test("a diff keeps changed lines apart and the others together", () => {
	assert.deepEqual(diffParts("@@ -1,3 +1,3 @@\n a\n\n-b\n+c\n d"), [
		{ cls: "h", text: "@@ -1,3 +1,3 @@" },
		{ cls: "", text: " a\n\n" },
		{ cls: "d", text: "-b" },
		{ cls: "a", text: "+c" },
		{ cls: "", text: " d\n" },
	]);
});
