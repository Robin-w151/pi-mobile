// Screenshots of every phone UI state, each scanned with axe (WCAG 2.2 AA), against the scripted hub
// in fixture.ts. This is the visual check for any change in web/ (docs/ui.md → Checks).
//
//   npm run shots                        light + dark at 390 and 320 px, into shots/
//   npm run shots -- --out /tmp/s --width 390 --theme dark --only voice
//   npm run shots -- --forced            forced colours (Windows high contrast)
//   npm run shots -- --reduced           reduced motion
//
// Flows: app (unpaired, sessions, closed sessions, renaming one, transcript, tools, questions, files, compaction, sheets), messages
// (the composer: commands, attachments, sending, the keyboard; focus ring, cite, redo, following the end, and what
// happens to open views when the session is renewed, closed or leaves), voice (dictation and
// every voice-mode state, settings, push to talk), draft (a long dictation forming into a draft with
// the real drafting engine and scripted models: forming, a change glowing, the 9-minute warning, the
// check, refining by voice with and without motion, editing as text, sending, keeping as text, lost by
// the computer),
// picker (the voice picker from the menu and voice mode),
// split (a document beside the chat at 1280 × 800 and 1000 × 700, whatever --width says: Cite, a question, reconnecting, a
// long table, full width, tabs, the divider, one that can't be read, and a tablet that is turned),
// machines (a second computer offered, added, listed, offline and back), scan (Add a computer's QR scan
// sheet: a live camera reading a code that isn't pi's, through BarcodeDetector and through the vendored
// jsQR, then camera access off and no camera), pairing (a computer that refuses the phone, and an unpaired Home Screen app beside a paired
// "Safari" in its own browser context: Connect to pi, used, wrong and other-computer links, pairing by
// paste and by scan, staying paired after reload, and a used code in the address offering a retry).
// Needs Chrome or Chromium: CHROME=/path/to/chrome when it isn't in the usual place. Exits 1 on any axe
// violation, page error or failed step; report.json in the output folder lists them.

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import puppeteer from "puppeteer-core";
import { assertNoSound, NO_SOUND } from "./no-sound.mjs";

