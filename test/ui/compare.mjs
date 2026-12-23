// Compares two folders of screenshots from shots.mjs, before and after a change (docs/ui.md → Checks).
//
//   npm run shots:compare -- <before> <after>
//   npm run shots:compare -- <before> <after> --threshold 0.15 --out shots/diff
//
// Pairs PNGs by name. Names every pair over the threshold (percent of changed pixels) and every shot that
// is on one side only, and exits 1 for either. A pair over the threshold gets a difference image in the
// --out folder: the after shot in pale grey, changed pixels in red. Shots that change by nature (CHANGING)
// are reported but don't fail the run; a missing one still does.
// Both folders must come from the same machine: fonts differ between machines.
// Needs Chrome or Chromium: CHROME=/path/to/chrome when it isn't in the usual place.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import puppeteer from "puppeteer-core";

/**
 * Shots that differ between two runs of the same code (names without theme and width), and why. A lone
 * pulsing dot, as in the header, stays below the threshold and needs no entry.
 */
const CHANGING = [
	["the orb moves, and voice mode may already be back to Listening because the fixture's pi is idle", /^v04-working$/],
	["the voice orb moves", /^(v\d\d-.*|p3-voice-mode-picker)$/],
	["several status dots pulse", /^(03-sessions|03[cdef]-sessions-.*|m2-sessions|m6-sessions-offline)$/],
	["a spinner turns beside a pulsing dot", /^(04a-loading-session|s5-scan-starting)$/],
	["the time of the compaction", /^(10c-compacted|10d-compacted-history|10e-compact-failed)$/],
	["the recording's sound wave", /^(d1-recording|dr6-dictating-a-change)$/],
	["a change's glow fades, and the sound wave while recording", /^(dr1-forming|dr2-glow|dr3-limit-warning|dr4-checking|dr5-finished|dr7-changed|dr13-lost)$/],
];

const { values: opt, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		threshold: { type: "string", default: "0.15" },
		out: { type: "string", default: "shots/diff" },
	},
});
const [before, after] = positionals;
const threshold = Number(opt.threshold);
if (positionals.length !== 2 || !(threshold >= 0)) {
	console.error("usage: npm run shots:compare -- <before> <after> [--threshold <percent>] [--out <folder>]");
	process.exit(2);
}
const CHROME =
	process.env.CHROME ||
	["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
if (!CHROME) throw new Error("no Chrome found: set CHROME=/path/to/chrome");

const DIFF = ".diff.png";
const shots = (dir) => {
	const names = readdirSync(dir).filter((f) => f.endsWith(".png") && !f.endsWith(DIFF));
	if (!names.length) throw new Error(`no screenshots in ${dir}`);
	return new Set(names);
};
const [old, now] = [shots(before), shots(after)];
const names = [...new Set([...old, ...now])].sort();
const reason = (name) => {
	const shot = name.replace(/^(light|dark)-\d+(-forced)?(-reduced)?-/, "").replace(/\.png$/, "");
	return CHANGING.find(([, shots]) => shots.test(shot))?.[0];
};

// Only this tool's own images from an earlier run: a stale one would look like a finding.
mkdirSync(opt.out, { recursive: true });
for (const f of readdirSync(opt.out)) if (f.endsWith(DIFF)) rmSync(join(opt.out, f));

/** In the page: the percentage of changed pixels, and the difference image when it is over the limit. */
async function measure(a, b, limit) {
	const pixels = async (data) => {
		const image = new Image();
		image.src = `data:image/png;base64,${data}`;
		await image.decode();
		const canvas = document.createElement("canvas");
		canvas.width = image.width;
		canvas.height = image.height;
		const g = canvas.getContext("2d", { willReadFrequently: true });
		g.drawImage(image, 0, 0);
		return { canvas, g, image: g.getImageData(0, 0, image.width, image.height) };
	};
	const [x, y] = [await pixels(a), await pixels(b)];
	const [p, q] = [x.image, y.image];
	if (p.width !== q.width || p.height !== q.height) return { percent: 100, note: `${p.width}×${p.height} became ${q.width}×${q.height}` };
	const [was, is] = [p.data, q.data];
	let changed = 0;
	for (let i = 0; i < is.length; i += 4) {
		const same = was[i] === is[i] && was[i + 1] === is[i + 1] && was[i + 2] === is[i + 2];
		if (!same) changed++;
		const grey = 200 + (is[i] + is[i + 1] + is[i + 2]) / 14;
		is[i] = same ? grey : 220;
		is[i + 1] = same ? grey : 0;
		is[i + 2] = same ? grey : 0;
	}
	const percent = (changed * 400) / is.length;
	if (percent <= limit) return { percent };
	y.g.putImageData(q, 0, 0);
	return { percent, diff: y.canvas.toDataURL("image/png").split(",")[1] };
}

const failed = [];
const changing = [];
let same = 0;
// Chrome refuses to start as root (containers, CI) unless its sandbox is off.
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
try {
	const page = await browser.newPage();
	for (const name of names) {
		if (!old.has(name) || !now.has(name)) {
			failed.push(`${name}: only in ${old.has(name) ? before : after}`);
			continue;
		}
		const [a, b] = [readFileSync(join(before, name)), readFileSync(join(after, name))];
		const { percent, note, diff } = a.equals(b) ? { percent: 0 } : await page.evaluate(measure, a.toString("base64"), b.toString("base64"), threshold);
		if (percent <= threshold) {
			same++;
			continue;
		}
		const line = `${name}: ${percent.toFixed(2)} % changed${note ? ` (${note})` : ""}`;
		if (diff) writeFileSync(join(opt.out, name.replace(/\.png$/, DIFF)), Buffer.from(diff, "base64"));
		const why = reason(name);
		if (why) changing.push(`${line} (${why})`);
		else failed.push(line);
	}
} finally {
	await browser.close();
}

if (changing.length) console.log(`Changes by nature, not counted:\n  ${changing.join("\n  ")}\n`);
if (failed.length) console.log(`Changed, missing or extra:\n  ${failed.join("\n  ")}\n`);
console.log(`${names.length} shots: ${same} the same (at most ${threshold} % changed), ${changing.length} changing by nature, ${failed.length} failed.`);
if (failed.length + changing.length) console.log(`Difference images: ${opt.out}`);
process.exit(failed.length ? 1 : 0);
