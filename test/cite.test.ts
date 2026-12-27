// Quoting selected text into the message box, and where the Cite pill goes (web/src/lib/shared/cite/).

import assert from "node:assert/strict";
import { test } from "node:test";
import * as C from "../web/src/lib/shared/cite/cite.ts";
import { type Around, citePosition, inView } from "../web/src/lib/shared/cite/position.ts";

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

test("a quote from a document names its file above it", () => {
	assert.equal(C.appendQuote("", "one\n\ntwo", "docs/plans/rounding.md"), "From docs/plans/rounding.md:\n\n> one\n>\n> two\n\n");
	assert.equal(C.appendQuote("Look:\n", "one", "README.md"), "Look:\n\nFrom README.md:\n\n> one\n\n");
	assert.equal(C.appendQuote("typed ", " \n", "README.md"), "typed ", "nothing to quote");
});

/** A phone, 390 px wide, with the transcript from 60 to 700. The selection is one line. */
const around = (top: number, right = 200, more: Partial<Around> = {}): Around => ({
	first: { left: 20, right: 20, top, bottom: top + 20 },
	last: { left: right, right, top, bottom: top + 20 },
	view: { left: 0, right: 390, top: 60, bottom: 700 },
	pill: { width: 90, height: 44 },
	gap: 28,
	beside: [],
	...more,
});
const down = { left: 330, right: 374, top: 640, bottom: 684 };

test("the pill goes below the selection's end, centred on it", () => {
	assert.deepEqual(citePosition(around(300)), { x: 155, y: 348 });
	assert.deepEqual(citePosition(around(300.4)), { x: 155, y: 348 }, "whole pixels");
});

test("above its start when there is no room below", () => {
	assert.deepEqual(citePosition(around(620)), { x: 155, y: 620 - 28 - 44 });
	// Neither: a selection taller than the view gets it at the bottom edge.
	assert.deepEqual(citePosition({ ...around(620), first: { left: 20, right: 20, top: -500, bottom: -480 } }), { x: 155, y: 700 - 44 - 8 });
});

test("inside the transcript's edges, also when the selection's end is above the view", () => {
	assert.equal(citePosition(around(300, 5)).x, 8);
	assert.equal(citePosition(around(300, 385)).x, 390 - 90 - 8);
	assert.equal(citePosition(around(0)).y, 68);
	// Beside a document the transcript ends in the middle of the window.
	const beside = { view: { left: 100, right: 500, top: 60, bottom: 700 } };
	assert.deepEqual([110, 490].map((right) => citePosition(around(300, right, beside)).x), [108, 500 - 90 - 8]);
});

test("beside an arrow, never under it", () => {
	assert.deepEqual(citePosition(around(590, 380, { beside: [down] })), { x: 330 - 90 - 8, y: 638 });
	assert.equal(citePosition(around(300, 380, { beside: [down] })).x, 292, "one further down doesn't matter");
	assert.equal(citePosition(around(590, 100, { beside: [down] })).x, 55, "nor one further right");
});

test("under the connection chip", () => {
	const cover = { left: 120, right: 270, top: 68, bottom: 100 };
	assert.equal(citePosition(around(30, 200, { cover })).y, 108);
	assert.equal(citePosition(around(300, 200, { cover })).y, 348);
});

test("in a frame in the right half of the window, under what lies over its top", () => {
	const view = { left: 640, right: 1280, top: 80, bottom: 720 };
	const cover = { left: 870, right: 1050, top: 90, bottom: 134 };
	const inFrame = (top: number, right: number) => citePosition(around(top, right, { view, cover }));
	assert.deepEqual([650, 960, 1270].map((right) => inFrame(300, right).x), [648, 915, 1280 - 90 - 8]);
	assert.equal(inFrame(82, 960).y, 142, "below the cover, not under it");
	assert.equal(inFrame(100, 960).y, 148);
	assert.equal(inFrame(690, 960).y, 690 - 28 - 44, "above, at the bottom");
	// No room below, and above it would be under the cover: at the bottom.
	assert.equal(citePosition({ ...around(690, 960, { view, cover }), first: { left: 660, right: 660, top: 200, bottom: 220 } }).y, 720 - 44 - 8);
});

test("there is no pill once the selection has left the view", () => {
	assert.deepEqual([around(39), around(40), around(700), around(701)].map(inView), [false, true, true, false]);
});
