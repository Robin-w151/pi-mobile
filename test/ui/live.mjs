// Checks what you read in the transcript while it changes: opened steps, selected text, the scroll position, sessions
// that come and go. In Chrome, against the scripted hub (fixture.ts). It takes about 15 seconds.
//
//   npm run build && node test/ui/live.mjs
//   node test/ui/live.mjs --only older --port 7961
//
// Each scenario gets a hub and a browser of its own. It exits 1 when one fails, or the page reports an error. Needs
// Chrome or Chromium: CHROME=/path/to/chrome when it isn't in the usual place.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import puppeteer from "puppeteer-core";
import { NO_SOUND } from "./no-sound.mjs";

const { values: opt } = parseArgs({ options: { only: { type: "string" }, port: { type: "string", default: "7961" } } });
const CHROME =
	process.env.CHROME ||
	["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
if (!CHROME) throw new Error("no Chrome found: set CHROME=/path/to/chrome");
const FIXTURE = fileURLToPath(new URL("./fixture.ts", import.meta.url));
const PARALLEL = 2;

/** A phone that shows the first session ("api"), and `say` for the fixture's commands. */
async function start(port) {
	const fx = spawn(process.execPath, ["--experimental-strip-types", "--no-warnings", FIXTURE, String(port)], { stdio: ["pipe", "pipe", "inherit"] });
	let browser;
	const stop = async () => {
		await browser?.close();
		fx.removeAllListeners("exit");
		fx.kill();
	};
	try {
		const link = await new Promise((done, fail) => {
			let out = "";
			fx.on("exit", (c) => fail(new Error(`fixture exited (${c}); is port ${port} in use?`)));
			fx.stdout.on("data", (d) => {
				const m = /this computer: (\S+)/.exec((out += d));
				if (m) done(m[1]);
			});
		});
		browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--mute-audio", ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])] });
		const [page] = await browser.pages();
		const errors = [];
		page.on("pageerror", (e) => errors.push(e.message));
		page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
		page.setDefaultTimeout(10_000);
		await page.evaluateOnNewDocument(NO_SOUND);
		await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
		await page.evaluateOnNewDocument(HELPERS);
		await page.goto(link);
		const say = (cmd) => void fx.stdin.write(`${cmd}\n`);
		await page.waitForFunction(() => window.PiMobile?.S.agents.has("f-api"));
		const open = async (agent) => {
			await page.evaluate((a) => window.PiMobile.openAgent(a), agent);
			await page.waitForFunction((a) => window.PiMobile.S.view?.agent === a && !window.PiMobile.S.view.loading && document.querySelector("#transcript > *"), {}, agent);
			await settled(page);
		};
		await open("f-api");
		return { page, errors, say, open, stop };
	} catch (e) {
		await stop();
		throw e;
	}
}
/** Two frames: what was drawn is laid out, and scroll events have come. */
const settled = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

/** For the pages. */
function helpers() {
	window.live = {
		scroller: () => document.querySelector("#scroller"),
		fromEnd: () => {
			const s = live.scroller();
			return Math.round(s.scrollHeight - s.scrollTop - s.clientHeight);
		},
		/** Where an element is on screen. */
		top: (selector) => Math.round(document.querySelector(selector).getBoundingClientRect().top),
	};
}
const HELPERS = `(${helpers})()`;

/** New items come at the end: a document edited (a message with a step, then its result), then a whole turn. */
async function news({ page, say }) {
	const before = await page.$$eval("#transcript > *", (l) => l.length);
	say("doc");
	await page.waitForFunction((n) => document.querySelectorAll("#transcript > *").length > n, {}, before);
	say("work");
	await page.waitForSelector("#t-t9 .live");
	say("done");
	await page.waitForFunction(() => document.querySelector("#t-t9 .result")?.textContent.includes("pull/918"));
	await settled(page);
}

const scenarios = {
	/** What you opened stays open, and what you selected stays selected. */
	async reading({ page, say, open }) {
		assert.equal(await page.$eval("#t-t2", (d) => d.open), true, "a failed step is open");
		await page.evaluate(() => {
			document.querySelector("#t-t1 > summary").click();
			document.querySelector("#i-a1 details.thinking > summary").click();
			document.querySelector("#i-c1 > summary").click();
			const words = document.querySelector("#i-a3 .md strong").firstChild;
			getSelection().setBaseAndExtent(words, 0, words, words.length);
			window.kept = ["#t-t1", "#i-a1 details.thinking", "#i-c1", "#i-a3"].map((s) => document.querySelector(s));
		});
		const state = () =>
			page.evaluate(() => ({
				open: ["#t-t1", "#i-a1 details.thinking", "#i-c1"].map((s) => document.querySelector(s).open),
				same: window.kept.every((n) => n.isConnected),
				selected: getSelection().toString(),
			}));
		const all = { open: [true, true, true], same: true, selected: "What I changed" };
		assert.deepEqual(await state(), all);
		await news({ page, say });
		assert.deepEqual(await state(), all, "after new items");
		// Thinking that you opened while it streams stays open in the finished message.
		say("think");
		await page.waitForFunction(() => [...document.querySelectorAll("#transcript details.thinking > summary")].at(-1).textContent === "Thinking");
		await page.evaluate(() => [...document.querySelectorAll("#transcript details.thinking > summary")].at(-1).click());
		await page.waitForFunction(() => [...document.querySelectorAll("#transcript details.thinking > summary")].at(-1).textContent === "Thought", { timeout: 15_000 });
		assert.equal(await page.evaluate(() => [...document.querySelectorAll("#transcript details.thinking")].at(-1).open), true);
		assert.deepEqual(await state(), all, "after a streamed message");
		await open("f-web");
		assert.equal(await page.evaluate(() => window.kept.some((n) => n.isConnected)), false);
	},

	/** Scrolled up, nothing moves; at the end, it follows. */
	async scrolling({ page, say }) {
		assert.equal(await page.evaluate(() => live.fromEnd()), 0, "a session opens at its end");
		await news({ page, say });
		assert.equal(await page.evaluate(() => live.fromEnd()), 0, "it follows at the end");
		await page.evaluate(() => (live.scroller().scrollTop -= 300));
		await settled(page);
		const before = await page.evaluate(() => live.top("#i-a3"));
		say("doc");
		say("doc two");
		await page.waitForFunction(() => document.querySelector("#transcript").textContent.includes("Edited 2 files"));
		await settled(page);
		assert.equal(await page.evaluate(() => live.top("#i-a3")), before, "what you read stays in place");
		await page.tap("#jumpBtn");
		await settled(page);
		say("doc");
		await page.waitForFunction(() => document.querySelectorAll(".tool-open").length >= 5);
		await settled(page);
		assert.equal(await page.evaluate(() => live.fromEnd()), 0, "back at the end it follows again");
	},

	/** Load earlier messages, until all 500 items are there. */
	async older({ page, say, open }) {
		// Opened before the phone knows it, as from a notification: nothing of the other session stays, and it loads once it is there.
		await page.evaluate(() => window.PiMobile.openAgent("f-long"));
		await settled(page);
		assert.equal(await page.$$eval("#transcript > *", (l) => l.length), 0);
		say("long");
		await page.waitForSelector("#transcript > *");
		await open("f-long");
		assert.equal(await page.evaluate(() => live.fromEnd()), 0);
		assert.equal(await page.$$eval("#transcript > .tool", (l) => l.length), 2, "two results whose call isn't loaded");
		let parts = 0;
		for (; !(await page.$eval("#olderBtn", (b) => b.hidden)); parts++) {
			const before = await page.evaluate(() => {
				live.scroller().scrollTop = 0;
				window.first = document.querySelector("#transcript > .msg");
				window.first.querySelector("summary")?.click(); // opened now, open afterwards
				return { items: document.querySelectorAll("#transcript > *").length };
			});
			await settled(page);
			before.top = await page.evaluate(() => window.first.getBoundingClientRect().top);
			before.open = await page.evaluate(() => window.first.querySelector("details")?.open);
			await page.evaluate(() => document.querySelector("#olderBtn").click());
			await page.waitForFunction((n) => document.querySelectorAll("#transcript > *").length > n + 5, {}, before.items);
			await settled(page);
			const after = await page.evaluate(() => ({ top: window.first.getBoundingClientRect().top, open: window.first.querySelector("details")?.open }));
			assert.ok(Math.abs(after.top - before.top) <= 1, `part ${parts + 1} moved from ${before.top} to ${after.top}`); // heights are rounded
			assert.equal(after.open, before.open);
		}
		assert.equal(parts, 4);
		const all = await page.evaluate(() => ({
			ids: [...document.querySelectorAll("#transcript .msg.user")].map((n) => n.id),
			loose: document.querySelectorAll("#transcript > .tool").length,
			results: document.querySelectorAll("#transcript .tool .result").length,
			failed: [...document.querySelectorAll("#transcript .tool.err")].map((d) => d.open),
		}));
		assert.deepEqual(all.ids, Array.from({ length: 72 }, (_, i) => `i-l${i}u`), "every message once, in order");
		assert.equal(all.loose, 0, "every result is in its step");
		assert.equal(all.results, 214);
		assert.ok(all.failed.length === 14 && all.failed.every(Boolean), "failed steps are open");
	},

	/** Another session, or a new one in the same pi: nothing of the old one stays. */
	async switching({ page, say, open }) {
		say("work");
		await page.waitForSelector("#t-t9 .live");
		await open("f-web");
		assert.deepEqual(await page.$$eval("#transcript > *", (l) => l.map((n) => n.id)), ["i-w1"]);
		await open("f-api");
		assert.ok(await page.$("#i-a3"));
		say("renew");
		await page.waitForFunction(() => document.querySelector("#empty").textContent.includes("Nothing here yet"));
		assert.equal(await page.$$eval("#transcript > *, #liveTools > *", (l) => l.length), 0);
	},
};

const names = opt.only?.split(",") ?? Object.keys(scenarios);
for (const n of names) if (!scenarios[n]) throw new Error(`no scenario ${n}: ${Object.keys(scenarios).join(", ")}`);
const started = Date.now();
const queue = names.map((name, i) => ({ name, port: Number(opt.port) + i * 2 }));
let failed = 0;
async function lane() {
	for (let next; (next = queue.shift()); ) {
		const { name, port } = next;
		const from = Date.now();
		let phone;
		try {
			phone = await start(port);
			await scenarios[name](phone);
			assert.deepEqual(phone.errors, [], "errors on the page");
			console.log(`ok   ${name} (${((Date.now() - from) / 1000).toFixed(1)} s)`);
		} catch (e) {
			failed++;
			console.log(`FAIL ${name}: ${e.stack}\n  page errors: ${JSON.stringify(phone?.errors ?? [])}`);
		} finally {
			await phone?.stop();
		}
	}
}
await Promise.all(Array.from({ length: PARALLEL }, lane));
console.log(`${names.length - failed} of ${names.length} passed in ${((Date.now() - started) / 1000).toFixed(1)} s`);
process.exit(failed ? 1 : 0);
