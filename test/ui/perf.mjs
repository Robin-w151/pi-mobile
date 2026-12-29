// Compares how much time two builds of the phone app spend in scripts, on the same scripted hub (fixture.ts).
//
//   npm run build && node test/ui/perf.mjs <before> <after>
//   node test/ui/perf.mjs ../pi-mobile-before . --scenario think --runs 7
//
// <before> and <after> are folders of the repository with a finished build in web/build; `.` is this one. Both use
// the fixture of this folder's commit in their own folder, so copy test/ui/fixture.ts over if it changed. For the
// "before" folder see docs/ui.md → Checks.
//
// Scenarios:
//   write   a long answer streams (Markdown, drawn again as it grows)
//   think   long thinking streams, collapsed, then a short answer: mostly the cost of the events themselves
//   open    sixty times, the other of two sessions is opened and loads
//   long    five times, a session of 500 items is opened and all of it loads, in parts
//
// Runs the builds in turn, and prints the median time in scripts with the difference. It is what V8's sampling
// profiler sees in them (with garbage collection), because Chrome's own ScriptDuration leaves out what runs after an
// `await`, which here is nearly everything. "All work" adds style, layout and painting. Exits 1 when scripts take over
// --max percent more (10).
// Needs Chrome or Chromium: CHROME=/path/to/chrome when it isn't in the usual place. A run takes about 13 seconds
// per build; don't run anything else meanwhile.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import puppeteer from "puppeteer-core";
import { NO_SOUND } from "./no-sound.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const idle = () => document.querySelector("#workBar").hidden && document.querySelector("#composer").hidden === false;

/**
 * Each gets a page that shows the first session ("api"), and `say` for the fixture's commands. With `warm` it isn't
 * measured yet: how soon V8 compiles what runs often differs from run to run, which a short scenario shows.
 */
const SCENARIOS = {
	write: (page, say, warm) => stream(page, say, "write", warm),
	think: (page, say, warm) => stream(page, say, "think", warm),
	open: async (page, _say, warm) => {
		for (let i = 0; i < (warm ? 10 : 30); i++)
			for (const agent of ["f-web", "f-api"]) {
				await page.evaluate((a) => window.Pilark.openAgent(a), agent);
				await page.waitForFunction((n) => document.querySelector("#empty").hidden && document.querySelectorAll("#transcript > *").length >= n, {}, agent === "f-api" ? 4 : 1);
			}
	},
	long: async (page, say, warm) => {
		say("long");
		await page.waitForFunction(() => window.Pilark.S.agents.has("f-long"));
		for (let i = 0; i < (warm ? 2 : 5); i++) {
			await page.evaluate(() => window.Pilark.openAgent("f-long"));
			await page.waitForFunction(() => window.Pilark.S.view.agent === "f-long" && !window.Pilark.S.view.loading);
			for (let start; (start = await page.evaluate(() => window.Pilark.S.view.start)); ) {
				await page.evaluate(() => document.querySelector("#olderBtn").click());
				await page.waitForFunction((n) => window.Pilark.S.view.start < n, {}, start);
			}
			await page.evaluate(() => window.Pilark.openAgent("f-api"));
			await page.waitForFunction(() => document.querySelector("#i-a3"));
		}
	},
};
async function stream(page, say, cmd, warm) {
	if (warm) return;
	say(cmd);
	await page.waitForFunction(() => !document.querySelector("#workBar").hidden);
	await page.waitForFunction(idle, { timeout: 30_000 });
}

