// How wide the documents beside the chat are (web/src/lib/documents/pane/width.ts).

import assert from "node:assert/strict";
import { test } from "node:test";
import { fit, HALF, limits, shareFrom } from "../web/src/lib/documents/pane/width.ts";

test("the chat keeps 400 px and the document 420 px", () => {
	assert.deepEqual(limits(1000), { min: 420, max: 600 });
	assert.deepEqual(limits(1280), { min: 420, max: 880 });
	assert.deepEqual([fit(0, 1280), fit(420, 1280), fit(700, 1280), fit(880, 1280), fit(5000, 1280)], [420, 420, 700, 880, 880]);
});

test("a share becomes whole pixels, and the pixels the same share again", () => {
	assert.deepEqual([fit(HALF * 1280, 1280), fit(HALF * 1000, 1000), fit(HALF * 1281, 1281)], [640, 500, 641]);
	for (const window of [1000, 1024, 1366, 1919, 2560]) for (let width = 420; width <= window - 400; width++) assert.equal(fit((width / window) * window, window), width);
});

test("a limit wins in a smaller window, and the larger one has the share again", () => {
	const share = 880 / 1280;
	assert.deepEqual([1280, 1000, 1280, 1600].map((window) => fit(share * window, window)), [880, 600, 880, 1100]);
});

test("what was stored: a share, or half when it is missing or broken", () => {
	assert.equal(shareFrom(0.3), 0.3);
	for (const broken of [null, undefined, 0, 1, -0.4, 740, NaN, Infinity, "0.3", {}, [0.3], true]) assert.equal(shareFrom(broken), HALF, String(broken));
});
