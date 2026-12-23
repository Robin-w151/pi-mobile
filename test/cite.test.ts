// Quoting selected text into the message box (web/src/legacy/cite.js), loaded the way the browser loads it.

import assert from "node:assert/strict";
import { test } from "node:test";

// A browser script, not a module: importing runs it and it sets globalThis.PiCite.
const script = "../web/src/legacy/cite.js";
await import(script);
const C = (globalThis as any).PiCite;

test("a selection becomes a Markdown quote, one > per line", () => {
	assert.equal(C.quote("one line"), "> one line");
	assert.equal(C.quote("first\nsecond"), "> first\n> second");
	assert.equal(C.quote("para one\n\npara two"), "> para one\n>\n> para two");
});

test("stray whitespace from the page is tidied", () => {
	assert.equal(C.clean("\n\n  keep indent  \r\nnext\u00a0word\n\n\n\nlast\n\n"), "  keep indent\nnext word\n\nlast");
	assert.equal(C.quote("   \n\t\n"), "");
});

test("the quote goes after what is typed, with room for your words", () => {
	assert.equal(C.appendQuote("", "pi said this"), "> pi said this\n\n");
	assert.equal(C.appendQuote("Look at this:  \n", "pi said this"), "Look at this:\n\n> pi said this\n\n");
	// Citing twice builds up quotes, each in its own paragraph.
	assert.equal(C.appendQuote(C.appendQuote("", "a"), "b"), "> a\n\n> b\n\n");
	// Nothing to quote: the box is left as it is.
	assert.equal(C.appendQuote("typed ", "  \n "), "typed ");
});