const { values: opt, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		scenario: { type: "string", default: "write" },
		runs: { type: "string", default: "5" },
		max: { type: "string", default: "10" },
		port: { type: "string", default: "7951" },
	},
});
const run = SCENARIOS[opt.scenario];
const runs = Number(opt.runs);
if (positionals.length !== 2 || !run || !(runs >= 1)) {
	console.error(`usage: node test/ui/perf.mjs <before> <after> [--scenario ${Object.keys(SCENARIOS).join("|")}] [--runs 5] [--max 10] [--port 7951]`);
	process.exit(2);
}
const CHROME =
	process.env.CHROME ||
	["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
if (!CHROME) throw new Error("no Chrome found: set CHROME=/path/to/chrome");

/** One build: its hub, and a browser of its own, so neither profits from the other's compiled code. */
async function start(dir, port) {
	const root = resolve(dir);
	if (!existsSync(join(root, "web/build/index.html"))) throw new Error(`no build in ${root}: run npm run build there`);
	const fx = spawn(process.execPath, ["--experimental-strip-types", "--no-warnings", join(root, "test/ui/fixture.ts"), String(port)], { stdio: ["pipe", "pipe", "inherit"] });
	const link = await new Promise((done, fail) => {
		let out = "";
		fx.on("exit", (c) => fail(new Error(`fixture exited (${c}); is port ${port} in use?`)));
		fx.stdout.on("data", (d) => {
			out += d;
			const m = /this computer: (\S+)/.exec(out);
			if (m) done(m[1]);
		});
	});
	await sleep(1500); // let the scripted sessions link
	const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--mute-audio", ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])] });
	const [page] = await browser.pages();
	await page.evaluateOnNewDocument(NO_SOUND);
	// A build of pi-mobile, from before the new name, calls the hooks `PiMobile`.
	await page.evaluateOnNewDocument(() => Object.defineProperty(window, "PiMobile", { configurable: true, set: (hooks) => (window.Pilark = hooks) }));
	await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
	await page.goto(link);
	await page.waitForFunction(() => document.querySelector("#composer")?.hidden === false);
	return {
		times: [],
		/** Runs the scenario on a freshly opened app; returns the milliseconds it took. */
		async measure() {
			await page.evaluate(() => ["pilark-agent", "pi-mobile-agent"].forEach((key) => localStorage.setItem(key, '"f-api"')));
			await page.reload();
			await page.waitForFunction(() => document.querySelectorAll("#transcript .msg").length > 3);
			const tell = (cmd) => fx.stdin.write(`${cmd}\n`);
			await run(page, tell, true);
			await sleep(500);
			const cdp = await page.createCDPSession();
			await cdp.send("Performance.enable", { timeDomain: "threadTicks" });
			const work = async () => (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "TaskDuration").value * 1000;
			await cdp.send("HeapProfiler.collectGarbage");
			await cdp.send("Profiler.enable");
			await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
			await cdp.send("Profiler.start");
			const before = await work();
			await run(page, tell, false);
			const all = (await work()) - before;
			const { profile } = await cdp.send("Profiler.stop");
			await cdp.detach();
			// Not in a script: nothing to do, or the browser's own work.
			const outside = new Set(profile.nodes.filter((n) => ["(root)", "(idle)", "(program)"].includes(n.callFrame.functionName)).map((n) => n.id));
			// timeDeltas[i] is the time before sample i, spent in the sample before it.
			const script = profile.samples.reduce((ms, id, i) => ms + (outside.has(id) ? 0 : Math.max(0, profile.timeDeltas[i + 1] ?? 0) / 1000), 0);
			return { script, all };
		},
		async stop() {
			await browser.close();
			fx.removeAllListeners("exit");
			fx.kill();
		},
	};
}

const median = (list) => {
	const s = [...list].sort((a, b) => a - b);
	return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
};
const builds = [];
try {
	for (const [i, dir] of positionals.entries()) builds.push(await start(dir, Number(opt.port) + i * 2));
	await Promise.all(builds.map((b) => b.measure())); // the first run compiles
	for (let i = 0; i < runs; i++)
		for (const b of i % 2 ? [...builds].reverse() : builds) b.times.push(await b.measure());
	const ms = (n) => `${n.toFixed(1)} ms`;
	const diff = (what) => {
		const [a, b] = builds.map((x) => median(x.times.map((t) => t[what])));
		return { a, b, percent: ((b - a) / a) * 100 };
	};
	console.log(`${opt.scenario}, ${runs} runs each`);
	for (const [what, label] of [["script", "scripts"], ["all", "all work"]]) {
		const { a, b, percent } = diff(what);
		const spread = builds.map((x) => x.times.map((t) => t[what].toFixed(0)).join(" "));
		console.log(`  ${label}: before ${ms(a)}, after ${ms(b)}: ${percent > 0 ? "+" : ""}${percent.toFixed(1)} %   (${spread.join(" | ")})`);
	}
	if (diff("script").percent > Number(opt.max)) process.exitCode = 1;
} finally {
	await Promise.all(builds.map((b) => b.stop()));
}