const { values: opt } = parseArgs({
	options: {
		out: { type: "string", default: "shots" },
		width: { type: "string", default: "390,320" },
		theme: { type: "string", default: "light,dark" },
		only: { type: "string", default: "app,messages,split,voice,draft,picker,machines,scan,pairing" },
		port: { type: "string", default: "7979" },
		forced: { type: "boolean", default: false },
		reduced: { type: "boolean", default: false },
	},
});
const CHROME =
	process.env.CHROME ||
	["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
if (!CHROME) throw new Error("no Chrome found: set CHROME=/path/to/chrome");
const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const FIXTURE = new URL("./fixture.ts", import.meta.url).pathname;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(opt.out, { recursive: true });

// A silent microphone, so basic voice hears nothing instead of Chrome's fake beep.
const silence = join(tmpdir(), "pilark-silence.wav");
if (!existsSync(silence)) {
	const n = 16000 * 4;
	const b = Buffer.alloc(44 + n * 2);
	b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
	b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
	writeFileSync(silence, b);
}

// A fake camera showing a QR code that isn't pi's (Chrome loops the clip), for the scan flow.
const camera = join(tmpdir(), "pilark-camera-qr.y4m");
{
	const { modules } = createRequire(import.meta.url)("qrcode").create("https://example.com/not-a-pi-code", { errorCorrectionLevel: "M" });
	const W = 640, H = 480, scale = 10, n = modules.size;
	const x0 = (W - n * scale) >> 1, y0 = (H - n * scale) >> 1;
	const y = Buffer.alloc(W * H, 200);
	for (let r = 0; r < n * scale; r++) for (let c = 0; c < n * scale; c++) y[(y0 + r) * W + x0 + c] = modules.get(Math.floor(r / scale), Math.floor(c / scale)) ? 20 : 245;
	const frame = Buffer.concat([Buffer.from("FRAME\n"), y, Buffer.alloc(W * H / 2, 128)]);
	writeFileSync(camera, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\n`), frame, frame]));
}

/** The windows of the flow `split`: it runs in both, once for each theme. */
const WIDE = [{ width: 1280, height: 800 }, { width: 1000, height: 700 }];
/** ...and, last, in the two directions of an iPad. */
const TABLET = [{ width: 1180, height: 820 }, { width: 820, height: 1180 }];

const report = { errors: [], axe: {}, checks: {} };

async function session(theme, width, flow) {
	const fx = spawn(process.execPath, ["--experimental-strip-types", "--no-warnings", FIXTURE, opt.port], { stdio: ["pipe", "pipe", "inherit"] });
	let buf = "";
	const link = await new Promise((resolve, reject) => {
		fx.on("exit", (c) => reject(new Error(`fixture exited (${c}); is port ${opt.port} in use?`)));
		fx.stdout.on("data", (d) => {
			buf += d;
			const m = /this computer: (\S+)/.exec(buf);
			if (m) resolve(m[1]);
		});
	});
	await sleep(1500); // let the scripted sessions link
	const browser = await puppeteer.launch({
		executablePath: CHROME,
		headless: true,
		args: [
			"--use-fake-ui-for-media-stream",
			"--use-fake-device-for-media-stream",
			`--use-file-for-fake-audio-capture=${silence}`,
			...(flow === "scan" || flow === "pairing" ? [`--use-file-for-fake-video-capture=${camera}`] : []),
			"--autoplay-policy=no-user-gesture-required",
			// Earcons and speech must never reach the speakers or headphones of whoever runs this.
			"--mute-audio",
			// Chrome refuses to start as root (containers, CI) unless its sandbox is off.
			...(process.getuid?.() === 0 ? ["--no-sandbox"] : []),
		],
	});
	const page = await browser.newPage();
	// No speech or audio may reach whoever runs this: --mute-audio doesn't cover speechSynthesis on macOS.
	await page.evaluateOnNewDocument(NO_SOUND);
	await page.setViewport({ width, height: 844, ...(flow === "split" && WIDE[0]), deviceScaleFactor: 2, isMobile: true, hasTouch: true });
	// Through CDP: puppeteer's emulateMediaFeatures refuses forced-colors.
	const cdp = await page.createCDPSession();
	const media = (reduce = opt.reduced) =>
		cdp.send("Emulation.setEmulatedMedia", {
			features: [
				{ name: "prefers-color-scheme", value: theme },
				...(opt.forced ? [{ name: "forced-colors", value: "active" }] : []),
				{ name: "prefers-reduced-motion", value: reduce ? "reduce" : "no-preference" },
			],
		});
	await media();
	const tagOf = (size) => `${theme}-${size}${opt.forced ? "-forced" : ""}${opt.reduced ? "-reduced" : ""}`;
	let tag = tagOf(flow === "split" ? WIDE[0].width : width);
	page.on("pageerror", (e) => report.errors.push(`${tag} ${flow}: ${e.message}`));
	// The machines flow switches a computer off on purpose, and the pairing flow uses spent codes: those errors are expected.
	const expected = (text) => (flow === "machines" && /ERR_CONNECTION_REFUSED/.test(text)) || (flow === "pairing" && /status of (410|401)/.test(text));
	page.on("console", (m) => m.type() === "error" && !expected(m.text()) && report.errors.push(`${tag} ${flow} console: ${m.text()}`));

	const say = async (cmd) => {
		fx.stdin.write(`${cmd}\n`);
		await sleep(900);
	};
	const shot = async (name) => {
		await sleep(400);
		await page.screenshot({ path: join(opt.out, `${tag}-${name}.png`) });
		const found = await page.evaluate(async (src) => {
			if (!window.axe) (0, eval)(src);
			const r = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, resultTypes: ["violations"] });
			return r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length}× ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`);
		}, AXE);
		if (found.length) report.axe[`${tag}-${name}`] = found;
		// Nothing may scroll sideways: the page, or a sheet, card, composer, header or voice screen.
		const wide = await page.evaluate(() => {
			const out = [];
			if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`page ${document.documentElement.scrollWidth}px > ${innerWidth}px`);
			for (const e of document.querySelectorAll("header#top, .sheet-panel, #app, #docPane, .doc-actions, .prompt, #composer, #voice, .attention, .dict-bar"))
				if (e.offsetParent !== null || getComputedStyle(e).position === "fixed")
					if (e.scrollWidth > e.clientWidth + 1) out.push(`${e.id ? `#${e.id}` : e.className} ${e.scrollWidth}px > ${e.clientWidth}px`);
			return out;
		});
		if (wide.length) report.errors.push(`${tag}-${name} overflows sideways: ${wide.join("; ")}`);
	};
	// Real taps, as a finger would: a scripted click() counts as keyboard use and shows focus rings.
	const tap = async (sel, text) => {
		const h = await page.waitForFunction((s, t) => [...document.querySelectorAll(s)].find((x) => x.offsetParent && (!t || x.textContent.includes(t))) || null, { timeout: 10000 }, sel, text);
		const node = h.asElement();
		await node.evaluate((e) => e.scrollIntoView({ block: "center" }));
		await node.tap();
		await sleep(350);
	};
	const closeSheet = () => page.evaluate(() => document.querySelector(".sheet-backdrop")?.click()).then(() => sleep(300));
	const step = async (name, fn) => {
		try {
			await Promise.race([fn(), sleep(25000).then(() => Promise.reject(new Error("timeout")))]);
		} catch (e) {
			report.errors.push(`${tag} ${flow} ${name}: ${e.message}`);
		}
	};
	const ready = async () => {
		await page.goto(link);
		await assertNoSound(page);
		await page.waitForFunction(() => document.querySelector("#composer")?.hidden === false, { timeout: 15000 });
		await sleep(800);
		await page.evaluate(() => {
			window.PiVoiceDebug = [];
			document.querySelector("#onboardNo")?.click();
		});
	};
	// A voice-like buzz made in the page as the microphone (into a stream, never to a speaker): Chrome's fake
	// audio file delivers only zeros (Chrome 154, macOS), which the recorder throws away as "too short".
	const buzzMic = (on = true) =>
		page.evaluate((on) => {
			const md = navigator.mediaDevices;
			md.realGUM ??= md.getUserMedia.bind(md);
			if (!on) return void (md.getUserMedia = md.realGUM);
			md.getUserMedia = async () => {
				const c = new AudioContext({ sinkId: { type: "none" } });
				const out = c.createMediaStreamDestination();
				const voice = c.createOscillator();
				voice.type = "sawtooth";
				voice.frequency.value = 140;
				const level = c.createGain();
				level.gain.value = 0.15;
				const syllables = c.createOscillator();
				syllables.frequency.value = 4;
				const depth = c.createGain();
				depth.gain.value = 0.15;
				syllables.connect(depth).connect(level.gain);
				voice.connect(level).connect(out);
				voice.start();
				syllables.start();
				return out.stream;
			};
		}, on);
	/** Code in an open document, once it has its colours. They come later than its text. */
	const CODE = ".doc-body pre [class^=hljs-]";
	/** Selects a paragraph of the open document, as a finger does. */
	const pickInDocument = async () => {
		await page.evaluate(() => getSelection().selectAllChildren(document.querySelector(".doc-body .md > p")));
		await sleep(300);
	};
	/** What Cite wrote from there, with the cursor after it. Empties the message box. */
	const cited = async () => {
		const field = await page.evaluate(() => {
			const t = document.querySelector("#input");
			const is = { value: t.value, focused: document.activeElement === t, atEnd: t.selectionStart === t.value.length };
			t.value = "";
			t.dispatchEvent(new Event("input"));
			t.blur();
			return is;
		});
		report.checks[`${tag} cited from a document`] = field;
		if (!field.value.startsWith("From docs/plans/rounding.md:\n\n> The report rounds each line") || !field.focused || !field.atEnd) throw new Error(`cited: ${JSON.stringify(field)}`);
	};
	const openApi = async () => {
		await tap("#sessionBtn");
		await tap(".sheet-panel .row", "api");
		await sleep(500);
	};

	try {
		if (flow === "app") {
			await page.goto(link.split("#")[0]);
			await assertNoSound(page);
			await sleep(600);
			await shot("01-unpaired");
			await page.goto("about:blank");
			await ready();
			await shot("02-opens-on-waiting-session");
			await step("sessions", async () => {
				await tap("#sessionBtn");
				await shot("03-sessions");
				await tap(".sheet-panel .row-more");
				await shot("03b-session-actions");
				await closeSheet();
			});
			await step("session sort and search", async () => {
				const titles = () => page.evaluate(() => [...document.querySelectorAll(".sessions-list .row-wrap .row .title")].map((e) => e.textContent));
				try {
					await say("many");
					await sleep(800);
					await tap("#sessionBtn");
					// A long list scrolls by itself; New session stays on screen under it, and focus is on the first session.
					const fit = await page.evaluate(() => {
						const list = document.querySelector(".sessions-list");
						const add = [...document.querySelectorAll(".sheet-panel .btn")].find((b) => b.textContent.includes("New session"));
						const r = add?.getBoundingClientRect();
						return { scrolls: list.scrollHeight > list.clientHeight, newSessionOnScreen: !!r && r.top >= 0 && r.bottom <= innerHeight, focus: document.activeElement?.className };
					});
					report.checks[`${tag} long session list`] = fit;
					if (!fit.scrolls || !fit.newSessionOnScreen) throw new Error(`long list: ${JSON.stringify(fit)}`);
					await shot("03c-sessions-many");
					await tap(".sheet-panel .seg button", "Recent");
					const recent = await titles();
					await shot("03d-sessions-recent");
					await tap(".sheet-panel .seg button", "Name");
					const byName = await titles();
					await shot("03e-sessions-name");
					report.checks[`${tag} session sorts`] = { recent, byName };
					if (recent.slice(0, 3).join() !== "web,api,docs") throw new Error(`recent order: ${recent}`);
					if (byName.join() !== [...byName].sort((a, b) => a.localeCompare(b)).join()) throw new Error(`name order: ${byName}`);
					// Search: by task words; a session leaving while it's open drops out, and what you typed stays.
					await tap(".sheet-search input");
					await page.keyboard.type("the");
					await shot("03f-sessions-search");
					const found = await titles();
					const said = () => page.$eval(".sessions-controls [role=status]", (e) => e.textContent);
					const heard = await said();
					await say("many off");
					await page.waitForFunction(() => ![...document.querySelectorAll(".sessions-list .row .title")].some((e) => e.textContent === "docs"), { timeout: 10000 });
					const after = { titles: await titles(), typed: await page.$eval(".sheet-search input", (e) => e.value) };
					report.checks[`${tag} session search`] = { found, after, heard };
					if (!found.includes("docs") || after.typed !== "the") throw new Error(`search: ${JSON.stringify({ found, after })}`);
					if (heard !== `${found.length} sessions`) throw new Error(`announced "${heard}" for ${found.length} sessions`);
					// The folder counts by its last parts only: "you" (in every /Users/you/… path) matches nothing.
					await page.$eval(".sheet-search input", (e) => (e.value = ""));
					await page.keyboard.type("you");
					const you = await titles();
					if (you.length) throw new Error(`"you" matched the folder path: ${you}`);
					await page.$eval(".sheet-search input", (e) => (e.value = ""));
					await page.keyboard.type("there is nothing");
					await shot("03g-sessions-no-match");
					if ((await said()) !== "No session matches") throw new Error(`announced "${await said()}" for no match`);
					// Escape clears the words first; the sheet stays open.
					await page.keyboard.press("Escape");
					const cleared = await page.evaluate(() => ({ open: !document.querySelector("#sheet").hidden, typed: document.querySelector(".sheet-search input")?.value, rows: document.querySelectorAll(".sessions-list .row-wrap").length }));
					report.checks[`${tag} escape clears the search`] = cleared;
					if (!cleared.open || cleared.typed) throw new Error(`escape: ${JSON.stringify(cleared)}`);
					// The sort is remembered; the search starts empty.
					await closeSheet();
					await tap("#sessionBtn");
					const again = await page.evaluate(() => ({ sort: document.querySelector(".sheet-panel .seg button[aria-pressed=true]")?.textContent, typed: document.querySelector(".sheet-search input")?.value }));
					report.checks[`${tag} session sort remembered`] = again;
					if (again.sort !== "Name" || again.typed) throw new Error(`reopened: ${JSON.stringify(again)}`);
				} finally {
					await closeSheet();
					await say("many off");
					await page.evaluate(() => localStorage.removeItem("pilark-session-sort"));
				}
			});
			await step("both buttons under 30 sessions", async () => {
				try {
					await say("many 30");
					await page.waitForFunction(() => window.Pilark.S.agents.size >= 30, { timeout: 10000 });
					await tap("#sessionBtn");
					const fit = await page.evaluate(() => {
						const list = document.querySelector(".sessions-list");
						const buttons = [...document.querySelectorAll(".btn-row .btn")].map((b) => {
							const r = b.getBoundingClientRect();
							return { text: b.textContent, top: r.top, whole: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && b.scrollWidth <= b.clientWidth };
						});
						return { scrolls: list.scrollHeight > list.clientHeight, buttons };
					});
					report.checks[`${tag} both buttons under 30 sessions`] = fit;
					if (!fit.scrolls || fit.buttons.map((b) => b.text).join() !== "New session,Resume" || fit.buttons.some((b) => !b.whole || (width >= 320 && b.top !== fit.buttons[0].top))) throw new Error(`buttons: ${JSON.stringify(fit)}`);
					await shot("03i-sessions-30");
				} finally {
					await closeSheet();
					await say("many off");
				}
			});
			await step("a session that leaves under its sheet", async () => {
				// The sheet says so and disables what would fail, and keeps the name you typed.
				try {
					await say("many");
					await sleep(800);
					await tap("#sessionBtn");
					await tap(".sheet-panel .row-more[aria-label='Rename or close docs']");
					await tap(".sheet-panel .field input");
					await page.keyboard.type("export API");
					await say("many off");
					await page.waitForFunction(() => document.querySelector(".sheet-panel .sheet-gone:not([hidden])"), { timeout: 10000 });
					const left = await page.evaluate(() => ({
						title: document.querySelector("#sheetTitle")?.textContent,
						note: document.querySelector(".sheet-panel .sheet-gone").textContent,
						typed: document.querySelector(".sheet-panel .field input").value,
						off: [...document.querySelectorAll(".sheet-panel .btn")].map((b) => b.disabled),
					}));
					report.checks[`${tag} a session that left under its sheet`] = left;
					if (left.title !== "docs" || left.note !== "This session is no longer shared." || left.typed !== "export API" || left.off.join() !== "true,true") throw new Error(`stale session sheet: ${JSON.stringify(left)}`);
					await shot("03h-session-left");
				} finally {
					await closeSheet();
					await say("many off");
				}
			});
			await step("rename", async () => {
				// The sheet a rename goes back to shows the new name as soon as it's drawn, before pi's info event
				// (which redraws the list with the same name).
				const rename = async (name, back) => {
					await page.$eval(".sheet-panel .field input", (e, v) => (e.value = v), name);
					await tap(".sheet-panel .btn.primary");
					await page.waitForFunction((t) => document.querySelector("#sheetTitle")?.textContent === t, { timeout: 5000 }, back);
					return page.evaluate((back) =>
						back === "Sessions"
							? [...document.querySelectorAll(".sheet-panel .row-wrap .row .title")].map((e) => e.textContent)
							: [...document.querySelectorAll(".sheet-panel .section, .sheet-panel .row .sub")].map((e) => e.textContent),
					back);
				};
				try {
					await tap("#sessionBtn");
					await tap(".sheet-panel .row-more[aria-label^='Rename or close api']");
					const list = await rename("totals fix", "Sessions");
					await tap(".sheet-panel .row-more[aria-label^='Rename or close totals fix']");
					const cleared = await rename("", "Sessions");
					await closeSheet();
					await tap("#sessionBtn");
					await tap(".sheet-panel .row", "api");
					await sleep(500);
					await tap("#menuBtn");
					await tap(".sheet-panel .row", "Rename session");
					const menu = await rename("totals fix", "Pilark");
					await closeSheet();
					await tap("#menuBtn");
					await tap(".sheet-panel .row", "Rename session");
					await rename("", "Pilark");
					report.checks[`${tag} rename shows at once`] = { list, cleared, menu };
					if (!list.includes("totals fix") || !cleared.includes("api") || !menu.includes("Session · totals fix") || !menu.includes("totals fix"))
						throw new Error(`stale name after rename: ${JSON.stringify({ list, cleared, menu })}`);
				} finally {
					// Whatever failed, the steps after this one need "api" back and no sheet open.
					await closeSheet();
					try {
						await tap("#sessionBtn");
						if (await page.$(".sheet-panel .row-more[aria-label^='Rename or close totals fix']")) {
							await tap(".sheet-panel .row-more[aria-label^='Rename or close totals fix']");
							await rename("", "Sessions");
						}
					} catch {}
					await closeSheet();
				}
			});
			await step("loading a session", async () => {
				// A slow load says so after a moment (never a bare spinner), then makes way for the transcript.
				try {
					await say("slow");
					await tap("#sessionBtn");
					await tap(".sheet-panel .row", "web");
					await sleep(700);
					const loading = await page.evaluate(() => ({ text: document.querySelector("#empty")?.textContent, shown: !document.querySelector("#empty").hidden, role: document.querySelector("#empty").getAttribute("role") }));
					await shot("04a-loading-session");
					await say("slow off");
					await page.waitForFunction(() => document.querySelector("#transcript").childElementCount > 0, { timeout: 10000 });
					const after = await page.evaluate(() => ({ shown: !document.querySelector("#empty").hidden, loading: document.querySelector("#empty").classList.contains("loading") }));
					report.checks[`${tag} loading a session`] = { loading, after };
					if (!loading.shown || loading.text !== "Loading the conversation…" || loading.role !== "status" || after.shown || after.loading)
						throw new Error(`loading: ${JSON.stringify({ loading, after })}`);
				} finally {
					await say("slow off");
				}
			});
			await step("transcript", async () => {
				await tap("#sessionBtn");
				await tap(".sheet-panel .row", "api");
				await sleep(500);
				await shot("04-transcript");
			});
			await page.evaluate(() => {
				for (const d of document.querySelectorAll("#transcript details.tool")) d.open = true;
				document.querySelector("#scroller").scrollTop = 0;
			});
			await shot("05-tools-open-top");
			await page.evaluate(() => (document.querySelector("#scroller").scrollTop = 99999));
			await shot("06-tools-open-bottom");
			// Away from the end, an arrow at the top goes back to your previous message and one at the bottom to the end.
			await step("previous message and end", async () => {
				const state = () =>
					page.evaluate(() => {
						const sc = document.querySelector("#scroller");
						const user = document.querySelector("#transcript .msg.user");
						return {
							prev: !document.querySelector("#prevBtn").hidden,
							end: !document.querySelector("#jumpBtn").hidden,
							userTop: Math.round(user.getBoundingClientRect().top - sc.getBoundingClientRect().top),
							atEnd: sc.scrollHeight - sc.scrollTop - sc.clientHeight < 4,
						};
					});
				await page.evaluate(() => {
					const sc = document.querySelector("#scroller");
					sc.scrollTop = document.querySelector("#transcript .msg.user").offsetTop + 300;
				});
				await sleep(200);
				const away = await state();
				await shot("06a1-away-from-end");
				await page.tap("#prevBtn"); // fixed: tap() looks for an offsetParent
				await sleep(200);
				const back = await state();
				await shot("06a2-previous-message");
				await page.tap("#jumpBtn");
				await sleep(200);
				const end = await state();
				const gap = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-gap")));
				report.checks[`${tag} previous message and end`] = { away, back, end, gap };
				if (!away.prev || !away.end || back.prev || !back.end || !(Math.abs(back.userTop - gap) <= 2) || !end.atEnd || end.end)
					throw new Error(`previous message and end: ${JSON.stringify({ away, back, end })}`);
			});
			// An extension's long message is collapsed like pi's terminal shows it (source + two lines); a tap opens it.
			await step("extension message", async () => {
				const state = () =>
					page.evaluate(() => {
						const d = document.querySelector("#i-c1");
						return { tag: d.tagName, open: d.open, height: Math.round(d.getBoundingClientRect().height), short: document.querySelector("#i-c2").tagName };
					});
				await page.evaluate(() => document.querySelector("#i-c1").scrollIntoView({ block: "center" }));
				const collapsed = await state();
				await shot("06b-extension-message-collapsed");
				await tap("#i-c1 > summary");
				const expanded = await state();
				await page.evaluate(() => document.querySelector("#i-c1").scrollIntoView({ block: "center" }));
				await shot("06c-extension-message-expanded");
				report.checks[`${tag} extension message collapsed, then opened`] = { collapsed, expanded };
				if (collapsed.tag !== "DETAILS" || collapsed.open || collapsed.height > 110 || !expanded.open || expanded.height <= collapsed.height || collapsed.short !== "DIV")
					throw new Error(`extension message: ${JSON.stringify({ collapsed, expanded })}`);
				await tap("#i-c1 > summary");
			});
			// A long thinking stream: the collapsed row opens with a tap while it streams (it was replaced under the
			// finger every 80 ms), shows pi's words as they come, and stays open in the finished message.
			await step("thinking", async () => {
				const state = () =>
					page.evaluate(() => {
						const d = [...document.querySelectorAll("#transcript details.thinking")].at(-1);
						return { label: d.querySelector("summary").textContent, open: d.open, chars: d.querySelector(".md")?.textContent.length ?? 0 };
					});
				await say("think");
				await tap("#transcript details.thinking > summary", "Thinking");
				const opened = await state();
				await sleep(1000);
				const grew = await state();
				await shot("06d-thinking-live");
				await page.waitForFunction(() => [...document.querySelectorAll("#transcript details.thinking summary")].at(-1).textContent === "Thought", { timeout: 15000 });
				const done = await state();
				await shot("06e-thinking-done");
				report.checks[`${tag} thinking opened while it streams`] = { opened, grew, done };
				if (opened.label !== "Thinking" || !opened.open || !opened.chars || grew.chars <= opened.chars || !done.open || done.chars < grew.chars)
					throw new Error(`thinking: ${JSON.stringify({ opened, grew, done })}`);
				await page.evaluate(() => ([...document.querySelectorAll("#transcript details.thinking")].at(-1).open = false));
			});
			// A table wider and longer than the screen, scrolled both ways: its header stays.
			await step("wide table", async () => {
				await say("table");
				await page.waitForFunction(() => document.querySelector("#workBar").hidden, { timeout: 15000 });
				const table = await page.evaluate(async () => {
					const s = document.querySelector("#scroller");
					const t = [...document.querySelectorAll("#transcript .md table")].find((t) => t.rows.length > 40);
					const y = (e) => e.getBoundingClientRect().top - s.getBoundingClientRect().top;
					s.scrollTop += y(t) + 600;
					t.scrollLeft = 100;
					await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
					return { head: Math.round(y(t.tHead)), sideways: t.scrollLeft };
				});
				await shot("06f-wide-table");
				report.checks[`${tag} wide table`] = table;
				if (table.head !== 0 || table.sideways !== 100) throw new Error(`wide table: ${JSON.stringify(table)}`);
				await page.evaluate(() => (document.querySelector("#scroller").scrollTop = 99999));
			});
			await say("work");
			await shot("07-working");
			await say("ask");
			await shot("08-confirm");
			await step("answer", () => tap(".prompt .pact button", "Yes"));
			await say("pick");
			await shot("09-select");
			await step("pick", () => tap(".prompt .pact button"));
			await say("done");
			await step("menu", async () => {
				await tap("#menuBtn");
				await shot("10-menu");
				await tap('#sheetBody [role="switch"]');
				await page.waitForSelector('#sheetBody [role="switch"][aria-checked="false"]');
				await shot("10-menu-search-off");
				await tap('#sheetBody [role="switch"]');
				await page.waitForSelector('#sheetBody [role="switch"][aria-checked="true"]');
				await closeSheet();
			});
			// Contents where the browser doesn't close it on a tap outside (iOS before 18.3; a manual popover is the
			// same), and when its sheet closes under it.
			await step("contents without the browser's help", async () => {
				const open = () => page.evaluate(() => !!document.querySelector(".doc-toc[data-open]"));
				await tap(".tool-open");
				await page.evaluate(() => (document.querySelector(".doc-toc").popover = "manual"));
				await tap(".doc-actions .pill", "Contents");
				const opened = await open();
				await tap("#sheetTitle");
				const outside = await open();
				await tap(".doc-actions .pill", "Contents");
				await tap(".doc-actions .pill", "Contents");
				const toggled = await open();
				await tap(".doc-actions .pill", "Contents");
				await page.evaluate(() => document.querySelector(".sheet-close").click());
				await sleep(300);
				const closed = await open();
				report.checks[`${tag} contents without the browser's help`] = { opened, outside, toggled, closed };
				if (!opened || outside || toggled || closed) throw new Error(JSON.stringify({ opened, outside, toggled, closed }));
			});
			// A document pi wrote: Open on its row, the reader; pi edits it underneath (the text stays until you
			// ask for the latest), it is deleted; then the menu's list.
			await step("documents", async () => {
				const opens = await page.evaluate(() => [...document.querySelectorAll(".tool-open:not([hidden])")].map((b) => b.getAttribute("aria-label")));
				await page.evaluate(() => document.querySelector(".tool-open")?.scrollIntoView({ block: "center" }));
				await shot("10a1-document-row");
				await tap(".tool-open");
				const look = () =>
					page.evaluate(() => ({
						title: document.querySelector("#sheetTitle")?.textContent,
						sub: document.querySelector(".sheet-panel .subtitle")?.textContent,
						done: document.querySelectorAll(".doc-body .md-box.done").length,
						fresh: !!document.querySelector(".doc-fresh:not([hidden])"),
						note: document.querySelector(".doc-note:not([hidden])")?.textContent ?? "",
						top: document.querySelector(".doc-body")?.scrollTop,
						heard: document.querySelector(".sheet-panel .sr-only")?.textContent,
						// Where a line being read is on the screen: it may not move by itself.
						y: Math.round(document.querySelector(".doc-body table")?.getBoundingClientRect().y),
					}));
				await page.waitForSelector(CODE);
				await sleep(300);
				const first = await look();
				await shot("10a2-document");
				// Contents: a popover of the headings; a tap goes to one, and a last section too short to
				// reach the top still counts as where you are. Escape goes back to the text, not out of the sheet.
				const toc = () =>
					page.evaluate(() => ({
						rows: [...document.querySelectorAll(".doc-toc[data-open] .row")].map((r) => `${r.style.getPropertyValue("--depth")} ${r.textContent}`).join(),
						here: document.querySelector(".doc-toc[data-open] [aria-current]")?.textContent,
						focus: document.activeElement.textContent,
						expanded: document.querySelector(".doc-actions [aria-expanded]").getAttribute("aria-expanded"),
						open: !document.querySelector("#sheet").hidden,
					}));
				await tap(".doc-actions .pill", "Contents");
				const tocOpen = await toc();
				await shot("10a2b-document-contents");
				await tap(".doc-toc .row", "Progress");
				const tocWent = await toc();
				tocWent.seen = await page.evaluate(() => {
					const [h, b] = [document.activeElement, document.querySelector(".doc-body")].map((n) => n.getBoundingClientRect());
					return h.top >= b.top && h.bottom <= b.bottom;
				});
				await tap(".doc-actions .pill", "Contents");
				const tocAgain = await toc();
				await page.keyboard.press("Escape");
				const tocEscaped = await toc();
				// A tap outside closes it and nothing else; so does its own button.
				await tap(".doc-actions .pill", "Contents");
				await tap("#sheetTitle");
				const tocOutside = await toc();
				await tap(".doc-actions .pill", "Contents");
				await tap(".doc-actions .pill", "Contents");
				const tocToggled = await toc();
				await page.evaluate(() => (document.querySelector(".doc-body").scrollTop = 0));
				report.checks[`${tag} document contents`] = { tocOpen, tocWent, tocAgain, tocEscaped, tocOutside, tocToggled };
				if (
					tocOpen.rows !== "0 Round totals once,1 Steps to take,1 Progress" || tocOpen.expanded !== "true" || tocOpen.focus !== "Round totals once" ||
					tocWent.rows || tocWent.focus !== "Progress" || !tocWent.seen || tocWent.expanded !== "false" ||
					tocAgain.here !== "Progress" || tocAgain.focus !== "Progress" || tocEscaped.rows || !tocEscaped.open || tocEscaped.focus !== "Contents" ||
					tocOutside.rows || !tocOutside.open || tocToggled.rows || tocToggled.expanded !== "false"
				)
					throw new Error(`document contents: ${JSON.stringify(report.checks[`${tag} document contents`])}`);
				// The other actions: a popover from the ⋯ button, inside the screen.
				const menu = () =>
					page.evaluate(() => {
						const list = document.querySelector("#docActions[data-open]");
						const box = list?.getBoundingClientRect();
						return {
							rows: [...(list?.querySelectorAll(".row") ?? [])].map((r) => r.textContent).join(),
							inside: !!box && box.left >= 0 && box.right <= innerWidth && box.bottom <= document.querySelector(".doc-more").getBoundingClientRect().top,
							focus: document.activeElement.getAttribute("aria-label") ?? document.activeElement.textContent,
							sheet: !document.querySelector("#sheet").hidden,
						};
					});
				await tap(".doc-more");
				const actions = await menu();
				await shot("10a2c-document-actions");
				await page.keyboard.press("Escape");
				const escaped = await menu();
				report.checks[`${tag} document actions`] = { actions, escaped };
				if (!/^All files,(Copy to clipboard,)?Download file$/.test(actions.rows) || !actions.inside || actions.focus !== "All files" || escaped.rows || !escaped.sheet || escaped.focus !== "File actions")
					throw new Error(`document actions: ${JSON.stringify({ actions, escaped })}`);
				await page.evaluate(() => (document.querySelector(".doc-body").scrollTop = 260));
				const reading = await look();
				// pi edits the document while Contents is open: the list stays, and a heading chosen there lands
				// below "Show latest". Turning the phone closes Contents.
				await tap(".doc-actions .pill", "Contents");
				await say("doc");
				const changed = await look();
				const tocChanged = await toc();
				await tap(".doc-toc .row", "Steps");
				const tocUnder = await page.evaluate(() => Math.round(document.activeElement.getBoundingClientRect().top - document.querySelector(".doc-fresh").getBoundingClientRect().bottom));
				await tap(".doc-actions .pill", "Contents");
				await page.setViewport({ ...page.viewport(), height: 700 });
				await sleep(300);
				const tocTurned = await toc();
				await page.setViewport({ ...page.viewport(), height: 844 });
				await sleep(300);
				report.checks[`${tag} document contents, changed underneath`] = { tocChanged, tocUnder, tocTurned };
				if (tocChanged.rows !== tocOpen.rows || tocUnder !== 10 || tocTurned.rows || !tocTurned.open)
					throw new Error(`contents changed underneath: ${JSON.stringify({ tocChanged, tocUnder, tocTurned })}`);
				await page.evaluate(() => (document.querySelector(".doc-body").scrollTop = 260));
				await shot("10a3-document-updated");
				await tap(".doc-fresh");
				await page.waitForSelector(CODE);
				const latest = await look();
				await page.evaluate(() => (document.querySelector(".doc-body").scrollTop = 9999));
				await shot("10a4-document-end");
				const end = await look();
				await say("doc delete");
				await sleep(1200);
				const gone = await look();
				await tap(".doc-more");
				await tap("#docActions .row", "All files");
				await sleep(300);
				await shot("10a5-documents");
				const rows = await page.evaluate(() => [...document.querySelectorAll(".documents .row")].map((r) => [r.querySelector(".title").textContent, r.querySelector(".sub").textContent]));
				await closeSheet();
				await tap("#menuBtn");
				await tap(".sheet-panel .row", "Files");
				await tap(".documents .row", "first-look.md");
				await sleep(300);
				const deleted = await look();
				await shot("10a6-document-deleted");
				await closeSheet();
				report.checks[`${tag} documents`] = { opens, first, reading, changed, latest, end, gone, rows, deleted };
				if (
					opens.join() !== ["docs/plans/rounding.md", "src/report.ts", "notes/run.log", "web/report.html", "Makefile", "notes/empty.txt"].map((path) => `Open ${path}`).join() || first.title !== "rounding.md" || first.done !== 1 || first.fresh || first.note ||
					changed.y !== reading.y || changed.heard !== "File updated" || Math.abs(gone.y - end.y) > 1 || !changed.fresh || changed.done !== 1 || changed.top !== 260 || latest.fresh || latest.done !== 2 || latest.top !== 260 || gone.fresh || gone.done !== 2 || !gone.note.includes("stays here") ||
					rows.map((r) => r[0]).join() !== "rounding.md,CHANGELOG.md,empty.txt,Makefile,report.html,run.log,report.ts,first-look.md" || !rows[0][1].startsWith("Deleted") || !deleted.note.startsWith("Deleted")
				)
					throw new Error(`documents: ${JSON.stringify(report.checks[`${tag} documents`])}`);
			});
			// Files that aren't Markdown, as they are: source code scrolls sideways, a log wraps. Neither has Contents.
			await step("source and text files", async () => {
				const files = {};
				for (const [path, name] of [["src/report.ts", "10a7-source"], ["notes/run.log", "10a8-text"], ["web/report.html", ""], ["Makefile", ""], ["notes/empty.txt", "10a9-empty"]]) {
					await page.evaluate((p) => [...document.querySelectorAll(".tool-open")].find((b) => b.getAttribute("aria-label") === `Open ${p}`).click(), path);
					await page.waitForSelector(["notes/run.log", "notes/empty.txt"].includes(path) ? ".doc-body > *" : CODE);
					await page.evaluate(() => (document.querySelector(".doc-body").scrollTop = document.querySelector(".doc-text")?.classList.contains("wrap") ? 9999 : 0));
					await sleep(300);
					if (name) await shot(name);
					files[path] = await page.evaluate(() => {
						const body = document.querySelector(".doc-body");
						return { sideways: body.scrollWidth > body.clientWidth, page: document.documentElement.scrollWidth > innerWidth, bar: [...document.querySelectorAll(".doc-actions .pill")].filter((b) => b.offsetWidth).map((b) => b.getAttribute("aria-label") ?? b.textContent).join(), text: body.textContent.trim().slice(0, 40) };
					});
					await closeSheet();
				}
				report.checks[`${tag} source and text files`] = files;
				const list = Object.entries(files);
				if (
					!files["src/report.ts"].sideways || files["notes/run.log"].sideways || list.some(([, f]) => f.page || f.bar !== "File actions") ||
					!files["web/report.html"].text.startsWith("<!doctype html>") || files["notes/empty.txt"].text !== "This file is empty."
				)
					throw new Error(`source and text files: ${JSON.stringify(files)}`);
			});
			// The list of files by type and searched, as the session list.
			await step("files sorted and searched", async () => {
				const list = () =>
					page.evaluate(() => ({
						rows: [...document.querySelectorAll(".documents .row .title")].map((e) => e.textContent).join(),
						sections: [...document.querySelectorAll(".documents .section")].map((e) => e.firstChild.textContent.trim()).join(),
						heard: document.querySelector(".sheet-controls [role=status]").textContent,
						top: Math.round(document.querySelector(".sheet-panel").getBoundingClientRect().top),
					}));
				try {
					await tap("#menuBtn");
					await tap(".sheet-panel .row", "Files");
					await tap(".sheet-panel .seg button", "Type");
					await shot("10a10-documents-type");
					const byType = await list();
					await tap(".sheet-search input");
					await page.keyboard.type("report");
					await shot("10a11-documents-search");
					const found = await list();
					await page.keyboard.type(" plan");
					await shot("10a12-documents-no-match");
					const none = await list();
					report.checks[`${tag} files sorted and searched`] = { byType, found, none };
					if (byType.sections !== "Markdown,Code,Text" || found.rows !== "report.html,report.ts" || found.heard !== "2 files" || none.rows || none.heard !== "No file matches" || found.top !== byType.top || none.top !== byType.top)
						throw new Error(JSON.stringify({ byType, found, none }));
				} finally {
					await closeSheet();
					await page.evaluate(() => localStorage.removeItem("pilark-document-sort"));
				}
			});
			// Compaction from the menu: while pi summarises, the header, the work bar and a still line at the end
			// say so; when it's done the transcript draws the line where the kept messages start, dims what's
			// above it and shows the line green for a moment. pi compacting by itself, and failing, read the same.
			await step("compaction", async () => {
				const state = () =>
					page.evaluate(() => ({
						sub: document.querySelector("#sessionSub").textContent,
						work: document.querySelector("#workBar").hidden ? "" : document.querySelector("#workText").textContent,
						stop: !document.querySelector("#workBar").hidden && getComputedStyle(document.querySelector("#stopBtn")).display !== "none",
						pending: !!document.querySelector("#compactingRow"),
						marks: [...document.querySelectorAll("#transcript .compact-mark")].map((m) => m.querySelector(".compact-rule").textContent),
						fresh: !!document.querySelector("#transcript .compact-mark.fresh"),
						old: document.querySelectorAll("#transcript .old").length,
						after: document.querySelectorAll("#transcript .compact-mark ~ :not(.old)").length,
						toasts: [...document.querySelectorAll(".toast")].map((t) => t.textContent),
					}));
				await tap("#menuBtn");
				await tap(".sheet-panel .row", "Compact context");
				await sleep(500);
				const running = await state();
				await page.evaluate(() => (document.querySelector("#scroller").scrollTop = 99999));
				await shot("10b-compacting");
				await page.waitForFunction(() => !!document.querySelector("#transcript .compact-mark.fresh"), { timeout: 6000 });
				const done = await state();
				await shot("10c-compacted");
				done.lineInView = await page.evaluate(() => {
					const r = document.querySelector("#transcript .compact-mark .compact-rule").getBoundingClientRect();
					const v = document.querySelector("#scroller").getBoundingClientRect();
					return r.top >= v.top && r.bottom <= v.bottom;
				});
				// Into the second message, so both arrows show when pi renews the session.
				await page.evaluate(() => (document.querySelector("#scroller").scrollTop = [...document.querySelectorAll("#transcript .msg.user")].at(-1).offsetTop + 300));
				await shot("10d-compacted-history");
				await say("compact fail");
				const auto = await state();
				await sleep(3000);
				const failed = await state();
				await shot("10e-compact-failed");
				await say("uncompact");
				report.checks[`${tag} compaction`] = { running, done, auto, failed };
				if (!running.sub.startsWith("Compacting context") || !running.work.startsWith("Compacting context") || running.stop || !running.pending)
					throw new Error(`compacting: ${JSON.stringify(running)}`);
				if (done.pending || done.marks.length !== 1 || !done.marks[0].startsWith("Context compacted") || !done.fresh || !done.old || !done.after || !done.lineInView || !done.toasts.some((t) => t.includes("was 182k tokens")))
					throw new Error(`compacted: ${JSON.stringify(done)}`);
				if (!auto.sub.startsWith("Compacting context") || !auto.pending || failed.pending || failed.sub.startsWith("Compacting") || !failed.toasts.some((t) => t.includes("Compaction failed")))
					throw new Error(`compaction failed: ${JSON.stringify({ auto, failed })}`);
			});
			const openPicker = async () => {
				// Below 300 px the header has no model chip; the menu's Model row opens the same sheet.
				if (width <= 300) {
					await tap("#menuBtn");
					await tap(".sheet-panel .row", "Model");
				} else await tap("#modelBtn");
				await sleep(300);
			};
			await step("models", async () => {
				if (width <= 300) {
					await tap("#menuBtn");
					await shot("11-menu-model");
					await closeSheet();
				}
				await openPicker();
				await shot("11-models");
				await tap(".sheet-panel .row-more");
				await shot("11b-models-default");
				await tap(".sheet-panel .row-more");
				await closeSheet();
			});
			await step("closed sessions", async () => {
				const says = (words) => page.waitForFunction((w) => document.querySelector(".sheet-state")?.textContent.includes(w), { timeout: 10000 }, words);
				const open = async () => {
					await closeSheet();
					await tap("#sessionBtn");
					await tap(".sheet-panel .btn", "Resume");
				};
				try {
					await say("closed");
					await say("closed slow");
					await open();
					await says("Looking for closed sessions…");
					await shot("12e-closed-loading");
					await say("closed go");
					await page.waitForFunction(() => document.querySelectorAll("#closedList .row").length > 4, { timeout: 10000 });
					await shot("12f-closed");
					const sheet = await page.evaluate(() => ({ focus: document.activeElement?.id, rows: [...document.querySelectorAll("#closedList .row")].map((r) => [...r.querySelectorAll(".title, .last")].map((e) => e.textContent).join(": ")) }));
					report.checks[`${tag} closed sessions`] = sheet;
					if (sheet.focus !== "sheetTitle" || sheet.rows.join() !== "Rounding,web,Importer: Its folder is gone,infra,Release notes,api") throw new Error(`closed sessions: ${JSON.stringify(sheet)}`);
					await say("closed many");
					await open();
					await page.waitForFunction(() => document.querySelectorAll("#closedList .row").length === 100, { timeout: 10000 });
					await page.evaluate(() => (document.querySelector("#closedList").scrollTop = 1e6));
					await shot("12g-closed-many-end");
					await tap(".sheet-search input");
					await page.keyboard.type("release march");
					await shot("12h-closed-search");
					await page.$eval(".sheet-search input", (e) => (e.value = ""));
					await page.keyboard.type("there is nothing");
					await shot("12i-closed-no-match");
					await say("closed none");
					await open();
					await says("No closed sessions on");
					await shot("12j-closed-none");
					await say("closed fails");
					await open();
					await says("try again");
					await shot("12k-closed-error");
					await say("closed");
					await open();
					await page.waitForFunction(() => document.querySelectorAll("#closedList .row").length > 4, { timeout: 10000 });
					await tap("#closedList .row", "infra");
					await page.waitForFunction(() => document.querySelector(".sheet-panel").textContent.includes("Trust this folder?"), { timeout: 10000 });
					await shot("12l-closed-trust");
					await tap(".sheet-panel .btn", "Back");
					await say("closed slow");
					await tap("#closedList .row", "Release notes");
					await shot("12m-closed-starting");
					const waits = await page.evaluate(() => ({ starting: document.querySelector("#closedList .going")?.closest(".row").querySelector(".title").textContent, free: [...document.querySelectorAll("#closedList .row:enabled")].length }));
					report.checks[`${tag} a closed session that starts`] = waits;
					if (waits.starting !== "Release notes" || waits.free !== 1) throw new Error(`a closed session that starts: ${JSON.stringify(waits)}`);
					// Its first start fails, so no session joins the later pictures.
					await say("closed go");
					await page.waitForFunction(() => !document.querySelector("#closedList .going"), { timeout: 10000 });
					await page.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()));
				} finally {
					await closeSheet();
					await say("closed");
				}
			});
			await step("new-session", async () => {
				await tap("#sessionBtn");
				await tap(".sheet-panel .btn", "New session");
				// Focusing the folder would bring up the keyboard over the sheet.
				const focused = await page.evaluate(() => document.activeElement?.id);
				if (focused !== "sheetTitle") throw new Error(`New session opened with the focus on ${focused || "something else"}, not its title`);
				await shot("12-new-session");
				await closeSheet();
				await openPicker();
				await tap(".sheet-panel .row-more");
				await closeSheet();
				await tap("#sessionBtn");
				await tap(".sheet-panel .btn", "New session");
				await shot("12b-new-session-default");
				await page.evaluate(() => {
					const folder = document.querySelector(".sheet-panel input");
					folder.value = "/home/you/new-clone";
					folder.dispatchEvent(new Event("input", { bubbles: true }));
				});
				await tap(".sheet-panel .btn.primary", "Start pi");
				await page.waitForFunction(() => document.querySelector(".sheet-panel").textContent.includes("Trust this folder?"));
				await shot("12c-new-session-trust");
				await tap(".sheet-panel .row", "Trust once");
				await shot("12d-new-session-starting");
				await page.waitForFunction(() => document.querySelector("#sessionName")?.textContent === "new-clone", { timeout: 10000 });
				await openPicker();
				await tap(".sheet-panel .row-more");
				await closeSheet();
			});
		}

		if (flow === "messages") {
			await ready();
			await openApi();
			await step("slash", async () => {
				await page.type("#input", "/");
				await sleep(400);
				await shot("13-slash");
				await page.evaluate(() => {
					const i = document.querySelector("#input");
					i.value = "";
					i.dispatchEvent(new Event("input"));
					i.blur();
				});
			});
			// An attached image: its remove button is whole (not cut by the strip) and a 44 px target.
			await step("attachment", async () => {
				await page.evaluate(async () => {
					const c = document.createElement("canvas");
					c.width = 320;
					c.height = 480;
					const g = c.getContext("2d");
					g.fillStyle = "#2459d6";
					g.fillRect(0, 0, 320, 480);
					g.fillStyle = "#e9effd";
					for (let y = 40; y < 440; y += 48) g.fillRect(24, y, 272, 28);
					const blob = await new Promise((r) => c.toBlob(r, "image/png"));
					const dt = new DataTransfer();
					dt.items.add(new File([blob], "screen.png", { type: "image/png" }));
					const input = document.querySelector("#fileInput");
					input.files = dt.files;
					input.dispatchEvent(new Event("change"));
				});
				await page.waitForFunction(() => document.querySelector("#attachments .att-x"), { timeout: 5000 });
				await shot("13b-attachment");
				const x = await page.evaluate(() => {
					const strip = document.querySelector("#attachments").getBoundingClientRect();
					const face = document.querySelector("#attachments .att-x-face").getBoundingClientRect();
					const hit = document.querySelector("#attachments .att-x").getBoundingClientRect();
					return { faceInside: face.top >= strip.top && face.right <= strip.right && face.left >= strip.left, target: [Math.round(hit.width), Math.round(hit.height)] };
				});
				report.checks[`${tag} attachment remove button`] = x;
				if (!x.faceInside || x.target[0] < 44 || x.target[1] < 44) throw new Error(`remove button: ${JSON.stringify(x)}`);
				await tap("#attachments .att-x");
				if (!(await page.evaluate(() => document.querySelector("#attachments").hidden))) throw new Error("the image wasn't removed");
			});
			// A file that isn't an image: a chip as tall as a thumbnail, its name and size, and the same remove button.
			// One over 10 MB is refused with a toast and never attached.
			await step("file attachment", async () => {
				await page.evaluate(() => {
					const dt = new DataTransfer();
					dt.items.add(new File(["%PDF-1.4 ".repeat(30000)], "quarterly-report-final-v2.pdf", { type: "application/pdf" }));
					dt.items.add(new File([new Uint8Array(10 * 1024 * 1024 + 1)], "huge-dump.bin", { type: "application/octet-stream" }));
					const input = document.querySelector("#fileInput");
					input.files = dt.files;
					input.dispatchEvent(new Event("change"));
				});
				await page.waitForFunction(() => document.querySelector("#attachments .file-chip"), { timeout: 5000 });
				await shot("13b-attachment-file");
				const f = await page.evaluate(() => {
					const chip = document.querySelector("#attachments .file-chip").getBoundingClientRect();
					const hit = document.querySelector("#attachments .att-x").getBoundingClientRect();
					return {
						count: document.querySelectorAll("#attachments .att").length,
						height: Math.round(chip.height),
						label: document.querySelector("#attachments .att-x").getAttribute("aria-label"),
						target: [Math.round(hit.width), Math.round(hit.height)],
						refused: [...document.querySelectorAll(".toast")].some((t) => /huge-dump\.bin is larger than 10 MB/.test(t.textContent)),
					};
				});
				report.checks[`${tag} file attachment`] = f;
				if (f.count !== 1 || f.height !== 64 || f.target[0] < 44 || f.label !== "Remove quarterly-report-final-v2.pdf" || !f.refused) throw new Error(`file attachment: ${JSON.stringify(f)}`);
				await tap("#attachments .att-x");
				if (!(await page.evaluate(() => document.querySelector("#attachments").hidden))) throw new Error("the file wasn't removed");
				await page.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()));
			});
			// The composer's last button: voice mode while empty, Send once there's text, never both.
			await step("voice or send", async () => {
				const buttons = () => page.evaluate(() => ({ voice: !document.querySelector("#voiceBtn").hidden, send: !document.querySelector("#sendBtn").hidden, header: !!document.querySelector("#top #voiceBtn") }));
				const empty = await buttons();
				await shot("13c-composer-voice");
				await page.type("#input", "Open the PR");
				const typed = await buttons();
				await page.evaluate(() => document.querySelector("#input").blur());
				await shot("13d-composer-send");
				await page.evaluate(() => {
					const i = document.querySelector("#input");
					i.value = "";
					i.dispatchEvent(new Event("input"));
				});
				const cleared = await buttons();
				report.checks[`${tag} voice or send`] = { empty, typed, cleared };
				if (!empty.voice || empty.send || typed.voice || !typed.send || !cleared.voice || cleared.send || empty.header) throw new Error(`voice/send: ${JSON.stringify({ empty, typed, cleared })}`);
			});
			// Sending with an attachment (the fixture takes 1.5 s): Send is a spinner labelled "Sending…", and the text
			// and attachments hold still until pi has them; then the composer clears.
			await step("sending", async () => {
				await page.evaluate(() => {
					const dt = new DataTransfer();
					dt.items.add(new File(["a,b\n1,2\n".repeat(20000)], "measurements.csv", { type: "text/csv" }));
					const input = document.querySelector("#fileInput");
					input.files = dt.files;
					input.dispatchEvent(new Event("change"));
				});
				await page.waitForFunction(() => document.querySelector("#attachments .file-chip"), { timeout: 5000 });
				await page.type("#input", "Plot these");
				await page.evaluate(() => document.querySelector("#input").blur());
				await tap("#sendBtn");
				const during = await page.evaluate(() => {
					const b = document.querySelector("#sendBtn");
					return {
						label: b.getAttribute("aria-label"),
						spinner: b.classList.contains("sending") && getComputedStyle(b, "::after").animationName === "spin",
						disabled: b.disabled,
						readOnly: document.querySelector("#input").readOnly,
						removeOff: document.querySelector("#attachments .att-x").disabled,
						attachOff: document.querySelector("#attachBtn").disabled,
						micOff: document.querySelector("#micBtn").disabled,
					};
				});
				await shot("13d2-composer-sending");
				await page.waitForFunction(() => !document.querySelector("#sendBtn").classList.contains("sending"), { timeout: 5000 });
				const after = await page.evaluate(() => ({
					label: document.querySelector("#sendBtn").getAttribute("aria-label"),
					text: document.querySelector("#input").value,
					readOnly: document.querySelector("#input").readOnly,
					attachments: document.querySelector("#attachments").hidden,
					attachOn: !document.querySelector("#attachBtn").disabled,
				}));
				// A failed send keeps the text and the attachments, and the composer works again.
				await page.evaluate(() => {
					const dt = new DataTransfer();
					dt.items.add(new File(["x,y\n"], "fail.csv", { type: "text/csv" }));
					const input = document.querySelector("#fileInput");
					input.files = dt.files;
					input.dispatchEvent(new Event("change"));
				});
				await page.waitForFunction(() => document.querySelector("#attachments .file-chip"), { timeout: 5000 });
				await page.type("#input", "Try again");
				await page.evaluate(() => document.querySelector("#input").blur());
				await tap("#sendBtn");
				await page.waitForFunction(() => !document.querySelector("#sendBtn").classList.contains("sending"), { timeout: 5000 });
				const failed = await page.evaluate(() => ({
					text: document.querySelector("#input").value,
					files: document.querySelectorAll("#attachments .att").length,
					readOnly: document.querySelector("#input").readOnly,
					removeOn: !document.querySelector("#attachments .att-x").disabled,
					micOn: !document.querySelector("#micBtn").disabled,
					toast: [...document.querySelectorAll(".toast")].some((t) => /couldn't save fail\.csv/.test(t.textContent)),
				}));
				await page.evaluate(() => {
					const i = document.querySelector("#input");
					i.value = "";
					i.dispatchEvent(new Event("input"));
				});
				await tap("#attachments .att-x");
				// Send tapped while a picked file is still being read: it waits, and the file goes with the message.
				await page.type("#input", "And this one");
				await page.evaluate(() => {
					const dt = new DataTransfer();
					dt.items.add(new File([new Uint8Array(6 * 1024 * 1024)], "late.bin", { type: "application/octet-stream" }));
					const input = document.querySelector("#fileInput");
					input.files = dt.files;
					input.dispatchEvent(new Event("change"));
					document.querySelector("#sendBtn").click();
				});
				await page.waitForFunction(() => !document.querySelector("#sendBtn").classList.contains("sending") && document.querySelector("#attachments").hidden, { timeout: 8000 });
				const late = await page
					.waitForFunction(() => [...document.querySelectorAll("#transcript .msg.user")].some((m) => m.textContent.includes("And this one") && m.textContent.includes("late.bin")), { timeout: 3000 })
					.then(
						() => true,
						() => page.evaluate(() => [...document.querySelectorAll("#transcript .msg.user")].slice(-2).map((m) => m.textContent.slice(0, 120))),
					);
				report.checks[`${tag} sending`] = { during, after, failed, late };
				if (late !== true) throw new Error(`a file still being read when Send was tapped didn't go with the message: ${JSON.stringify(late)}`);
				if (failed.text !== "Try again" || failed.files !== 1 || failed.readOnly || !failed.removeOn || !failed.micOn || !failed.toast) throw new Error(`failed send: ${JSON.stringify(failed)}`);
				if (during.label !== "Sending…" || !during.spinner || !during.disabled || !during.readOnly || !during.removeOff || !during.attachOff || !during.micOff) throw new Error(`while sending: ${JSON.stringify(during)}`);
				if (after.label !== "Send" || after.text || after.readOnly || !after.attachments || !after.attachOn) throw new Error(`after sending: ${JSON.stringify(after)}`);
				await page.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()));
			});
			// The on-screen keyboard, as iOS reports it: the visual viewport shrinks, the layout viewport doesn't,
			// and the bottom safe-area inset stays (34 px, emulated where Chrome can). The composer must sit on it.
			await step("keyboard", async () => {
				const insets = await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 47, bottom: 34 } }).then(() => true, () => false);
				const KB = 336;
				const measure = () =>
					page.evaluate((kb) => {
						const box = document.querySelector(".compose-box").getBoundingClientRect();
						return { gap: Math.round(innerHeight - kb - box.bottom), header: Math.round(document.querySelector("#top").getBoundingClientRect().top), scrollY };
					}, KB);
				const closed = await page.evaluate(() => Math.round(innerHeight - document.querySelector(".compose-box").getBoundingClientRect().bottom));
				await page.evaluate((kb) => {
					document.querySelector("#input").focus();
					const h = innerHeight - kb;
					Object.defineProperty(visualViewport, "height", { configurable: true, get: () => h });
					visualViewport.dispatchEvent(new Event("resize"));
					// A stand-in keyboard, only for the picture.
					const k = document.createElement("div");
					k.id = "fakeKeyboard";
					k.setAttribute("aria-hidden", "true");
					k.style.cssText = `position:fixed;left:0;right:0;bottom:0;height:${kb}px;z-index:99;background:${matchMedia("(prefers-color-scheme: dark)").matches ? "#2c2c2e" : "#d1d3d9"}`;
					document.body.appendChild(k);
				}, KB);
				await sleep(200);
				const open = await measure();
				await shot("13e-keyboard");
				report.checks[`${tag} composer on the keyboard`] = { safeAreaEmulated: insets, closedGapToScreenEdge: closed, open };
				if (open.gap < 0 || open.gap > 8 || open.header !== 0) throw new Error(`keyboard: ${JSON.stringify(open)}`);
				// A swipe down on the transcript puts the keyboard away, without its Done button.
				const sb = await (await page.$("#scroller")).boundingBox();
				await page.evaluate(() => {
					const scroller = document.querySelector("#scroller");
					scroller.addEventListener("scrollend", () => (scroller.dataset.rests = ""), { once: true });
				});
				await page.touchscreen.touchStart(sb.x + sb.width / 2, sb.y + 80);
				await page.touchscreen.touchMove(sb.x + sb.width / 2, sb.y + 140);
				await page.touchscreen.touchEnd();
				await sleep(200);
				const swiped = await page.evaluate(() => ({ focused: document.activeElement?.id === "input", kb: document.documentElement.classList.contains("kb") }));
				report.checks[`${tag} swipe down puts the keyboard away`] = swiped;
				if (swiped.focused || swiped.kb) throw new Error(`swipe down: ${JSON.stringify(swiped)}`);
				// The transcript glides on after the swipe. Until it rests, Chrome takes a tap anywhere on the page to stop it, not as a click.
				await page.waitForSelector("#scroller[data-rests]", { timeout: 5000 });
				// A focus from code (after a dictation) with pi's question card on screen: the composer still sits on the keyboard.
				await tap("#sessionBtn");
				await tap(".sheet-panel .row", "infra");
				await sleep(500);
				await page.evaluate(() => {
					document.querySelector("#input").focus({ preventScroll: true });
					visualViewport.dispatchEvent(new Event("resize"));
				});
				await sleep(200);
				const asked = await measure();
				await shot("13f-keyboard-question");
				report.checks[`${tag} composer on the keyboard with a question`] = asked;
				if (asked.gap < 0 || asked.gap > 8 || asked.header !== 0) throw new Error(`keyboard with a question: ${JSON.stringify(asked)}`);
				await page.evaluate(() => {
					document.querySelector("#fakeKeyboard").remove();
					delete visualViewport.height;
					document.querySelector("#input").blur();
					visualViewport.dispatchEvent(new Event("resize"));
				});
				await sleep(150);
				if (await page.evaluate(() => document.documentElement.classList.contains("kb"))) throw new Error("keyboard stayed open");
				if (insets) await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: {} }).catch(() => {});
				await tap("#sessionBtn");
				await tap(".sheet-panel .row", "api");
				await sleep(400);
			});
			// Keyboard: the focus ring is visible, and whole inside a sheet's grouped rows.
			await step("keyboard", async () => {
				await page.keyboard.press("Tab");
				await page.keyboard.press("Tab");
				await shot("14-focus");
				await page.focus("#menuBtn");
				await page.keyboard.press("Enter");
				await sleep(400);
				await page.keyboard.press("Tab");
				report.checks[`${tag} focus ring in a sheet`] = await page.evaluate(() => {
					const a = document.activeElement;
					const s = getComputedStyle(a);
					return { focusVisible: a.matches(":focus-visible"), outline: `${s.outlineStyle} ${s.outlineWidth} offset ${s.outlineOffset}` };
				});
				await shot("15-focus-in-sheet");
				await page.keyboard.press("Escape");
			});
			// Text selected in pi's reply gets a Cite pill under it; Cite quotes it at the end of the message box.
			// Your own message's sheet cites it too. A reload under the pill takes it away.
			await step("cite", async () => {
				await tap("#sessionBtn");
				await tap(".sheet-panel .row", "api");
				await sleep(500);
				// The selection a finger leaves (the phone draws its own Copy menu above it, not in screenshots).
				const select = () =>
					page.evaluate(() => {
						const p = document.querySelector("#i-a3 .md p");
						p.scrollIntoView({ block: "center" });
						const r = document.createRange();
						r.selectNodeContents(p);
						getSelection().removeAllRanges();
						getSelection().addRange(r);
						return p.textContent;
					});
				const picked = await select();
				await sleep(300);
				const pill = await page.evaluate(() => {
					const b = document.querySelector("#citeBtn");
					const r = b.getBoundingClientRect();
					const end = [...getSelection().getRangeAt(0).getClientRects()].at(-1);
					const view = document.querySelector("#scroller").getBoundingClientRect();
					return { shown: !b.hidden, height: r.height, below: r.top >= end.bottom, inView: r.top >= view.top && r.bottom <= view.bottom && r.left >= 0 && r.right <= innerWidth };
				});
				await shot("15a1-cite-selection");
				// A real tap (the harness's tap() looks for an offsetParent, which a fixed pill hasn't): a touch on it
				// may clear the selection before the click, and Cite still quotes what was selected.
				await page.tap("#citeBtn");
				await sleep(350);
				const cited = await page.evaluate(() => ({ value: document.querySelector("#input").value, focused: document.activeElement?.id, pill: !document.querySelector("#citeBtn").hidden }));
				await shot("15a2-cited");
				await tap("#i-u1 .utext");
				await tap(".sheet-panel .row", "Cite");
				const own = await page.evaluate(() => ({ value: document.querySelector("#input").value, sheet: !document.querySelector("#sheet").hidden }));
				await shot("15a3-cited-your-message");
				// A selection at the bottom of the view: the pill goes above it, clear of the down arrow.
				const low = await page.evaluate(async () => {
					const p = document.querySelector("#i-a3 .md p");
					p.scrollIntoView({ block: "end" });
					const r = document.createRange();
					r.selectNodeContents(p);
					getSelection().removeAllRanges();
					getSelection().addRange(r);
					await new Promise((ok) => setTimeout(ok, 400));
					const b = document.querySelector("#citeBtn").getBoundingClientRect();
					const j = document.querySelector("#jumpBtn");
					const a = j.getBoundingClientRect();
					const view = document.querySelector("#scroller").getBoundingClientRect();
					const overlap = !j.hidden && b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top;
					return { shown: !document.querySelector("#citeBtn").hidden, above: b.bottom <= r.getClientRects()[0].top, arrow: !j.hidden, overlap, inView: b.top >= view.top && b.bottom <= view.bottom };
				});
				await shot("15a4-cite-above");
				// Scrolled away from the selection: the pill goes; back, and it returns.
				const away = await page.evaluate(async () => {
					const sc = document.querySelector("#scroller");
					const was = sc.scrollTop;
					sc.scrollTop = 0;
					await new Promise((ok) => setTimeout(ok, 300));
					const gone = document.querySelector("#citeBtn").hidden;
					sc.scrollTop = was;
					await new Promise((ok) => setTimeout(ok, 300));
					return { gone, back: !document.querySelector("#citeBtn").hidden };
				});
				// With a draft open the message box is under it: Cite says what to do instead of quoting.
				const draft = await page.evaluate(async () => {
					const open = window.PiDraft.open;
					window.PiDraft.open = () => true;
					const before = document.querySelector("#input").value;
					document.querySelector("#citeBtn").click();
					await new Promise((ok) => setTimeout(ok, 300));
					window.PiDraft.open = open;
					return { toast: [...document.querySelectorAll(".toast")].at(-1)?.textContent || "", same: document.querySelector("#input").value === before };
				});
				await shot("15a5-cite-with-draft");
				// The transcript reloads (a /tree, a resync) while the pill is up: it goes with the selection.
				await select();
				await sleep(300);
				await page.evaluate(() => window.Pilark.loadCurrent());
				await sleep(800);
				const reloaded = await page.evaluate(() => !document.querySelector("#citeBtn").hidden);
				await page.evaluate(() => {
					const t = document.querySelector("#input");
					t.value = "";
					t.dispatchEvent(new Event("input"));
					t.blur();
				});
				report.checks[`${tag} cite`] = { pill, cited, own, low, away, draft, reloaded };
				const quote = `> ${picked.replace(/\n/g, "\n> ")}\n\n`;
				if (!pill.shown || pill.height < 44 || !pill.below || !pill.inView) throw new Error(`cite pill: ${JSON.stringify(pill)}`);
				if (cited.value !== quote || cited.focused !== "input" || cited.pill) throw new Error(`cited: ${JSON.stringify(cited)}`);
				if (!own.value.startsWith(`${quote}> The totals in the monthly report are wrong.`) || own.sheet) throw new Error(`cite your message: ${JSON.stringify(own)}`);
				if (!low.shown || !low.above || low.overlap || !low.inView) throw new Error(`cite pill at the bottom: ${JSON.stringify(low)}`);
				if (!away.gone || !away.back) throw new Error(`cite pill scrolled away: ${JSON.stringify(away)}`);
				if (!draft.toast.includes("Send the draft") || !draft.same) throw new Error(`cite with a draft: ${JSON.stringify(draft)}`);
				if (reloaded) throw new Error("the cite pill outlived a reload");
			});
			// Text selected in a document: the button is over the sheet. Cite closes that, and the quote names the file.
			await step("cite from a document", async () => {
				await tap(".tool-open");
				await page.waitForSelector(CODE);
				await pickInDocument();
				await shot("15a6-cite-document");
				await tap(".doc-read .cite-btn");
				await shot("15a7-cited-document");
				await cited();
				if (await page.evaluate(() => !document.querySelector("#sheet").hidden)) throw new Error("the document is still over the quote");
			});
			// Your message opens Redo from here, Edit and redo, Cite, Copy; an edit is sent from where the message was.
			await step("redo", async () => {
				await tap("#sessionBtn");
				await tap(".sheet-panel .row", "api");
				await sleep(500);
				await tap("#i-u1 .utext");
				await shot("15b-message-actions");
				await tap(".sheet-panel .row", "Edit and redo");
				const focused = await page.evaluate(() => document.activeElement?.tagName);
				await shot("15c-edit-and-redo");
				// The message's image and file are in the sheet's strip; remove the image.
				const strip = await page.evaluate(() => [...document.querySelectorAll(".sheet-panel .edit-atts .att-x")].map((x) => x.getAttribute("aria-label")));
				await tap(".sheet-panel .edit-atts .att-x[aria-label='Remove image']");
				await shot("15c2-image-removed");
				await page.evaluate(() => {
					const t = document.querySelector(".sheet-panel textarea");
					t.value = "The totals in the monthly report are wrong. Fix them and add a test.";
					t.dispatchEvent(new Event("input"));
				});
				await tap(".sheet-panel .btn.primary");
				const going = await page.evaluate(() => document.querySelector(".sheet-panel .btn.primary")?.textContent);
				await shot("15d-going-back");
				await sleep(1800);
				const after = await page.evaluate(() => ({
					sheet: !document.querySelector("#sheet").hidden,
					users: [...document.querySelectorAll("#transcript .msg.user")].map((m) => m.textContent),
					thumbs: document.querySelectorAll("#transcript .msg.user .thumb").length,
				}));
				await shot("15e-redone");
				report.checks[`${tag} edit and redo`] = { focused, going, strip, ...after };
				if (strip.join() !== "Remove monthly-report.pdf,Remove image" || after.thumbs !== 0 || !after.users[0]?.includes("monthly-report.pdf")) throw new Error(`edit's attachments: ${JSON.stringify({ strip, ...after })}`);
				if (focused !== "TEXTAREA" || going !== " Going back…" || after.sheet || after.users.length !== 1 || !after.users[0].includes("add a test"))
					throw new Error(`edit and redo: ${JSON.stringify({ focused, ...after })}`);
				// Words removed: a message of only its file, opened from the ⋯ after it (no Copy: nothing to copy).
				await tap("#transcript .msg.user .utext");
				await tap(".sheet-panel .row", "Edit and redo");
				await page.evaluate(() => {
					const t = document.querySelector(".sheet-panel textarea");
					t.value = "";
					t.dispatchEvent(new Event("input"));
				});
				await tap(".sheet-panel .btn.primary");
				await sleep(2000);
				await shot("15f-attachments-only");
				await tap("#transcript .msg.user .umore");
				const only = await page.evaluate(() => ({
					subtitle: document.querySelector(".sheet-panel .subtitle")?.textContent,
					rows: [...document.querySelectorAll(".sheet-panel .row .title")].map((t) => t.textContent),
				}));
				await shot("15g-attachments-only-sheet");
				await closeSheet();
				report.checks[`${tag} a message of only attachments`] = only;
				if (only.subtitle !== "monthly-report.pdf" || only.rows.join() !== "Redo from here,Edit and redo")
					throw new Error(`attachments only: ${JSON.stringify(only)}`);
				// The sheet stays true while open: pi starts a new session under it, and the message is gone.
				await tap("#transcript .msg.user .umore");
				await say("renew");
				await sleep(1500);
				const stale = await page.evaluate(() => ({
					note: document.querySelector(".sheet-panel .sheet-gone:not([hidden])")?.textContent,
					disabled: [...document.querySelectorAll(".sheet-panel .row")].map((r) => r.disabled),
				}));
				await shot("15h-message-gone");
				await closeSheet();
				report.checks[`${tag} a sheet whose message went away`] = stale;
				if (!stale.note?.includes("no longer in the session") || stale.disabled.join() !== "true,true")
					throw new Error(`stale sheet: ${JSON.stringify(stale)}`);
			});
			// While pi streams, the transcript follows the end only as long as the reader lets it: opening thinking
			// keeps its start in view, a slow scroll up isn't pulled back down, and a finger whose node is redrawn
			// under it doesn't stop it following for good.
			await step("follow", async () => {
				const sc = await page.$("#scroller");
				const box = await sc.boundingBox();
				const dist = () => page.evaluate(() => { const s = document.querySelector("#scroller"); return Math.round(s.scrollHeight - s.scrollTop - s.clientHeight); });
				const toEnd = () => page.evaluate(() => { const s = document.querySelector("#scroller"); s.scrollTop = s.scrollHeight; }).then(() => sleep(200));
				await say("think");
				try {
					await toEnd();
					await page.evaluate(() => [...document.querySelectorAll("#transcript details.thinking > summary")].at(-1).click());
					await sleep(1000);
					const startInView = await page.evaluate(() => {
						const r = [...document.querySelectorAll("#transcript details.thinking > summary")].at(-1).getBoundingClientRect();
						const v = document.querySelector("#scroller").getBoundingClientRect();
						return r.top >= v.top && r.bottom <= v.bottom;
					});
					await toEnd();
					await sleep(500);
					const followed = await dist();
					await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
					const up = [];
					for (let i = 0; i < 10; i++) {
						await page.mouse.wheel({ deltaY: -15 });
						await sleep(80);
						up.push(await dist());
					}
					await toEnd();
					// A finger on the live thinking while that node leaves the page, as a redraw or the finished message does.
					// Afterwards it is put back, because the app goes on writing in it.
					const r = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
					await page.touchscreen.touchStart(r.x, r.y);
					const touchedLive = await page.evaluate(({ x, y }) => {
						const l = document.elementFromPoint(x, y)?.closest(".thinking-live");
						if (!l) return false;
						const copy = l.cloneNode(true);
						l.replaceWith(copy);
						window.putBack = () => copy.replaceWith(l);
						return true;
					}, r);
					await page.touchscreen.touchEnd();
					await page.evaluate(() => window.putBack?.());
					await toEnd();
					await sleep(1000);
					const afterTouch = await dist();
					const streaming = await page.evaluate(() => [...document.querySelectorAll("#transcript details.thinking summary")].at(-1).textContent === "Thinking");
					report.checks[`${tag} follows the end only while the reader lets it`] = { startInView, followed, up, touchedLive, afterTouch, streaming };
					const steady = up.every((d, i) => d > (up[i - 1] ?? 0));
					if (!startInView || followed > 4 || !steady || !touchedLive || afterTouch > 4 || !streaming) throw new Error(`follow: ${JSON.stringify({ startInView, followed, up, touchedLive, afterTouch, streaming })}`);
				} finally {
					// Whatever failed, the next step renews the session and must not see this turn finish after it.
					await page.waitForFunction(() => [...document.querySelectorAll("#transcript details.thinking summary")].at(-1)?.textContent === "Thought", { timeout: 15000 }).catch(() => {});
				}
			});
			// The up arrow steps back one message per tap (each longer than the screen, so neither starts on it at the end); pressing the down arrow by keyboard hands focus to the
			// up arrow instead of dropping it; pi starting a new session under them hides both.
			await step("stepping back through messages", async () => {
				const words = (n) => `${n}: ${"Check the totals once more and tell me what changed. ".repeat(40)}`;
				for (const n of ["First", "Second"]) {
					await page.evaluate((text) => {
						const i = document.querySelector("#input");
						i.value = text;
						i.dispatchEvent(new Event("input"));
					}, words(n));
					await tap("#sendBtn");
					await page.waitForFunction((n) => [...document.querySelectorAll("#transcript .msg.user")].at(-1)?.textContent.startsWith(n), { timeout: 5000 }, n);
				}
				await page.evaluate(() => (document.querySelector("#scroller").scrollTop = 1e6));
				await sleep(200);
				const atTop = () =>
					page.evaluate(() => {
						const sc = document.querySelector("#scroller").getBoundingClientRect().top;
						const gap = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-gap"));
						const n = [...document.querySelectorAll("#transcript .msg.user")].find((u) => Math.abs(u.getBoundingClientRect().top - sc - gap) <= 2);
						return n?.textContent.split(":")[0] ?? null;
					});
				await page.tap("#prevBtn");
				await sleep(200);
				const first = await atTop();
				await page.tap("#prevBtn");
				await sleep(200);
				const second = await atTop();
				await shot("06a3-stepped-back");
				await page.focus("#jumpBtn");
				await page.keyboard.press("Enter");
				await sleep(200);
				const focus = await page.evaluate(() => ({ on: document.activeElement?.id ?? null, end: document.querySelector("#jumpBtn").hidden }));
				// Into the second message, so both arrows show when pi renews the session.
				await page.evaluate(() => (document.querySelector("#scroller").scrollTop = [...document.querySelectorAll("#transcript .msg.user")].at(-1).offsetTop + 300));
				await sleep(200);
				const shown = await page.evaluate(() => ({ prev: !document.querySelector("#prevBtn").hidden, end: !document.querySelector("#jumpBtn").hidden }));
				await say("renew");
				await sleep(1500);
				// Gone, not just marked hidden: the arrows fade out and only then leave the layout (display transitions with them).
				const renewed = await page.evaluate(() => {
					const shows = (id) => { const b = document.querySelector(id); return !b.hidden || getComputedStyle(b).display !== "none"; };
					return { prev: shows("#prevBtn"), end: shows("#jumpBtn") };
				});
				report.checks[`${tag} stepping back through messages`] = { first, second, focus, shown, renewed };
				if (first !== "Second" || second !== "First" || focus.on !== "prevBtn" || !focus.end || !shown.prev || !shown.end || renewed.prev || renewed.end)
					throw new Error(`stepping back: ${JSON.stringify({ first, second, focus, shown, renewed })}`);
			});
			// A document cut to its start: Copy and Download say so. One that can't be read: Try again beside ⋯, which
			// has only All files.
			await step("a document cut short, and one that can't be read", async () => {
				const look = () =>
					page.evaluate(() => ({
						note: document.querySelector(".doc-note:not([hidden])")?.textContent ?? "",
						rows: [...document.querySelectorAll("#docActions[data-open] .row")].map((r) => [...r.querySelectorAll(".title, .sub")].map((e) => e.textContent).join(": ")).join(),
						bar: [...document.querySelectorAll(".doc-actions .pill:not([hidden])")].map((b) => b.textContent || b.getAttribute("aria-label")).join(),
						oneRow: new Set([...document.querySelectorAll(".doc-actions .pill:not([hidden])")].map((b) => b.getBoundingClientRect().top)).size === 1,
					}));
				const open = async (cmd, note) => {
					await say(cmd);
					await tap(".tool-open");
					await page.waitForFunction((n) => document.querySelector(".doc-note:not([hidden])")?.textContent.includes(n), { timeout: 10000 }, note);
					await tap(".doc-more");
					return look();
				};
				const cut = await open("doc long", "Only the start");
				await shot("15h1-document-cut");
				await closeSheet();
				const broken = await open("doc broken", "not a file");
				await shot("15h2-document-broken");
				await closeSheet();
				report.checks[`${tag} a document cut short, and one that can't be read`] = { cut, broken };
				if (
					!/^All files,(Copy to clipboard: Only the start,)?Download file: Only the start$/.test(cut.rows) || cut.bar !== "Contents,File actions" || !cut.oneRow ||
					broken.rows !== "All files" || broken.bar !== "Try again,File actions" || !broken.oneRow
				)
					throw new Error(JSON.stringify({ cut, broken }));
			});
			// An open document, then pi starts a new session under it: the text stays and the sheet says so.
			await step("a document whose session is left", async () => {
				await say("doc");
				await tap(".tool-open");
				await page.waitForSelector(CODE);
				await sleep(300);
				await say("renew");
				await sleep(2500);
				const left = await page.evaluate(() => ({
					note: document.querySelector(".doc-note:not([hidden])")?.textContent ?? "",
					heading: document.querySelector(".doc-body h1")?.textContent,
				}));
				await shot("15i-document-left");
				await tap(".doc-more");
				await tap("#docActions .row", "All files");
				await sleep(300);
				const empty = await page.evaluate(() => document.querySelector(".sheet-panel .note:not([hidden])")?.textContent);
				await shot("15j-no-documents");
				await closeSheet();
				report.checks[`${tag} a document whose session is left`] = { ...left, empty };
				if (!left.note.includes("no longer in this session") || left.heading !== "Round totals once" || !empty?.includes("appear here"))
					throw new Error(`document left: ${JSON.stringify({ ...left, empty })}`);
			});
			// pi starting a new session drops its link and comes back under the same id: the session stays on
			// screen, empty, with no "stopped sharing". A pi that quits is let go after the wait (RETURN_MS).
			await step("new pi session", async () => {
				const state = () =>
					page.evaluate(() => ({
						name: document.querySelector("#sessionName").textContent,
						sub: document.querySelector("#sessionSub").textContent,
						items: document.querySelectorAll("#transcript > *").length,
						send: document.querySelector("#sendBtn").disabled,
						warned: [...document.querySelectorAll(".toast.warning")].some((t) => t.textContent.includes("stopped sharing")),
					}));
				// What voice mode hears: `renewed` when the session comes back, `gone` only once it's gone for good.
				await page.evaluate(() => {
					window.heard = [];
					const on = window.PiVoice.onEvent.bind(window.PiVoice);
					window.PiVoice.onEvent = (ev) => (["renewed", "gone"].includes(ev.type) && window.heard.push(ev.type), on(ev));
				});
				const before = await state();
				await say("renew");
				await sleep(600);
				const renewed = await state();
				const heardRenew = await page.evaluate(() => window.heard.splice(0));
				await shot("16-new-pi-session");
				await say("quit");
				const waiting = await state();
				await shot("17-pi-reconnecting");
				await sleep(5000);
				const quit = await state();
				const heardQuit = await page.evaluate(() => window.heard);
				report.checks[`${tag} pi starts a new session, then quits`] = { before, renewed, waiting, quit, heardRenew, heardQuit };
				if (heardRenew.join() !== "renewed" || heardQuit.join() !== "gone") throw new Error(`voice heard: ${JSON.stringify({ heardRenew, heardQuit })}`);
				if (renewed.name !== before.name || renewed.items !== 0 || renewed.warned) throw new Error(`new session: ${JSON.stringify({ before, renewed })}`);
				if (waiting.name !== before.name || !waiting.sub.includes("Reconnecting") || !waiting.send) throw new Error(`waiting: ${JSON.stringify(waiting)}`);
				if (quit.name === before.name || !quit.warned) throw new Error(`quit: ${JSON.stringify(quit)}`);
			});
			// One you close says so until its pi has quit; then the next one opens, with no wait.
			await step("closing a session", async () => {
				await say("back");
				await openApi();
				await tap("#menuBtn");
				page.once("dialog", (d) => d.accept());
				await tap(".sheet-panel .row", "Close session");
				await page.waitForFunction(() => document.querySelector("#sessionSub").textContent.includes("Closing…"));
				await shot("17b-closing");
				const seen = await page.evaluate(() => document.querySelector("#sessionSub").textContent);
				if (!seen.includes("Closing…")) throw new Error(`the shot came too late: ${seen}`);
				await page.waitForFunction(() => window.Pilark.S.view?.agent !== "f-api", { timeout: 4000 });
				report.checks[`${tag} closing a session`] = { warned: await page.evaluate(() => [...document.querySelectorAll(".toast.warning")].some((t) => t.textContent.includes("stopped sharing"))) };
			});
			// Open on a batched edit leads to the list. The list goes dead with its session and works again when
			// it is back; a pi too old for documents says what to do.
			await step("documents as the session leaves and returns", async () => {
				await say("back");
				await openApi();
				await say("doc two");
				const label = await page.$eval(".tool-open", (b) => b.getAttribute("aria-label"));
				if (!label.startsWith("Open files: ")) throw new Error(`the step's button is called ${label}`);
				await tap(".tool-open");
				await sleep(300);
				const rows = () =>
					page.evaluate(() => ({
						rows: [...document.querySelectorAll(".documents .row")].map((r) => `${r.querySelector(".title").textContent} ${r.disabled ? "off" : "on"}`).join(),
						note: document.querySelector(".sheet-panel .note:not([hidden])")?.textContent ?? "",
						retry: !!document.querySelector(".doc-retry:not([hidden])"),
					}));
				const open = await rows();
				await say("quit");
				await sleep(5000);
				const left = await rows();
				await shot("18-documents-session-gone");
				await say("back");
				await sleep(1500);
				const back = await rows();
				await closeSheet();
				await openApi();
				await say("old pi");
				await tap("#menuBtn");
				await tap(".sheet-panel .row", "Files");
				await sleep(300);
				const old = await rows();
				await shot("19-documents-old-pi");
				await closeSheet();
				await say("old pi off");
				report.checks[`${tag} documents as the session leaves and returns`] = { open, left, back, old };
				const on = "CHANGELOG.md on,rounding.md on";
				if (open.rows !== on || left.rows !== on.replaceAll(" on", " off") || !left.note.includes("no longer shared") || left.retry || back.rows !== on || back.note || old.rows || !old.note.startsWith("Update Pilark") || old.retry)
					throw new Error(JSON.stringify({ open, left, back, old }));
			});
			await step("earlier messages", async () => {
				await say("long");
				await page.evaluate(() => window.Pilark.openAgent("f-long"));
				await page.waitForSelector("#olderBtn:not([hidden])", { timeout: 10000 });
				await page.evaluate(() => (document.querySelector("#scroller").scrollTop = 0));
				await shot("20-earlier-messages");
				const items = () => page.evaluate(() => document.querySelectorAll("#transcript > *").length);
				const before = await items();
				await tap("#olderBtn");
				await page.waitForFunction((n) => document.querySelectorAll("#transcript > *").length > n, { timeout: 10000 }, before);
				report.checks[`${tag} earlier messages`] = { before, after: await items() };
			});
			// Mermaid diagrams in pi's message, and one in full size.
			await step("diagrams", async () => {
				await openApi();
				await say("diagrams");
				await page.waitForFunction(() => document.querySelector("#transcript").lastElementChild.textContent.includes("Not a diagram") && !window.Pilark.S.view.stream, { timeout: 10000 });
				for (const [i, name] of ["21-diagram", "21b-diagram-wide"].entries()) {
					await page.waitForFunction((n) => {
						const at = [...document.querySelectorAll('#transcript .diagram, #transcript pre[data-lang="mermaid"]')][n];
						at.scrollIntoView({ block: "center" });
						return at.matches(".diagram");
					}, { timeout: 10000 }, i);
					await shot(name);
				}
				await page.evaluate(() => document.querySelectorAll("#transcript .diagram")[1].click());
				await page.waitForSelector(".viewer img:not([hidden])");
				await shot("21c-diagram-viewer");
				await page.evaluate(() => document.querySelector(".viewer-btn.close").click()); // not `tap`, which takes what is `fixed` for hidden
			});
		}

		if (flow === "split") {
			// A connection that can be lost.
			await page.evaluateOnNewDocument(() => {
				const { fetch } = window;
				const open = new Set();
				window.fetch = (url, init = {}) => {
					if (!/\/api\/(stream|rpc)/.test(url)) return fetch(url, init);
					if (window.offline) return Promise.reject(new TypeError("offline"));
					const ctrl = new AbortController();
					open.add(ctrl);
					init.signal?.addEventListener("abort", () => ctrl.abort());
					return fetch(url, { ...init, signal: ctrl.signal });
				};
				window.setOffline = (on) => {
					window.offline = on;
					if (on) for (const c of open) c.abort();
				};
			});
			await ready();
			await openApi();
			/** What isn't where it belongs: the chat's own over the document, or the other way round. */
			const strays = () =>
				page.evaluate(() => {
					const [chat, pane] = ["#app", "#docPane"].map((s) => document.querySelector(s).getBoundingClientRect());
					const out = (frame) => (n) => {
						const { left, right, width } = n.getBoundingClientRect();
						return width > 0 && (left < frame.left - 1 || right > frame.right + 1);
					};
					return [
						...[...document.querySelectorAll("header#top > *, .attention, #banner, .jump, #citeBtn, .prompt, #composer > *, .toast")].filter(out(chat)),
						...[...document.querySelectorAll(".doc-head > *, #docTab, .doc-body, .doc-fresh, .doc-read .cite-btn, .doc-actions > *")].filter(out(pane)),
					].map((n) => n.id || n.className);
				});
			const look = async (name) => {
				await shot(name);
				const found = await strays();
				const covered = await page.evaluate(() => {
					const [ask, down] = ["#prompts .prompt", "#jumpBtn:not([hidden])"].map((s) => document.querySelector(s)?.getBoundingClientRect());
					return !!ask && !!down && down.bottom > ask.top;
				});
				if (covered) throw new Error(`${name}: the arrow down lies over pi's question`);
				if (found.length) throw new Error(`${name}: ${found} not in its half`);
			};
			for (const size of WIDE) {
				tag = tagOf(size.width);
				await page.setViewport({ ...page.viewport(), ...size });
				await sleep(300);
				/** The last step that wrote rounding.md. */
				const lastOpen = () => page.evaluateHandle(() => [...document.querySelectorAll(".tool-open")].findLast((b) => b.getAttribute("aria-label").includes("docs/plans/rounding.md")));
				const openLast = () => lastOpen().then((b) => b.evaluate((b) => b.scrollIntoView({ block: "center" }))).then(() => sleep(100)).then(lastOpen).then((b) => b.tap()).then(() => sleep(500));
				await step("document", async () => {
					await openLast();
					await page.waitForSelector(CODE);
					const at = await page.evaluate(() => ({ sheet: !document.querySelector("#sheet").hidden, focus: document.activeElement.id, halves: ["#app", "#docPane"].map((s) => document.querySelector(s).getBoundingClientRect().width) }));
					report.checks[`${tag} document beside the chat`] = at;
					if (at.sheet || at.focus !== "docTab" || at.halves.some((w) => w !== size.width / 2)) throw new Error(JSON.stringify(at));
					await look("w1-document");
					await tap(".doc-actions .pill", "Contents");
					await shot("w1b-contents");
					await page.keyboard.press("Escape");
				});
				await step("cite", async () => {
					await pickInDocument();
					await look("w1c-cite");
					await tap(".doc-read .cite-btn");
					await look("w1d-cited");
					await cited();
				});
				// A question with long names around it, another session's, and pi editing the document.
				await step("question", async () => {
					await say(size === WIDE[0] ? "doc" : "doc table"); // by now it is as `doc` leaves it
					await say("ask");
					await page.evaluate(() => {
						const { agents } = window.Pilark.S;
						const api = agents.get("f-api");
						agents.set("f-api", { ...api, name: "a-session-with-a-rather-long-name", model: { ...api.model, name: "Quite a long model name 5.5 preview" } });
					});
					await look("w2-question");
					await tap(".prompt .pact button", "Yes");
					await say("done");
					await tap(".doc-fresh");
				});
				/** The chat is somewhere else after each reconnect: the same place again, so the shots of two runs can be compared. */
				const chatBack = () => page.evaluate(() => (document.querySelector("#scroller").scrollTop = 500));
				await step("reconnecting", async () => {
					await chatBack();
					await page.evaluate(() => window.setOffline(true));
					await page.waitForFunction(() => !document.querySelector("#banner").hidden);
					await look("w3-reconnecting");
					await page.evaluate(() => window.setOffline(false));
					await page.waitForFunction(() => document.querySelector("#banner").hidden && !window.Pilark.S.view.loading, { timeout: 20000 });
				});
				await step("long table", async () => {
					await say("doc table");
					await openLast(); // it is open already, and offers the table unless it shows it
					await page.evaluate(() => document.querySelector(".doc-fresh:not([hidden])")?.click());
					await page.waitForFunction(() => document.querySelectorAll(".doc-body tr").length > 40);
					await page.evaluate(() => (document.querySelector(".doc-body").scrollTop = 600));
					await chatBack();
					await look("w4-table");
				});
				// The document without the chat, which waits hidden: what the bar over it says, and a table that needs more room than the text.
				await step("full width", async () => {
					const lookFull = async (name, words) => {
						await shot(name);
						const at = await page.evaluate(() => {
							const box = (n) => n.getBoundingClientRect();
							const middle = (n) => Math.round(box(n).left + box(n).width / 2);
							return {
								chat: document.querySelector("#app").offsetWidth,
								pane: box(document.querySelector("#docPane")).width,
								bar: document.querySelector(".doc-waits").textContent.replace(/\s+/g, " ").trim(),
								middles: [...document.querySelectorAll(".doc-waits > *, .doc-body .md > h1, .toast")].map(middle),
								table: { left: box(document.querySelector(".doc-body table")).left, width: box(document.querySelector(".doc-body table")).width },
								out: [...document.querySelectorAll(".doc-head > *, .doc-waits > *, .doc-body, .doc-body table, .doc-actions > *")].filter((n) => box(n).width && (box(n).left < 0 || box(n).right > innerWidth)).map((n) => n.className || n.tagName),
							};
						});
						const table = at.table.width <= Math.min(1400, size.width - 32) && at.table.width >= Math.min(1001, size.width - 32) && Math.abs(at.table.left + at.table.width / 2 - size.width / 2) <= 8;
						if (at.chat || at.pane !== size.width || at.bar !== words || at.out.length || at.middles.some((x) => Math.abs(x - size.width / 2) > 8) || !table) throw new Error(`${name}: ${JSON.stringify(at)}`);
					};
					await page.evaluate(() => (document.querySelector(".doc-body").scrollTop = 0));
					await tap("#docFull");
					await lookFull("wa-full-width", "infra asks: Allow tofu apply?");
					await page.evaluate(() => window.setOffline(true));
					await page.waitForFunction(() => document.querySelector(".doc-waits").textContent.includes("Reconnecting"));
					await lookFull("wb-full-reconnecting", "Reconnecting…");
					await page.evaluate(() => window.setOffline(false));
					await page.waitForFunction(() => !document.querySelector(".doc-waits").textContent.includes("Reconnecting") && !window.Pilark.S.view.loading, { timeout: 20000 });
					await say("ask");
					await say("doc");
					await page.waitForSelector(".doc-fresh:not([hidden])");
					await page.evaluate(() => (document.querySelector(".doc-body").scrollTop = 600));
					await tap(".doc-more");
					await tap("#docActions .row", "Copy to clipboard");
					await page.waitForSelector(".toast");
					await lookFull("wc-full-question", "pi asks: Allow file change?");
					if (await page.evaluate(() => document.querySelector(".toast").getBoundingClientRect().top < document.querySelector(".doc-waits > .attention").getBoundingClientRect().bottom)) throw new Error("the toast lies over the bar");
					await tap(".doc-fresh");
					await shot("wd-full-text");
					await tap(".doc-waits button");
					await chatBack();
					await look("we-question");
					if (!(await page.evaluate(() => document.activeElement.matches("#prompts .prompt")))) throw new Error("the bar didn't lead to the question");
					await tap(".prompt .pact button", "Yes");
					await say("done");
				});
				await step("tabs", async () => {
					const tabs = (n) => page.waitForFunction((n) => document.querySelectorAll("#docPane [role=tab]").length === n && !document.querySelector(".doc-note:not([hidden])"), {}, n);
					const fromList = async (words) => {
						await tap("#menuBtn");
						await tap(".sheet-panel .row", "Files");
						await page.waitForSelector(".documents .row");
						await tap(".documents .row", words);
					};
					await fromList("CHANGELOG.md");
					await tabs(2);
					await tap(".doc-more");
					await look("w6-tabs");
					await page.keyboard.press("Escape");
					await say("doc more");
					await page.evaluate(() => [...document.querySelectorAll(".tool-open")].findLast((b) => b.getAttribute("aria-label") === "Open docs/archive/rounding.md").click());
					await tabs(3);
					await look("w7-same-name");
					await fromList("export.md");
					await fromList("offline.md");
					await tabs(5);
					await look("w8-many-tabs");
					await page.keyboard.press("ArrowLeft");
					await sleep(300);
					await look("w8b-tab-focused");
					await tap(".doc-more");
					await tap("#docActions .row", "Close all files");
					if (await page.$("#docPane")) throw new Error("documents are still open");
				});
				// Files that aren't Markdown, beside the chat and in full width.
				await step("source", async () => {
					for (const [name, path] of [["wf-source", "report.ts"], ["wg-text", "run.log"]]) {
						await tap("#menuBtn");
						await tap(".sheet-panel .row", "Files");
						await page.waitForSelector(".documents .row");
						await tap(".documents .row", path);
						await page.waitForSelector(path === "report.ts" ? CODE : ".doc-body .source");
						await chatBack();
						await look(name);
						await tap("#docFull");
						await shot(`${name}-full`);
						const at = await page.evaluate(() => {
							const [body, text] = [".doc-body", ".doc-body pre"].map((s) => document.querySelector(s));
							const { left, width } = text.getBoundingClientRect();
							return { left, width, sideways: body.scrollWidth > body.clientWidth, page: document.documentElement.scrollWidth > innerWidth };
						});
						report.checks[`${tag} ${path} in full width`] = at;
						const source = path === "report.ts";
						if (at.page || at.sideways !== source || (source ? Math.abs(at.left - Math.max(16, (size.width - 1400) / 2)) > 8 : at.width !== Math.min(1000, size.width - 32))) throw new Error(`${path}: ${JSON.stringify(at)}`);
						await tap("#docFull");
					}
					await tap(".doc-more");
					await tap("#docActions .row", "Close all files");
				});
				await step("diagrams", async () => {
					await say("doc diagrams");
					await page.waitForSelector('[aria-label="Open docs/diagrams.md"]');
					await page.evaluate(() => [...document.querySelectorAll(".tool-open")].findLast((b) => b.getAttribute("aria-label") === "Open docs/diagrams.md").click());
					await page.waitForFunction(() => document.querySelectorAll(".doc-body .diagram").length >= 2);
					await chatBack();
					await look("wh-diagrams");
					await tap("#docFull");
					await shot("wh-diagrams-full");
					await tap("#docFull");
					await tap(".doc-more");
					await tap("#docActions .row", "All files");
					await tap(".sheet-close");
					await page.evaluate(() => document.querySelector(".doc-head [aria-label^=Close]").click());
				});
				await step("divider", async () => {
					await say("doc table");
					await openLast();
					await page.waitForFunction(() => document.querySelectorAll(".doc-body tr").length > 40);
					await say("ask");
					const at = async (width) => {
						const now = await page.evaluate(() => ["#app", "#docPane"].map((s) => document.querySelector(s).getBoundingClientRect().width));
						if (now[1] !== width) throw new Error(`the document has ${now[1]} px, not ${width}`);
					};
					// The arrows of the chat show too, to see that nothing lies over the grip.
					await page.evaluate(() => (document.querySelector("#scroller").scrollTop = 500));
					await page.focus("#docDivider");
					await page.keyboard.press("Home");
					await look("w9-chat-narrow");
					await at(size.width - 400);
					await page.keyboard.press("End");
					await page.evaluate(() => document.activeElement.blur());
					await look("w9b-document-narrow");
					await at(420);
					// Held by a finger, which only moves the line.
					const { x, y } = await page.evaluate(() => {
						const { x, y, width, height } = document.querySelector("#docDivider .grip").getBoundingClientRect();
						return { x: x + width / 2, y: y + height / 2 };
					});
					await page.touchscreen.touchStart(x, y);
					await page.touchscreen.touchMove(x - 100, y);
					await look("w9c-dragged");
					await page.touchscreen.touchEnd();
					await at(520);
					await page.focus("#docDivider");
					await page.keyboard.press("Enter");
					await at(size.width / 2);
					await tap(".prompt .pact button", "Yes");
					await say("done");
					await tap(".doc-head .icon-btn:last-child");
				});
				await step("can't be read", async () => {
					await say("doc broken");
					await openLast();
					await page.waitForFunction(() => [...document.querySelectorAll(".doc-actions .pill")].some((b) => b.textContent === "Try again" && !b.hidden));
					await look("w5-unreadable");
					await say("doc");
					await tap(".doc-head .icon-btn:last-child");
					if (await page.$("#docPane")) throw new Error("✕ didn't close the document");
				});
			}
			// A tablet, turned and turned back: two tabs beside the chat, one of them in the sheet, and both again.
			await step("tablet", async () => {
				const turn = async ({ width, height }) => {
					tag = tagOf(width);
					await page.setViewport({ ...page.viewport(), width, height });
					await sleep(500);
				};
				const [flat, upright] = TABLET;
				await turn(flat);
				for (const path of ["CHANGELOG.md", "docs/plans/rounding.md"]) {
					await tap("#menuBtn");
					await tap(".sheet-panel .row", "Files");
					await page.waitForSelector(".documents .row");
					await tap(".documents .row", path.split("/").pop());
				}
				await page.waitForSelector(".doc-body table");
				await page.evaluate(() => (document.querySelector(".doc-body").scrollTop = 200));
				await look("x1-tablet");
				await turn(upright);
				if (await page.evaluate(() => !!document.querySelector("#docPane") || document.querySelector("#sheet").hidden)) throw new Error("the document isn't in the sheet");
				await shot("x2-tablet-turned");
				await turn(flat);
				await look("x3-tablet-turned-back");
				await tap(".doc-more");
				await tap("#docActions .row", "Close all files");
			});
		}

		if (flow === "voice") {
			await ready();
			await openApi();
			await step("dictation", async () => {
				await buzzMic();
				await tap("#micBtn");
				await sleep(2000);
				await shot("d1-recording");
				await tap("#dictBar .rec-done");
				await shot("d2-distilling");
				await sleep(1600);
				await shot("d3-review");
				report.checks[`${tag} dictation landed in the composer`] = await page.evaluate(() => document.querySelector("#input").value);
				await buzzMic(false);
			});
			await say("done");
			await step("voice", async () => {
				// The dictation left text in the composer, so its last button is Send: voice mode from the menu.
				await tap("#menuBtn");
				await tap(".sheet-panel .row", "Voice mode");
				await sleep(2500);
				const pv = (s, o = {}) => page.evaluate((s, o) => window.PiVoice.preview(s, o), s, o);
				const heard = "Can you also round the totals to cents?";
				await pv("listening");
				await shot("v01-listening");
				await pv("hearing", { heard: heard.slice(0, -1) });
				await shot("v02-hearing");
				await pv("thinking", { heard });
				await shot("v03-thinking");
				await pv("working", { heard });
				await shot("v04-working");
				await pv("speaking", { heard, said: "Done. Totals are rounded to cents now, and the report tests pass." });
				await shot("v05-speaking");
				await say("ask");
				await pv("asking", { said: "pi wants to change the report file. Say yes, or no." });
				await shot("v06-asking");
				await tap("#vMute");
				await shot("v07-muted");
				await tap("#vMute");
				await pv("listening");
				await tap("#vSettings");
				await shot("v08-settings");
				await tap(".sheet-panel .seg button", "Push to talk");
				await shot("v09-settings-push-to-talk");
				await tap(".sheet-close");
				await shot("v10-push-to-talk");
				// Hold the circle: listening while held, ends on release; a short tap toggles.
				const box = await (await page.$("#vOrb")).boundingBox();
				const state = () => page.evaluate(() => ({ state: document.querySelector("#voice").dataset.state, hint: document.querySelector("#vHint").textContent }));
				await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
				await page.mouse.down();
				await sleep(900);
				const held = await state();
				await shot("v11-holding");
				await page.mouse.up();
				await sleep(400);
				report.checks[`${tag} push to talk`] = { held, released: await state() };
			});
		}

		if (flow === "draft") {
			await ready();
			await openApi();
			// Short chunks, so the scripted ramble arrives in seconds; the buzz as the microphone.
			await page.evaluate(() => (window.PiDraftDebug = { minMs: 1500, maxMs: 2500 }));
			await buzzMic();
			const glowing = () => page.waitForFunction(() => document.querySelector("#draftBody .draft-block.glow, #draftBody .draft-block.fade, #draftBody .draft-block.marked"), { timeout: 10000 });
			const blocks = () => page.evaluate(() => [...document.querySelectorAll("#draftBody .draft-block")].map((b) => `${b.className.replace("draft-block ", "")}: ${b.textContent}`));
			const setMotion = (reduce) => media(reduce || opt.reduced);
			await step("forming", async () => {
				await tap("#micBtn");
				await page.waitForFunction(() => !document.querySelector("#draftSheet").hidden, { timeout: 15000 });
				await glowing();
				await shot("dr1-forming");
				// The next part of the ramble lands: only what it changed glows.
				await page.waitForFunction(() => document.querySelectorAll("#draftBody .draft-block").length >= 6, { timeout: 15000 });
				await sleep(150);
				await shot("dr2-glow");
				report.checks[`${tag} draft while talking`] = await blocks();
				await page.evaluate(() => (window.PiDraftDebug.elapsedMs = 545_000));
				await page.waitForFunction(() => document.querySelector("#draftNote.warn"), { timeout: 5000 });
				await shot("dr3-limit-warning");
				report.checks[`${tag} draft limit warning`] = await page.evaluate(() => [document.querySelector("#draftNote").textContent, document.querySelector("#dictBar .rec-time").textContent]);
				await page.evaluate(() => (window.PiDraftDebug.elapsedMs = 0));
			});
			await step("finished", async () => {
				await tap("#dictBar .rec-done");
				await page.waitForFunction(() => document.querySelector("#draftSheet").dataset.ui === "checking", { timeout: 5000 });
				await shot("dr4-checking");
				await page.waitForFunction(() => document.querySelector("#draftSheet").dataset.ui === "ready", { timeout: 15000 });
				await shot("dr5-finished");
				report.checks[`${tag} draft after the check`] = { note: await page.evaluate(() => document.querySelector("#draftNote").textContent), blocks: await blocks() };
			});
			await step("refining by voice", async () => {
				await sleep(3200); // the check's glow has faded
				await tap("#micBtn");
				await sleep(2200); // long enough that the silent clip isn't "too short"
				await shot("dr6-dictating-a-change");
				await tap("#dictBar .rec-done");
				await page.waitForFunction(() => document.querySelector("#draftBody .draft-block.removed"), { timeout: 15000 });
				await sleep(100);
				await shot("dr7-changed");
				await sleep(3500);
				report.checks[`${tag} draft after a change by voice`] = await blocks();
			});
			await step("reduced motion", async () => {
				// Without motion the change is marked in the margin instead of glowing, until the draft is touched.
				await setMotion(true);
				await tap("#micBtn");
				await sleep(2500);
				await tap("#dictBar .rec-done");
				await page.waitForFunction(() => document.querySelector("#draftSheet").dataset.ui === "ready" && document.querySelector("#draftBody .draft-block.marked"), { timeout: 15000 });
				await shot("dr8-changed-reduced-motion");
				report.checks[`${tag} draft marks without motion`] = await page.evaluate(() => [...document.querySelectorAll("#draftBody .draft-block.marked")].map((b) => b.textContent));
				await setMotion(false);
			});
			await step("edit as text", async () => {
				await tap("#draftEdit");
				await page.evaluate(() => {
					const t = document.querySelector("#draftText");
					t.value += "\n- Retries pause while the phone is offline";
					t.dispatchEvent(new Event("input"));
					t.blur();
				});
				await shot("dr9-editing-as-text");
				await tap("#draftEdit");
				await page.waitForFunction(() => [...document.querySelectorAll("#draftBody .draft-block")].some((b) => b.textContent.includes("offline") && b.textContent.includes("pause")), { timeout: 5000 });
				await shot("dr10-refined");
			});
			await step("send", async () => {
				await tap("#sendBtn");
				await page.waitForFunction(() => document.querySelector("#draftSheet").hidden, { timeout: 5000 });
				await sleep(600);
				await shot("dr11-sent");
				report.checks[`${tag} draft sent as a message`] = await page.evaluate(() => [...document.querySelectorAll("#transcript .msg.user")].at(-1)?.textContent.slice(0, 160));
				// What was typed as text is sent as typed.
				const sent = await page.evaluate(() => [...document.querySelectorAll("#transcript .msg.user")].at(-1)?.textContent ?? "");
				if (!sent.includes("- Retries pause while the phone is offline")) throw new Error(`the typed line wasn't sent as typed: ${sent.slice(-200)}`);
			});
			await step("keep as text", async () => {
				// ✕ while a draft forms: it goes to the message box as text.
				await tap("#micBtn");
				await page.waitForFunction(() => !document.querySelector("#draftSheet").hidden, { timeout: 15000 });
				await tap("#dictBar .rec-x");
				await page.waitForFunction(() => document.querySelector("#draftSheet").hidden && document.querySelector("#input").value.includes("## Goal"), { timeout: 15000 });
				await sleep(300);
				await shot("dr12-kept-as-text");
				report.checks[`${tag} draft kept as text`] = await page.evaluate(() => document.querySelector("#input").value.split("\n").slice(0, 3));
			});
			await step("lost by the computer", async () => {
				// pi restarts while a draft forms: the sheet says so, and ✓ makes the whole recording an ordinary dictation.
				await page.evaluate(() => {
					document.querySelector("#input").value = "";
					window.Pilark.autosize();
				});
				await tap("#micBtn");
				await page.waitForFunction(() => !document.querySelector("#draftSheet").hidden, { timeout: 15000 });
				await say("lose");
				await page.waitForFunction(() => /lost this draft/.test(document.querySelector("#draftNote").textContent), { timeout: 15000 });
				await shot("dr13-lost");
				await tap("#dictBar .rec-done");
				await page.waitForFunction(() => document.querySelector("#draftSheet").hidden && document.querySelector("#dictBar").dataset.kind === "done", { timeout: 15000 });
				await shot("dr14-lost-whole-recording");
				report.checks[`${tag} draft lost: the whole recording`] = await page.evaluate(() => [document.querySelector("#dictBar .grow").textContent, document.querySelector("#input").value]);
			});
		}

		if (flow === "machines") {
			await ready();
			await step("offer", async () => {
				await say("box");
				await page.waitForFunction(() => document.querySelector("#sheetTitle")?.textContent.startsWith("Add "), { timeout: 10000 });
				await shot("m1-offer");
				await tap(".sheet-panel .btn.primary", "Add");
				await page.waitForFunction(() => [...document.querySelectorAll(".toast")].some((t) => t.textContent.includes("added")), { timeout: 10000 });
				await sleep(1500);
			});
			await step("one list", async () => {
				await tap("#sessionBtn");
				await shot("m2-sessions");
				report.checks[`${tag} sessions from two computers`] = await page.evaluate(() => [...document.querySelectorAll(".sheet-panel .row .sub")].map((x) => x.textContent));
				await tap(".sheet-panel .row", "deploy");
				await sleep(600);
				await shot("m3-box-session");
				report.checks[`${tag} header names the computer`] = await page.evaluate(() => document.querySelector("#sessionSub").textContent);
			});
			await step("computers", async () => {
				await tap("#menuBtn");
				await page.evaluate(() => [...document.querySelectorAll(".sheet-panel .section")].find((x) => x.textContent.startsWith("Computers"))?.scrollIntoView());
				await shot("m4-menu-computers");
				await closeSheet();
			});
			await step("offline", async () => {
				await say("box off");
				await sleep(2500);
				await shot("m5-box-offline");
				await tap("#sessionBtn");
				await shot("m6-sessions-offline");
				await closeSheet();
				await say("box on");
				await page.waitForFunction(() => !document.querySelector("#banner") || document.querySelector("#banner").hidden, { timeout: 12000 });
				await shot("m7-box-back");
			});
			await step("open list follows a computer", async () => {
				// Opened before the box goes away: its sessions turn into one Offline row, then come back, without reopening.
				const seen = () => page.evaluate(() => ({ sections: [...document.querySelectorAll(".sessions-list .section")].map((x) => x.firstChild.textContent.trim()), titles: [...document.querySelectorAll(".sessions-list .row .title")].map((x) => x.textContent) }));
				await tap("#sessionBtn");
				await say("box off");
				await page.waitForFunction(() => [...document.querySelectorAll(".sessions-list .section")].some((x) => x.textContent.startsWith("Offline")), { timeout: 12000 });
				const off = await seen();
				await say("box on");
				await page.waitForFunction(() => [...document.querySelectorAll(".sessions-list .row .title")].some((x) => x.textContent === "deploy") && ![...document.querySelectorAll(".sessions-list .section")].some((x) => x.textContent.startsWith("Offline")), { timeout: 15000 });
				const on = await seen();
				report.checks[`${tag} open session list follows a computer`] = { off, on };
				if (off.titles.includes("deploy")) throw new Error(`the offline box's session stayed listed: ${JSON.stringify(off)}`);
				await closeSheet();
			});
			await step("add from the notification", async () => {
				// What the service worker opens after "Add" on an offer's notification: no sheet, just added.
				const phone = await page.evaluate(() => JSON.parse(localStorage.getItem("pilark-machines")).find((m) => m.primary).d);
				await page.goto(`${new URL(link).origin}/?accept=fx2${phone}`);
				await assertNoSound(page);
				await page.waitForFunction(() => document.querySelector("#composer")?.hidden === false, { timeout: 15000 });
				await say("box again");
				await page.waitForFunction(() => [...document.querySelectorAll(".toast")].some((t) => t.textContent.includes("added")), { timeout: 10000 });
				report.checks[`${tag} added from the notification without a sheet`] = await page.evaluate(() => !document.querySelector("#sheetTitle")?.textContent.startsWith("Add "));
				await shot("m8-added-from-notification");
			});
			await step("closed sessions of the box", async () => {
				await tap("#sessionBtn");
				await tap(".sheet-panel .btn", "Resume");
				await tap(".sheet-panel .seg button", "hetzner-box");
				await page.waitForFunction(() => document.querySelectorAll("#closedList .row").length, { timeout: 10000 });
				const there = await page.evaluate(() => ({ picked: document.querySelector('.sheet-panel .seg button[aria-pressed="true"]')?.textContent, titles: [...document.querySelectorAll("#closedList .title")].map((t) => t.textContent) }));
				report.checks[`${tag} closed sessions of the box`] = there;
				if (JSON.stringify(there) !== JSON.stringify({ picked: "hetzner-box", titles: ["Staging", "backup"] })) throw new Error(`closed sessions: ${JSON.stringify(there)}`);
				await shot("m8b-closed-box");
				await closeSheet();
			});
			await step("new session on the box", async () => {
				// herdr's New session with two computers: pick the box, see its folders, and it starts there.
				await tap("#sessionBtn");
				await tap(".sheet-panel .btn", "New session");
				await tap(".sheet-panel .seg button", "hetzner-box");
				// The focus stays on the computer you chose: in the folder it would bring up the keyboard.
				const focused = await page.evaluate(() => document.activeElement?.closest(".seg") && document.activeElement.textContent);
				if (focused !== "hetzner-box") throw new Error(`changing the computer left the focus on ${focused || "something else"}`);
				await shot("m9-new-session-box");
				const offered = await page.evaluate(() => ({
					picked: document.querySelector('.sheet-panel .seg button[aria-pressed="true"]')?.textContent,
					folder: document.querySelector(".sheet-panel input").value,
					folders: [...document.querySelectorAll("#folders option")].map((o) => o.value),
				}));
				report.checks[`${tag} new session on the box offers its folders`] = offered;
				if (JSON.stringify(offered) !== JSON.stringify({ picked: "hetzner-box", folder: "/home/you/api", folders: ["/home/you/api"] })) throw new Error(`box folders: ${JSON.stringify(offered)}`);
				const before = buf.length;
				await tap(".sheet-panel .btn.primary", "Start pi");
				await page.waitForFunction(() => document.querySelector("#sessionSub")?.textContent.startsWith("hetzner-box") && document.querySelector("#sessionName")?.textContent === "api", { timeout: 10000 });
				const spawned = buf.slice(before).match(/spawn .*/g) ?? [];
				report.checks[`${tag} new session started on the box`] = spawned;
				if (spawned.length !== 1 || spawned[0] !== "spawn hetzner-box /home/you/api") throw new Error(`spawn log: ${JSON.stringify(spawned)}`);
				await shot("m10-started-on-box");
			});
		}

		if (flow === "scan") {
			await ready();
			const openScan = async () => {
				await tap("#menuBtn");
				await tap(".sheet-panel .row", "Add a computer");
				await tap(".sheet-panel .btn", "Scan QR code");
			};
			const wrongCode = () => page.waitForFunction(() => document.querySelector(".scan-hint")?.textContent.includes("isn't from pi"), { timeout: 10000 });
			// Keep every camera stream the app opens (optionally late), so the checks can see it was stopped.
			const trackStreams = (delay = 0) =>
				page.evaluate((ms) => {
					const md = navigator.mediaDevices;
					md.realGUM ??= md.getUserMedia.bind(md);
					window.scanStreams = [];
					md.getUserMedia = async (c) => {
						const s = await md.realGUM(c);
						window.scanStreams.push(s);
						await new Promise((r) => setTimeout(r, ms));
						return s;
					};
				}, delay);
			const cameraOff = async (when) => {
				await sleep(300);
				const s = await page.evaluate(() => window.scanStreams.map((x) => x.getTracks().map((t) => t.readyState)));
				report.checks[`${tag} camera off after ${when}`] = s;
				if (!s.length || s.flat().some((r) => r !== "ended")) throw new Error(`camera still on after ${when}: ${JSON.stringify(s)}`);
			};
			await step("add sheet", async () => {
				await tap("#menuBtn");
				await tap(".sheet-panel .row", "Add a computer");
				await shot("s1-add-computer");
				await closeSheet();
			});
			await step("live camera", async () => {
				await trackStreams();
				await openScan();
				await wrongCode();
				await shot("s2-scan-not-pi");
				report.checks[`${tag} scan reads a code (${await page.evaluate(() => ("BarcodeDetector" in window ? "BarcodeDetector" : "jsQR"))})`] = true;
				await tap(".sheet-panel .btn", "Cancel");
				if (!(await page.evaluate(() => document.querySelector("#sheetTitle")?.textContent === "Add a computer" && !document.querySelector(".scan-view")))) throw new Error("Cancel didn't go back to Add a computer");
				await cameraOff("Cancel");
				await closeSheet();
			});
			await step("vendored decoder", async () => {
				await page.evaluate(() => delete window.BarcodeDetector);
				await trackStreams();
				await openScan();
				await wrongCode();
				if (!(await page.evaluate(() => typeof window.jsQR === "function"))) throw new Error("jsQR not loaded");
				await closeSheet();
				await cameraOff("closing the sheet");
			});
			await step("backgrounded", async () => {
				await trackStreams();
				await openScan();
				await wrongCode();
				const setHidden = (h) =>
					page.evaluate((hide) => {
						if (hide) Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
						else delete document.visibilityState;
						document.dispatchEvent(new Event("visibilitychange"));
					}, h);
				await setHidden(true);
				await cameraOff("leaving the app");
				await setHidden(false);
				await closeSheet();
			});
			await step("camera arrives after cancel", async () => {
				await trackStreams(1500);
				await openScan();
				await tap(".sheet-panel .btn", "Cancel");
				await sleep(1800);
				await cameraOff("a late camera start");
				await closeSheet();
			});
			const failCamera = (name) => page.evaluate((n) => (navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", n))), name);
			await step("camera off", async () => {
				await failCamera("NotAllowedError");
				await openScan();
				await page.waitForFunction(() => document.querySelector(".scan-view")?.dataset.state === "denied", { timeout: 5000 });
				await shot("s3-scan-denied");
				await closeSheet();
			});
			await step("no camera", async () => {
				await failCamera("NotFoundError");
				await openScan();
				await page.waitForFunction(() => document.querySelector(".scan-view")?.dataset.state === "none", { timeout: 5000 });
				await shot("s4-scan-no-camera");
				await tap(".sheet-panel .btn", "Paste link instead");
				report.checks[`${tag} paste link focuses the field`] = await page.evaluate(() => document.activeElement?.tagName === "INPUT");
				await closeSheet();
			});
			await step("starting", async () => {
				await page.evaluate(() => (navigator.mediaDevices.getUserMedia = () => new Promise(() => {})));
				await openScan();
				await shot("s5-scan-starting");
				await closeSheet();
			});
		}

		if (flow === "pairing") {
			// "Safari" pairs from the link; the Home Screen app is another browser context, with none of its storage.
			const safari = await browser.createBrowserContext();
			const safariPage = await safari.newPage();
			await safariPage.evaluateOnNewDocument(NO_SOUND);
			await safariPage.goto(link);
			await safariPage.waitForFunction(() => document.querySelector("#composer")?.hidden === false, { timeout: 15000 });
			const paired = () => page.waitForFunction(() => document.querySelector("#composer")?.hidden === false, { timeout: 15000 });
			const freshLink = async () => {
				const before = buf.length;
				await say("pair");
				const fresh = /https?:\/\/\S+#p=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.exec(buf.slice(before))?.[0];
				if (!fresh) throw new Error("the fixture printed no pairing link");
				return fresh;
			};
			const toastSays = async (text) => {
				await page.waitForFunction((t) => [...document.querySelectorAll(".toast.error")].some((x) => x.textContent.includes(t)), { timeout: 10000 }, text);
				await page.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()));
			};
			const submit = async (text) => {
				await page.evaluate((t) => {
					const i = document.querySelector(".sheet-panel input");
					i.value = t;
				}, text);
				await tap(".sheet-panel .btn.primary", "Connect");
			};
			await step("unpaired Home Screen app", async () => {
				await page.goto(link.split("#")[0]);
				await assertNoSound(page);
				await page.waitForSelector("#empty > .btn.primary");
				await shot("p1-unpaired");
				// It works without touch, too.
				await page.focus("#empty > .btn.primary");
				await page.keyboard.press("Enter");
				await page.waitForFunction(() => document.querySelector("#sheetTitle")?.textContent === "Connect to pi");
				await shot("p2-connect-sheet");
			});
			await step("links that can't pair", async () => {
				await submit(link); // Safari took this one
				await toastSays("expired or already used");
				if (!(await page.evaluate(() => !document.querySelector("#sheet").hidden && document.querySelector("#composer").hidden))) throw new Error("a used link left no way to retry");
				await submit("not a pairing link");
				await toastSays("isn't a pairing link");
				await submit(link.replace(new URL(link).origin, "https://other-box.example.ts.net"));
				await toastSays("other-box.example.ts.net");
			});
			await step("pair by paste", async () => {
				await submit(await freshLink());
				await paired();
				await page.reload();
				await paired();
				if (!(await safariPage.evaluate(() => !document.querySelector("#composer").hidden))) throw new Error("pairing the Home Screen app disconnected Safari");
				report.checks[`${tag} Home Screen app pairs by link on its own and stays paired`] = true;
			});
			await step("a computer that refuses this phone", async () => {
				await say("refuse");
				await page.waitForSelector(".refused");
				await shot("p4-refused");
				await page.reload();
				await page.waitForSelector(".refused");
				await shot("p5-refused-on-opening");
				await say("accept");
				await tap(".refused .pill", "Try again");
				await paired();
			});
			await step("unpair, then pair again without a reload", async () => {
				// A session that ended while unpaired must not come back with the new pairing.
				await page.evaluate(() => window.Pilark.S.agents.set("ghost", { agent: "ghost", name: "ghost" }));
				await tap("#menuBtn");
				await tap(".sheet-panel .row", "Unpair this device");
				await page.waitForSelector("#empty > .btn.primary");
				await tap("#empty > .btn.primary", "Connect to pi");
				await submit(await freshLink());
				await paired();
				const ghost = await page.evaluate(() => window.Pilark.S.agents.has("ghost"));
				report.checks[`${tag} re-pairing without a reload drops the old sessions`] = !ghost;
				if (ghost) throw new Error("a session from the old pairing survived re-pairing");
			});
			await step("used code in the address", async () => {
				await page.evaluate(() => localStorage.clear());
				await page.goto("about:blank");
				await page.goto(link);
				await page.waitForSelector("#empty > .btn.primary");
				if (!(await page.evaluate(() => document.querySelector("#empty").textContent.includes("expired or already used")))) throw new Error("a used code didn't say why");
				await shot("p3-used-code");
			});
			await step("pair by scan", async () => {
				const code = await freshLink();
				await page.evaluate((text) => {
					window.BarcodeDetector = class {
						static async getSupportedFormats() {
							return ["qr_code"];
						}
						async detect() {
							return [{ rawValue: text }];
						}
					};
				}, code);
				await tap("#empty > .btn.primary", "Connect to pi");
				await tap(".sheet-panel .btn", "Scan QR code");
				await paired();
				await page.reload();
				await paired();
				report.checks[`${tag} Home Screen app pairs by scan`] = true;
			});
			await safari.close();
		}

		if (flow === "picker") {
			await ready();
			await openApi();
			await step("menu picker", async () => {
				await tap("#menuBtn");
				await tap(".sheet-panel .row", "voice mode");
				await sleep(500);
				await shot("p1-picker");
				await tap(".sheet-panel .row", "Cedar");
				await shot("p2-picked");
				report.checks[`${tag} persona stored`] = await page.evaluate(() => localStorage.getItem("pilark-voice-persona"));
				await page.keyboard.press("Escape");
			});
			await step("voice-mode picker", async () => {
				await tap("#voiceBtn");
				await sleep(2500);
				await page.evaluate(() => window.PiVoice.preview("listening", {}));
				await tap("#vSettings");
				await tap(".sheet-panel .row", "Cedar");
				await sleep(500);
				await shot("p3-voice-mode-picker");
			});
		}
	} catch (e) {
		report.errors.push(`${tag} ${flow}: ${e.message}`);
	} finally {
		await browser.close();
		fx.kill();
		await new Promise((r) => fx.once("exit", r));
	}
}

for (const theme of opt.theme.split(","))
	for (const width of opt.width.split(",").map(Number))
		for (const flow of opt.only.split(",")) {
			if (flow === "split" && width !== Number(opt.width.split(",")[0])) continue; // it has its own
			process.stdout.write(`${theme} ${width} ${flow}… `);
			await session(theme, width, flow);
			console.log("done");
		}

writeFileSync(join(opt.out, "report.json"), `${JSON.stringify(report, null, 1)}\n`);
console.log(JSON.stringify(report, null, 1));
process.exit(report.errors.length || Object.keys(report.axe).length ? 1 : 0);
