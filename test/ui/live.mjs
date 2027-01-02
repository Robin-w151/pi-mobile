// Checks what you read and write while the session changes: in the transcript opened steps, selected text, the message pi
// is writing, wide and long tables, tools that run, the scroll position, sessions that come and go, and the list of closed ones; below it your text with its cursor, what
// you attached, the commands, pi's questions and the arrow above them; over it a message's sheet, an open document, also source code and its colours, and long files, and beside the chat on a wide window, the divider between them, a window that gets narrow and wide, turned or resized, and Cite, also from a document, and the list of files, sorted and searched; and the sheets for
// computers: offers, removing one, one that refuses this phone, the scan, a picture of the code, notifications, a pairing that fails; and what you say: dictation and drafts,
// whatever happens while you talk; and voice mode, with a call that the scenarios play the other end of. In Chrome,
// against the scripted hub (fixture.ts). It takes about three minutes.
//
//   npm run build && node test/ui/live.mjs
//   node test/ui/live.mjs --only older --port 7961
//
// Each scenario gets a hub and a browser of its own. It exits 1 when one fails, or the page reports an error. Needs
// Chrome or Chromium: CHROME=/path/to/chrome when it isn't in the usual place.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import puppeteer from "puppeteer-core";
import QRCode from "qrcode";
import { NO_SOUND } from "./no-sound.mjs";

const { values: opt } = parseArgs({ options: { only: { type: "string" }, port: { type: "string", default: "7961" } } });
const CHROME =
	process.env.CHROME ||
	["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
if (!CHROME) throw new Error("no Chrome found: set CHROME=/path/to/chrome");
const FIXTURE = fileURLToPath(new URL("./fixture.ts", import.meta.url));
const PARALLEL = 3;
/** What Chrome itself logs about a computer that is switched off. Which of them depends on the moment the connection breaks. */
const LOST = /net::ERR_(CONNECTION_(REFUSED|RESET|CLOSED)|SOCKET_NOT_CONNECTED|EMPTY_RESPONSE|INCOMPLETE_CHUNKED_ENCODING)/;

/** A phone that shows the first session ("api"), `say` for the fixture's commands, and `heard` for what it printed. */
async function start(port) {
	const fx = spawn(process.execPath, ["--experimental-strip-types", "--no-warnings", FIXTURE, String(port)], { stdio: ["pipe", "pipe", "inherit"] });
	let printed = "";
	fx.stdout.on("data", (d) => (printed += d));
	let browser;
	const stop = async () => {
		await browser?.close();
		fx.removeAllListeners("exit");
		fx.kill();
	};
	try {
		const link = await new Promise((done, fail) => {
			fx.on("exit", (c) => fail(new Error(`fixture exited (${c}); is port ${port} in use?`)));
			fx.stdout.on("data", () => {
				const m = /this computer: (\S+)/.exec(printed);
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
		await page.waitForFunction(() => window.Pilark?.S.agents.has("f-api"));
		const open = async (agent) => {
			await page.evaluate((a) => window.Pilark.openAgent(a), agent);
			await page.waitForFunction((a) => window.Pilark.S.view?.agent === a && !window.Pilark.S.view.loading && document.querySelector("#transcript > *"), {}, agent);
			await settled(page);
		};
		await open("f-api");
		return { page, errors, say, open, stop, link, box: `127.0.0.1:${port + 1}`, heard: () => printed };
	} catch (e) {
		await stop();
		throw e;
	}
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Two frames: what was drawn is laid out, and scroll events have come. */
const settled = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
/** The fixture logs `line`. What the phone sends gets there a moment after the page has changed. */
const logs = async (heard, line) => {
	for (const end = Date.now() + 5000; !line.test(heard()) && Date.now() < end; ) await sleep(20);
	assert.match(heard(), line);
};

/** For the pages. */
function helpers() {
	window.live = {
		/** The last message or step. */
		last: () => document.querySelector("#transcript").lastElementChild,
		scroller: () => document.querySelector("#scroller"),
		fromEnd: () => {
			const s = live.scroller();
			return Math.round(s.scrollHeight - s.scrollTop - s.clientHeight);
		},
		/** Where an element is on screen. */
		top: (selector) => Math.round(document.querySelector(selector).getBoundingClientRect().top),
		/** Text put in the message box by code, as dictation does it. */
		write: (text) => {
			window.Pilark.input().value = text;
			window.Pilark.autosize();
		},
		/** Of Voice mode and Send, the ones that show. */
		lastButton: () => ["voiceBtn", "sendBtn"].filter((id) => !document.getElementById(id).hidden).join(),
		attach: (name, bytes) => {
			const files = new DataTransfer();
			files.items.add(new File([new Uint8Array(bytes)], name, { type: "application/octet-stream" }));
			const input = document.querySelector("#fileInput");
			input.files = files.files;
			input.dispatchEvent(new Event("change", { bubbles: true }));
		},
		toasts: () => [...document.querySelectorAll(".toast")].map((t) => t.textContent),
		title: () => document.querySelector("#sheetTitle")?.textContent,
		subtitle: () => document.querySelector("#sheet .subtitle")?.textContent ?? null,
		/** A row or button of the open sheet. */
		inSheet: (words) => [...document.querySelectorAll("#sheetBody .row, #sheetBody .btn")].find((b) => b.textContent.includes(words)),
		/** Characters `from` to `to` of an element's text, also in coloured code, where many elements share it. */
		characters: (node, from, to) => {
			const range = document.createRange();
			const texts = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
			for (let at = 0, text; (text = texts.nextNode()); at += text.length) {
				if (from >= at && from < at + text.length) range.setStart(text, from - at);
				if (to > at && to <= at + text.length) return range.setEnd(text, to - at), range;
			}
			throw new Error(`no characters ${from} to ${to}`);
		},
		select: (range) => (getSelection().removeAllRanges(), getSelection().addRange(range)),
		/** What the open sheet says stopped being possible. */
		gone: () => document.querySelector("#sheetBody .sheet-gone:not([hidden])")?.textContent ?? null,
		/** Clicks: a tap can miss what is still sliding in. */
		menu: (words) => (document.querySelector("#menuBtn").click(), live.inSheet(words).click()),
	};
}
const HELPERS = `(${helpers})()`;

/** For the pages, before they load: a network that `streams.offline` and aborting what is open take away. While `streams.held` is a list, answers wait in it. */
function network() {
	window.streams = { offline: false, open: new Set(), held: null };
	const { fetch } = window;
	window.fetch = (url, init = {}) => {
		if (!/\/api\/(stream|rpc)/.test(url)) return fetch(url, init);
		if (streams.offline) return Promise.reject(new TypeError("offline"));
		const ctrl = new AbortController();
		streams.open.add(ctrl);
		init.signal?.addEventListener("abort", () => ctrl.abort());
		const answer = fetch(url, { ...init, signal: ctrl.signal });
		return streams.held && url.includes("rpc") ? new Promise((r) => streams.held.push(() => r(answer))) : answer;
	};
}

/**
 * For the pages, before they load: the highlighter's worker, whose answers wait in `held` while it is `holding`. It has five
 * seconds for one, then the app gives up on it. It fails at what `failing` says, and has no
 * answer for code in the language `without`.
 */
function highlighter() {
	const Real = window.Worker;
	const worker = (window.worker = { asked: [], held: [], holding: false, failing: null, without: null, failed: 0, lose: () => {} });
	const fail = () => void worker.failed++;
	window.Worker = class extends Real {
		constructor(...a) {
			if (worker.failing === "start") throw (fail(), new Error("no worker"));
			super(...a);
			worker.lose = () => this.onerror(new Event("error", { cancelable: true }));
			this.lost = worker.failing === "load";
			if (this.lost) setTimeout(() => (fail(), worker.lose()));
		}
		set onmessage(listener) {
			super.onmessage = (e) => {
				if (this.lost) return;
				if (e.data.kind !== "answer") return listener(e);
				if (worker.failing === "answer") return fail(), listener({ data: { ...e.data, html: undefined } });
				if (worker.without && worker.without === this.language) e = { data: { ...e.data, html: undefined } };
				worker.holding ? worker.held.push(() => listener(e)) : listener(e);
			};
		}
		postMessage(request) {
			worker.asked.push(request);
			this.language = request.language; // it gets one request at a time, and a scenario may empty `asked` meanwhile
			super.postMessage(request);
		}
	};
	/** The code of the open document. */
	window.code = {
		pre: () => document.querySelector(".doc-body pre"),
		coloured: () => !!document.querySelector(".doc-body pre [class^=hljs-]"),
	};
}

/** For the pages: a microphone that buzzes, and a log of what is asked of the phone, with the event it is asked in. */
function microphone() {
	const Audio = window.AudioContext;
	const mic = (window.mic = {
		log: [],
		/** Each stream handed out. */
		streams: [],
		/** While set, the phone still asks whether the app may use the microphone. */
		asking: false,
		allow: () => {},
		on: () => mic.streams.filter((s) => s.getTracks().some((t) => t.readyState === "live")).length,
		/** Voice mode's scenarios: silence, until you talk. */
		quiet: false,
		mouths: [],
		talk: (on) => mic.mouths.forEach((m) => (m.gain.value = on ? 1 : 0)),
		/** The phone gives the microphone to something else. */
		take: () => mic.streams.at(-1).getTracks().forEach((t) => t.stop()),
	});
	navigator.mediaDevices.getUserMedia = async () => {
		mic.log.push(`microphone in ${window.event?.type}`);
		if (mic.asking) await new Promise((ok, no) => Object.assign(mic, { allow: ok, refuse: () => no(new DOMException("", "NotAllowedError")) }));
		const c = new Audio({ sinkId: { type: "none" } });
		const [out, voice, level, syllables, depth] = [c.createMediaStreamDestination(), c.createOscillator(), c.createGain(), c.createOscillator(), c.createGain()];
		voice.type = "sawtooth";
		voice.frequency.value = 140;
		level.gain.value = depth.gain.value = 0.15;
		syllables.frequency.value = 4;
		syllables.connect(depth).connect(level.gain);
		const mouth = c.createGain();
		if (mic.quiet) mouth.gain.value = depth.gain.value = 0;
		mic.mouths.push(mouth);
		voice.connect(level).connect(mouth).connect(out);
		voice.start();
		syllables.start();
		mic.streams.push(out.stream);
		return out.stream;
	};
	window.AudioContext = class extends Audio {
		constructor(...a) {
			super(...a);
			mic.log.push("sound");
		}
	};
	const { start } = MediaRecorder.prototype;
	MediaRecorder.prototype.start = function (...a) {
		mic.log.push("recorder");
		return start.apply(this, a);
	};
	/** What dictation shows. */
	mic.now = () => ({
		strip: document.querySelector("#dictBar").hidden ? null : document.querySelector("#dictBar").dataset.kind,
		mic: document.querySelector("#micBtn").getAttribute("aria-pressed") === "true",
		on: mic.on(),
		text: document.querySelector("#input").value,
	});
	mic.words = () => document.querySelector("#dictBar .grow")?.textContent;
	mic.hint = () => document.querySelector("#dictBar .rec-hint")?.textContent;
}
/** Dictation on a page: the finger on the mic, and waiting for the strip. */
function dictation(page) {
	return {
		async down() {
			const b = await (await page.$("#micBtn")).boundingBox();
			await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
			await page.mouse.down();
		},
		up: () => page.mouse.up(),
		now: () => page.evaluate(() => mic.now()),
		until: (kind) => page.waitForFunction((k) => mic.now().strip === k, {}, kind),
		/** Click: the strip moves the button. */
		click: (selector) => page.$eval(selector, (b) => b.click()),
	};
}
/** For the pages, after `microphone`: the rest of what voice mode uses, and a realtime call the scenarios play the other end of. */
function headset() {
	const { log } = mic;
	mic.quiet = true;
	const phone = (window.phone = {
		/** Wake locks held. While `slowLock` is set, the next one comes with `lock`. */
		locks: 0,
		slowLock: false,
		lock: () => {},
		/** Every audio element, and what the headset's buttons do. */
		audios: [],
		buttons: {},
		/** What the phone's own voice was given to say. */
		spoken: [],
		calls: [],
		/** How loud pi's voice was set, and when. */
		volumes: [],
		/** What was sent to the realtime model, and when. */
		sent: [],
		/** The realtime model says something. */
		hear: (...events) => events.forEach((e) => phone.calls.at(-1).channel.onmessage?.({ data: JSON.stringify(e) })),
		/** pi's voice starts, and goes on. */
		speak: (words) => phone.hear({ type: "response.created" }, { type: "output_audio_buffer.started" }, { type: "response.output_audio_transcript.delta", delta: words }),
		/** ...and ends. */
		finish: (words) => phone.hear({ type: "response.output_audio_transcript.done", transcript: words }, { type: "response.done", response: { status: "completed" } }, { type: "output_audio_buffer.stopped" }),
		/** The words of your last turn. */
		words: (transcript) => phone.hear({ type: "conversation.item.input_audio_transcription.completed", transcript }),
		drop: () => {
			const call = phone.calls.at(-1);
			call.connectionState = "failed";
			call.onconnectionstatechange?.();
		},
		count: (type) => phone.sent.filter((e) => e.type === type).length,
		/** What voice mode was told about pi, by words in it. */
		told: (words) => phone.sent.filter((e) => e.item?.content?.[0].text.includes(words)).length,
		state: () => document.querySelector("#voice").dataset.state,
		text: (id) => document.getElementById(id).textContent,
		card: () => (document.querySelector("#vAsk").hidden ? null : document.querySelector("#vAsk").innerText.split("\n").filter(Boolean)),
		press: (words) => [...document.querySelectorAll("#vAsk button")].find((b) => b.textContent === words).click(),
		/** What of the phone voice mode still has. */
		has: () => ({
			open: !document.querySelector("#voice").hidden || document.body.classList.contains("voice-on"),
			microphones: mic.on(),
			locks: phone.locks,
			calls: phone.calls.filter((c) => c.connectionState !== "closed").length,
			audio: phone.audios.filter((a) => !a.paused).length,
			buttons: Object.keys(phone.buttons).filter((a) => phone.buttons[a] && a !== "voiceactivity").sort().join(),
			session: navigator.audioSession.type,
		}),
	});
	Object.defineProperty(navigator, "wakeLock", {
		value: {
			request: async () => {
				log.push("wake lock");
				if (phone.slowLock) await new Promise((r) => (phone.lock = r));
				phone.locks++;
				return { release: async () => void phone.locks-- };
			},
		},
	});
	Object.defineProperty(navigator, "audioSession", { value: { type: "auto" } });
	navigator.mediaSession.setActionHandler = (action, handler) => void (phone.buttons[action] = handler);
	window.Audio = new Proxy(window.Audio, {
		construct(T, args) {
			log.push("audio element");
			phone.audios.push(Reflect.construct(T, args));
			return phone.audios.at(-1);
		},
	});
	const { speak } = speechSynthesis;
	speechSynthesis.speak = (u) => {
		log.push(`speech in ${window.event?.type}`);
		if (u.text) phone.spoken.push(u.text);
		speak(u);
	};
	const remote = document.querySelector("#vRemote");
	let volume = 1;
	Object.defineProperty(remote, "volume", { get: () => volume, set: (v) => phone.volumes.push([(volume = v), performance.now()]) });
	window.RTCPeerConnection = class {
		connectionState = "new";
		constructor() {
			phone.calls.push(this);
		}
		check() {
			if (this.connectionState === "closed") throw new DOMException("The call is closed", "InvalidStateError");
		}
		addTrack(track) {
			this.track = track;
		}
		createDataChannel() {
			return (this.channel = {
				readyState: "connecting",
				send: (d) => phone.sent.push({ ...JSON.parse(d), at: performance.now() }),
				close() {
					this.readyState = "closed";
				},
			});
		}
		async createOffer() {
			this.check();
			return { type: "offer", sdp: "offer" };
		}
		async setLocalDescription() {
			this.check();
		}
		async setRemoteDescription() {
			this.check();
			this.connectionState = "connected";
			this.ontrack?.({ streams: [new MediaStream([this.track.clone()])] });
			setTimeout(() => {
				if (this.connectionState === "closed") return;
				this.channel.readyState = "open";
				this.channel.onopen?.(new Event("open"));
				phone.hear({ type: "session.created", session: { audio: { input: { turn_detection: { type: "semantic_vad", eagerness: "low" } } } } });
			});
		}
		close() {
			this.connectionState = "closed";
		}
	};
}
const NOTHING = { open: false, microphones: 0, locks: 0, calls: 0, audio: 0, buttons: "", session: "auto" };
const EVERYTHING = { open: true, microphones: 1, locks: 1, calls: 1, audio: 1, buttons: "pause,play,togglemicrophone", session: "play-and-record" };
/** Voice mode on a page. */
async function voice(page) {
	await page.evaluate(microphone);
	await page.evaluate(headset);
	// Not the first time: no introduction.
	await page.evaluate(() => localStorage.setItem("pilark-voice-intro", "1"));
	const is = (state) => page.waitForFunction((s) => phone.state() === s, {}, state);
	return {
		is,
		has: () => page.evaluate(() => phone.has()),
		/** From the composer's button, until it listens. */
		async start() {
			await page.tap("#voiceBtn");
			await is("listening");
			await page.waitForFunction(() => phone.locks);
		},
		/** You talk for so long, then stop. */
		async talk(ms) {
			await page.evaluate(() => mic.talk(true));
			await sleep(ms);
			await page.evaluate(() => mic.talk(false));
		},
		card: (words) => page.waitForFunction((w) => (w === null ? !phone.card() : phone.card()?.join(" ").includes(w)), {}, words),
		/** The API's answer_question, as the model calls it. */
		tool: (name, args) => page.evaluate((name, args) => phone.hear({ type: "response.function_call_arguments.done", call_id: `c${Math.random()}`, name, arguments: JSON.stringify(args) }), name, args),
		click: (selector) => page.$eval(selector, (b) => b.click()),
	};
}
const DISTILLED = "In the report, make the totals use `add` instead of subtract, and round them to cents.";
/** Long enough to hold words. */
const TALK_MS = 900;

/** The list of closed sessions. */
function resume(page) {
	const rows = () => page.$$eval("#closedList .title", (l) => l.map((t) => t.textContent));
	return {
		rows,
		async openList() {
			await page.evaluate(() => document.querySelector("#sessionBtn").click());
			await page.evaluate(() => live.inSheet("Resume").click());
			assert.equal(await page.evaluate(() => live.title()), "Resume a session");
		},
		/** Taps a session by its name, or by the folder's. */
		tap: (name) => page.evaluate((n) => [...document.querySelectorAll("#closedList .row")].find((r) => r.querySelector(".title").textContent === n).click(), name),
		/** The one with this ID is on screen, loaded, without a sheet over it. */
		opened: (id) => page.waitForFunction((i) => window.Pilark.S.view?.sessionId === i && !window.Pilark.S.view.loading && document.querySelector("#sheet").hidden, { timeout: 15_000 }, id),
		toast: (words) => page.waitForFunction((w) => live.toasts().some((t) => t.includes(w)), {}, words),
		/** What it says in place of the sessions, or under them. */
		note: () => page.$eval(".sheet-state", (n) => (n.hidden ? "" : n.textContent.trim())),
		/** It shows these sessions, in this order. */
		async settledOn(...names) {
			const shown = await page.waitForFunction((n) => [...document.querySelectorAll("#closedList .title")].map((t) => t.textContent).join("|") === n, { timeout: 8000 }, names.join("|")).catch(() => null);
			if (!shown) assert.deepEqual(await rows(), names);
		},
	};
}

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

	/** Text you select in a block that is finished stays selected while pi writes the next ones, and after the message. */
	async writing({ page, say }) {
		say("turn");
		await page.waitForFunction(() => live.last()?.querySelectorAll(":scope > .md").length === 2);
		await page.evaluate(() => {
			window.md = [...live.last().querySelectorAll(":scope > .md")];
			window.words = md[0].querySelector("strong").firstChild;
			getSelection().setBaseAndExtent(words, 0, words, words.length);
			window.kept = [live.last(), words, live.last().querySelector("details.thinking")];
		});
		const state = () => page.evaluate(() => ({ same: kept.every((n) => n.isConnected), selected: getSelection().toString() }));
		const all = { same: true, selected: "a cent or two" };
		for (let i = 0, before = 0; i < 4; i++) {
			await page.waitForFunction((n) => md[1].textContent.length > n, {}, before);
			before = await page.evaluate(() => md[1].textContent.length);
			assert.deepEqual(await state(), all, `as the last block grows to ${before}`);
		}
		await page.waitForSelector("#transcript .tool .live");
		assert.deepEqual(await state(), all, "in the finished message");
		assert.equal(await page.evaluate(() => live.last().id.startsWith("i-s6") && md.every((n) => n.isConnected)), true);
		// Below, where the message grew, it followed.
		assert.equal(await page.evaluate(() => live.fromEnd()), 0);
	},

	/** Thinking: nothing is drawn while it is closed. Open, it is only added to, and it is the same row once it is finished. */
	async thinking({ page, say }) {
		await page.evaluate(() => {
			window.thoughts = () => live.last()?.querySelector("details.thinking");
			window.label = () => thoughts()?.querySelector("summary").textContent;
		});
		say("turn");
		await page.waitForFunction(() => label() === "Thinking");
		await page.evaluate(() => {
			window.changes = 0;
			window.row = thoughts();
			window.seen = new MutationObserver((l) => (changes += l.length));
			seen.observe(row, { childList: true, subtree: true, characterData: true, attributes: true });
		});
		await page.waitForFunction(() => live.last().querySelectorAll(":scope > .md").length === 2);
		assert.deepEqual(await page.evaluate(() => [changes, row.isConnected, row.children.length]), [0, true, 1], "closed: nothing is drawn");
		await page.waitForSelector("#transcript .tool .live");
		assert.deepEqual(await page.evaluate(() => [label(), row === thoughts(), row.open, !!row.querySelector(".md p")]), ["Thought", true, false, true]);
		say("turn end");
		await page.waitForSelector("#transcript .msg .tool .result");

		await page.waitForFunction(() => document.querySelector("#workBar").hidden);
		say("turn");
		await page.waitForFunction(() => label() === "Thinking");
		await page.evaluate(() => {
			window.row = thoughts();
			row.querySelector("summary").click();
		});
		await page.waitForFunction(() => row.querySelector(".thinking-live")?.textContent.startsWith("Each line is rounded"));
		await page.evaluate(() => {
			window.drawn = row.querySelector(".thinking-live");
			window.first = drawn.firstChild;
			getSelection().setBaseAndExtent(first, 0, first, 9);
		});
		for (let i = 0, before = 0; i < 4; i++) {
			await page.waitForFunction((n) => drawn.textContent.length > n, {}, before);
			before = await page.evaluate(() => drawn.textContent.length);
			assert.deepEqual(await page.evaluate(() => [row.open, first.isConnected, getSelection().toString()]), [true, true, "Each line"]);
		}
		await page.waitForSelector("#transcript .msg .tool.running .live");
		assert.deepEqual(await page.evaluate(() => [label(), row === thoughts(), row.open, !!row.querySelector(".md p"), !!row.querySelector(".thinking-live")]), ["Thought", true, true, true, false]);
	},

	/** A tool you opened stays open: from the call pi writes, through its output, to the end. One that opened by itself closes. */
	async running({ page, say, open }) {
		say("turn");
		await page.waitForSelector("[id^=t-stream-]");
		await page.evaluate(() => {
			for (const s of document.querySelectorAll("[id^=t-stream-] summary")) s.click();
			window.card = () => live.last().querySelector(":scope > .tool");
		});
		await page.waitForFunction(() => card().querySelector(".args pre").textContent.includes("src/part_5"));
		assert.equal(await page.evaluate(() => card().id.startsWith("t-stream-") && card().open && card().querySelector(".args").open), true, "while pi writes the call");
		await page.waitForSelector("[id^=t-t-] .live");
		await page.evaluate(() => (window.step = card()));
		const grown = async (n) => {
			await page.waitForFunction((n) => step.querySelector(".live").textContent.split("\n").length >= n, {}, n);
			assert.deepEqual(await page.evaluate(() => [step.isConnected, step.open, step.querySelector(".args").open]), [true, true, true], `with ${n} lines`);
		};
		await grown(3);
		await grown(5);
		say("turn end");
		await page.waitForSelector("[id^=t-t-] .result");
		await settled(page);
		assert.deepEqual(await page.evaluate(() => [step.isConnected, step.open, step.className]), [true, true, "tool"], "once it ended");

		await page.waitForFunction(() => document.querySelector("#workBar").hidden);
		const ended = () => page.waitForFunction(() => document.querySelector("#workBar").hidden && card().querySelector(".result"));
		say("turn");
		await page.waitForFunction(() => card()?.querySelector(".live") && card() !== step);
		assert.equal(await page.evaluate(() => card().open), true, "its first words open it");
		say("turn end");
		await ended();
		await settled(page);
		assert.equal(await page.evaluate(() => card().open), false, "nobody opened it");

		// Without its message in the list: below it while it runs, then in it.
		say("work");
		await page.waitForSelector("#t-t9 .live");
		await open("f-web");
		await open("f-api");
		await page.waitForSelector("#liveTools > #t-t9.running .live");
		assert.match(await page.$eval("#t-t9", (d) => d.textContent), /Running.*gh pr create --fill.*Creating pull request/s);
		await page.evaluate(() => document.querySelector("#t-t9 > summary").click());
		await settled(page);
		await page.evaluate(() => document.querySelector("#t-t9 > summary").click());
		await settled(page);
		say("done");
		await page.waitForSelector("#transcript > #t-t9 .result");
		await settled(page);
		assert.deepEqual(await page.evaluate(() => [document.querySelector("#t-t9").open, document.querySelectorAll("#t-t9").length, document.querySelector("#liveTools").childElementCount]), [true, 1, 0]);
	},

	/** You open a session in which pi is writing: what it wrote so far is there, and goes on. */
	async joining({ page, say, open }) {
		say("turn");
		await page.waitForFunction(() => live.last()?.querySelectorAll(":scope > .md").length === 2);
		await open("f-web");
		await sleep(200);
		assert.deepEqual(await page.$$eval("#transcript > *, #liveTools > *", (l) => l.map((n) => n.id)), ["i-w1"], "nothing of it in the other session");
		await open("f-api");
		const text = () => page.evaluate(() => [...live.last().children].map((n) => n.textContent.trim()));
		const before = await text();
		assert.equal(before[0], "The totals drift by a cent or two. I check where that starts.");
		assert.equal(before[1], "Thinking");
		assert.ok(before[2].startsWith("It starts in add(): it rounds each line"), before[2]);
		await page.waitForFunction((n) => live.last().children[2].textContent.length > n + 20, {}, before[2].length);
		await page.evaluate(() => live.last().querySelector("details.thinking > summary").click());
		await page.waitForFunction(() => live.last().querySelector(".thinking-live")?.textContent.length > 1000); // all of it, though it came before
		await page.waitForSelector("#transcript .tool.running .live");
		assert.equal(await page.$$eval("#transcript > [id^=i-s6]", (l) => l.length), 1);
		assert.equal(await page.evaluate(() => live.last().children.length), 4);
		assert.equal(await page.evaluate(() => live.last().querySelector("details.thinking").open), true);
	},

	/** The transcript loads again while pi writes, or a new session starts: what pi still says about the message is ignored. */
	async resetting({ page, say }) {
		for (const cmd of ["compact", "renew"]) {
			say("turn");
			await page.waitForFunction(() => live.last()?.id.startsWith("i-s6") && live.last().children.length >= 2);
			await page.evaluate(() => {
				window.old = live.last();
				window.view = window.Pilark.S.view;
			});
			say(cmd);
			// The text goes on after it, for a while: the last block hasn't started.
			await page.waitForFunction(() => window.Pilark.S.view !== view && !window.Pilark.S.view?.loading && !old.isConnected);
			const items = () => page.$$eval("#transcript > *, #liveTools > *", (l) => l.map((n) => n.id));
			const after = await items();
			assert.ok(cmd === "renew" ? !after.length : after.length && !after.some((id) => id.startsWith("i-s6")), `${cmd}: ${after}`);
			await sleep(cmd === "compact" ? 3500 : 4000); // until the message would be finished
			assert.deepEqual(await items(), after, `after ${cmd}`);
		}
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

	/** The connection drops while you read, and comes back: you are where you were. */
	async reconnecting({ page, say, open, heard }) {
		/** Drops the event stream and the requests on their way; `meanwhile` happens before the phone is back, and `loaded` waits for the transcript. */
		const reconnect = async (meanwhile, loaded = true) => {
			const view = await page.evaluateHandle(() => {
				streams.offline = true;
				for (const c of streams.open) c.abort();
				return window.Pilark.S.view;
			});
			await page.waitForFunction(() => !window.Pilark.S.online);
			await settled(page);
			await meanwhile?.();
			await page.evaluate(() => (streams.offline = false));
			await page.waitForFunction((v, wait) => window.Pilark.S.online && window.Pilark.S.view !== v && (!wait || !window.Pilark.S.view.loading), {}, view, loaded);
			await settled(page);
		};
		const same = (now, before, when) => assert.ok(Math.abs(now - before) <= 1, `${when}: moved from ${before} to ${now}`);
		await page.evaluateOnNewDocument(network);
		await page.reload();
		await page.waitForFunction(() => window.Pilark?.S.agents.has("f-api"));
		await open("f-api");
		say("keep");

		await reconnect(async () => say("doc"));
		assert.equal(await page.evaluate(() => live.fromEnd()), 0, "at the end it stays at the end");

		await page.evaluate(() => (live.scroller().scrollTop -= 500));
		await settled(page);
		let before = await page.evaluate(() => live.top("#i-a3"));
		await reconnect(async () => say("doc two"));
		assert.match(await page.$eval("#transcript", (n) => n.textContent), /Edited 2 files/);
		same(await page.evaluate(() => live.top("#i-a3")), before, "with news below");
		const items = await page.$$eval("#transcript > *", (l) => l.length);
		say("doc");
		await page.waitForFunction((n) => document.querySelectorAll("#transcript > *").length > n, {}, items);
		await settled(page);
		same(await page.evaluate(() => live.top("#i-a3")), before, "and it doesn't follow");

		// It drops again while the transcript loads.
		say("slow");
		await reconnect(null, false);
		await page.waitForFunction(() => window.Pilark.S.view.loading);
		await reconnect(null, false);
		say("slow off");
		await page.waitForSelector("#i-a3");
		await page.waitForSelector("#i-u1 .thumb img"); // drawn after the transcript, at its own height
		await settled(page);
		same(await page.evaluate(() => live.top("#i-a3")), before, "after a drop while it loads");

		// In the message pi is writing, which is finished, with another id, when the phone is back.
		await page.tap("#jumpBtn");
		say("write");
		await page.waitForFunction(() => live.last().querySelectorAll("h2, h3, h4").length >= 3);
		await page.evaluate(() => {
			live.scroller().scrollTop -= 200;
			window.where = () => Math.round([...live.last().querySelectorAll("h2, h3, h4")].find((h) => h.textContent === "Part 2").getBoundingClientRect().top);
		});
		await settled(page);
		before = await page.evaluate(() => where());
		const id = await page.evaluate(() => live.last().id);
		await reconnect(async () => {
			while (!heard().includes("written")) await sleep(100);
			say("saved");
		});
		assert.notEqual(await page.evaluate(() => live.last().id), id);
		same(await page.evaluate(() => where()), before, "in a message pi wrote");

		// In earlier messages, which the first part of the transcript doesn't have.
		say("long");
		await page.waitForFunction(() => window.Pilark.S.agents.has("f-long"));
		await open("f-long");
		await page.evaluate(() => document.querySelector("#olderBtn").click());
		await page.waitForFunction(() => document.querySelectorAll("#transcript .msg.user").length > 25);
		const first = await page.evaluate(() => {
			live.scroller().scrollTop = 900;
			return `#${document.querySelectorAll("#transcript .msg.user")[1].id}`;
		});
		await settled(page);
		before = await page.evaluate((s) => live.top(s), first);
		await reconnect();
		same(await page.evaluate((s) => live.top(s), first), before, "in earlier messages");

		await open("f-web");
		await open("f-long");
		assert.equal(await page.evaluate(() => live.fromEnd()), 0, "a session you open is at its end");

		// Another session in the same pi isn't what you were reading: it opens at its end, with only its last part.
		await open("f-api");
		await page.evaluate(() => (live.scroller().scrollTop -= 500));
		await settled(page);
		say("resume");
		await page.waitForSelector("#i-l71u");
		await settled(page);
		assert.equal(await page.evaluate(() => live.fromEnd()), 0, "another session is at its end");
		assert.equal(await page.evaluate(() => window.Pilark.S.view.start), 380, "only its last 120 items are loaded");
	},

	/** An image above what you read takes its own height once it is there: what you read stays in place. */
	async image({ page, open }) {
		await page.evaluateOnNewDocument(() => {
			const { decode } = HTMLImageElement.prototype;
			const shown = new Promise((r) => (window.showImages = r));
			HTMLImageElement.prototype.decode = function () {
				return shown.then(() => decode.call(this));
			};
		});
		await page.reload();
		await page.waitForFunction(() => window.Pilark?.S.agents.has("f-api"));
		await open("f-api");
		await page.evaluate(() => {
			live.scroller().style.overflowAnchor = "none"; // Chrome keeps it in place by itself, Safari doesn't
			live.scroller().scrollTop -= 150;
		});
		await settled(page);
		const look = () => page.evaluate(() => ({ top: live.top("#i-a3"), height: document.querySelector("#i-u1").offsetHeight, end: document.querySelector("#i-u1").getBoundingClientRect().bottom - live.scroller().getBoundingClientRect().top }));
		const before = await look();
		assert.ok(before.end < 0, "the image is above the view");
		await page.evaluate(() => window.showImages());
		await page.waitForSelector("#i-u1 .thumb img");
		await settled(page);
		const after = await look();
		assert.notEqual(after.height, before.height);
		assert.ok(Math.abs(after.top - before.top) <= 1, `moved from ${before.top} to ${after.top}`);
	},

	/** A table wider and longer than the screen: it scrolls sideways in itself, and its header stays while you scroll past it. */
	async tables({ page, say }) {
		// While pi writes: the table gets rows, then the text goes on below it.
		say("table");
		await page.waitForFunction(() => live.last().querySelectorAll("table tr").length > 5);
		await page.evaluate(() => {
			window.table = live.last().querySelector("table");
			window.words = table.tBodies[0].rows[0].cells[0].firstChild;
			table.scrollLeft = 150;
			getSelection().setBaseAndExtent(words, 0, words, words.length);
		});
		const kept = () => page.evaluate(() => [table.isConnected, table.scrollLeft, getSelection().toString()]);
		for (const rows of [15, 30, 41]) {
			await page.waitForFunction((n) => table.rows.length >= n, {}, rows);
			assert.deepEqual(await kept(), [true, 150, "Month 1"], `with ${rows} rows`);
		}
		await page.waitForFunction(() => live.last().querySelector("pre"));
		assert.deepEqual(await kept(), [true, 150, "Month 1"], "text below it");
		await page.waitForFunction(() => document.querySelector("#workBar").hidden);
		assert.deepEqual(await kept(), [true, 150, "Month 1"], "finished");
		// The keyboard's focus isn't under the header.
		const focused = await page.evaluate(async () => {
			const top = () => live.scroller().getBoundingClientRect().top;
			const link = table.tBodies[0].rows[20].querySelector("a");
			live.scroller().scrollTop += link.getBoundingClientRect().top - top() - 5;
			await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
			link.focus();
			await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
			return link.getBoundingClientRect().top >= table.tHead.getBoundingClientRect().bottom;
		});
		assert.equal(focused, true, "a link that gets the focus");
		// Drawn bit by bit, it is what a loaded message with the same text (after the table) has at once.
		const [drawn, loaded] = await page.evaluate(() => [live.last(), document.querySelector("#i-a3")].map((m) => m.querySelector(".md").innerHTML));
		assert.equal(drawn.slice(drawn.indexOf("</table>") + 8), loaded);

		/** Makes the first table in `box` big, scrolls it sideways, then to its middle and its end. */
		const check = (box, table) =>
			page.evaluate(
				async (box, table) => {
					const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
					box = document.querySelector(box);
					table = document.querySelector(table);
					for (const row of table.rows) while (row.cells.length < 6) row.append(row.cells[1].cloneNode(true));
					const body = table.tBodies[0];
					while (body.rows.length < 60) body.append(body.rows[0].cloneNode(true));
					const head = table.tHead.rows[0].cells[3];
					const y = (el) => el.getBoundingClientRect().top;
					const edge = () => y(box) + box.clientTop;
					const by = async (px) => ((box.scrollTop += px), await frames());
					await by(y(table) - edge() - 40);
					const above = y(head) - y(table);
					table.scrollLeft = 150;
					await by(700);
					const at = head.getBoundingClientRect();
					const cell = body.rows[30].cells[3].getBoundingClientRect();
					const middle = {
						stuck: Math.abs(at.top - edge()) < 1,
						over: document.elementFromPoint(at.left + 20, at.top + at.height / 2) === head,
						aligned: at.left === cell.left && at.width === cell.width,
					};
					await by(table.getBoundingClientRect().bottom - edge() + 20);
					const { left, bottom } = table.getBoundingClientRect();
					const after = document.elementFromPoint(left + 20, bottom + 4);
					return {
						above,
						sideways: table.scrollLeft,
						narrowest: Math.min(...[...table.rows[0].cells].map((c) => c.offsetWidth)) >= 120,
						fits: box.scrollWidth === box.clientWidth,
						...middle,
						gone: !table.contains(after),
						still: table.scrollTop,
					};
				},
				box,
				table,
			);
		const good = { above: 1, sideways: 150, narrowest: true, fits: true, stuck: true, over: true, aligned: true, gone: true, still: 0 };
		assert.deepEqual(await check("#scroller", "#transcript .md table"), good, "in the transcript");
		await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
		await page.evaluate(() => document.querySelector(".tool-open").click());
		await page.waitForSelector(".doc-body table");
		await page.evaluate(() => Promise.all(document.querySelector(".sheet-panel").getAnimations().map((a) => a.finished)));
		assert.deepEqual(await check(".doc-body", ".doc-body table"), good, "in a document, with reduced motion");
	},

	/** Load earlier messages, until all 500 items are there. */
	async older({ page, say, open }) {
		// Opened before the phone knows it, as from a notification: nothing of the other session stays, and it loads once it is there.
		await page.evaluate(() => window.Pilark.openAgent("f-long"));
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

	/** A computer that doesn't answer for a moment: a session loads after all, and no device counts as revoked. */
	async failing({ page, open, errors }) {
		const cut = (request) => (request.url().endsWith("/api/rpc") ? request.abort() : request.continue());
		const down = async (on) => {
			if (on) page.on("request", cut);
			await page.setRequestInterception(on);
			if (!on) page.off("request", cut);
		};
		const fail = async () => {
			await open("f-web");
			await down(true);
			await page.evaluate(() => window.Pilark.openAgent("f-api"));
			await page.waitForSelector("#empty .btn");
			assert.match(await page.$eval("#empty", (n) => n.textContent), /^Could not load the session/);
			await down(false);
		};
		await fail();
		await page.tap("#empty .btn");
		await page.waitForSelector("#i-a3");
		await fail();
		await open("f-api"); // chosen in the list again

		page.on("dialog", (d) => d.accept());
		const row = (words) => page.evaluate((w) => [...document.querySelectorAll("#sheetBody .row")].find((r) => r.textContent.includes(w)).click(), words);
		await page.tap("#menuBtn");
		await row("Manage devices");
		// The menu, open until they are loaded, has "Unpair this device".
		await page.waitForFunction(() => document.querySelector("#sheetTitle")?.textContent === "Devices" && document.querySelector("#sheetBody").textContent.includes("this device"));
		await down(true);
		await row("this device");
		await page.waitForSelector(".toast.error");
		assert.equal(await page.evaluate(() => !!window.Pilark.S.device && document.querySelector("#sheetTitle").textContent), "Devices", "still paired");
		// Clicks: a tap can miss what is still sliding in.
		await page.evaluate(() => (document.querySelector(".sheet-close").click(), document.querySelector("#menuBtn").click()));
		await row("Unpair this device");
		await page.waitForFunction(() => document.querySelector("#empty").textContent.includes("Unpaired on this phone only"));
		await down(false);
		// The requests it cut.
		assert.ok(errors.splice(0).every((e) => e.includes("ERR_FAILED")));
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

	/** Whatever a session does, and in another session, your text, its cursor and the focus stay. */
	async typing({ page, say, open }) {
		await page.type("#input", "Round the totals to cents");
		const height = await page.evaluate(() => {
			window.field = document.querySelector("#input");
			field.setSelectionRange(10, 16);
			return field.offsetHeight;
		});
		const kept = async (when) => {
			const now = await page.evaluate(() => [field.isConnected, field.value, field.selectionStart, field.selectionEnd, document.activeElement?.id, field.readOnly, field.offsetHeight, live.lastButton()]);
			assert.deepEqual(now, [true, "Round the totals to cents", 10, 16, "input", false, height, "sendBtn"], when);
		};
		const hint = () => page.$eval("#input", (i) => i.placeholder);
		await kept("typed");
		assert.equal(await hint(), "Message api");
		say("work");
		await page.waitForFunction(() => !document.querySelector("#workBar").hidden && document.querySelector("#workText").textContent.startsWith("Running"));
		await kept("pi works");
		assert.equal(await hint(), "Steer pi");
		const seconds = await page.$eval("#workText", (t) => t.textContent);
		await page.waitForFunction((t) => document.querySelector("#workText").textContent !== t, {}, seconds);
		await kept("the seconds count");
		say("ask");
		await page.waitForSelector("#prompts .prompt");
		await kept("pi asks");
		assert.equal(await page.$eval("#workBar", (b) => b.hidden), true);
		say("answer");
		await page.waitForFunction(() => !document.querySelector("#prompts .prompt"));
		say("done");
		await page.waitForSelector("#t-t9 .result");
		await kept("pi is done");
		say("compact");
		await page.waitForFunction(() => document.querySelector("#workBar").classList.contains("only"));
		await kept("pi compacts");
		await page.waitForFunction(() => document.querySelector("#workBar").hidden);
		await kept("the transcript loaded again");
		await open("f-web");
		await kept("another session");
		await open("f-api");
		say("renew");
		await page.waitForFunction(() => document.querySelector("#sendBtn").disabled);
		await kept("pi is away for a moment");
		await page.waitForFunction(() => !document.querySelector("#sendBtn").disabled && document.querySelector("#empty").textContent.includes("Nothing here yet"));
		await kept("a new session");
	},

	/** A session you close makes room for the next one as soon as its pi has quit; one that quits by itself may come back. */
	async closing({ page, say, open, heard }) {
		page.on("dialog", (d) => d.accept());
		await page.evaluate(() => live.write("One more thing"));
		const sub = () => page.evaluate(() => document.querySelector("#sessionSub").textContent);
		await page.evaluate(() => {
			window.subs = [];
			new MutationObserver(() => subs.push(document.querySelector("#sessionSub").textContent)).observe(document.querySelector("#sessionSub"), { childList: true, characterData: true, subtree: true });
			live.menu("Close session");
		});
		await page.waitForFunction(() => document.querySelector("#sessionSub").textContent === "Closing…");
		const from = Date.now();
		// Nothing more goes to it, also not with Enter; what you wrote stays.
		const off = await page.evaluate(() => {
			document.querySelector("#input").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true }));
			document.querySelector("#menuBtn").click();
			const row = live.inSheet("Close session").disabled;
			document.querySelector(".sheet-close").click();
			return [document.querySelector("#sendBtn").disabled, row];
		});
		assert.deepEqual(off, [true, true]);
		await page.waitForFunction(() => window.Pilark.S.view?.agent !== "f-api" && window.Pilark.S.view && !window.Pilark.S.view.loading);
		assert.ok(Date.now() - from < 4000, `the next session after ${Date.now() - from} ms`);
		assert.deepEqual(await page.evaluate(() => [window.Pilark.S.agents.has("f-api"), subs.some((t) => t.includes("Reconnecting")), live.toasts().some((t) => t.includes("stopped sharing"))]), [false, false, false]);
		assert.deepEqual(await page.evaluate(() => [document.querySelector("#input").value, live.toasts().includes("This session is closing.")]), ["One more thing", true]);
		assert.ok(!heard().includes("One more thing"), "not sent");

		// It quits by itself: the app waits for it.
		say("back");
		await page.waitForFunction(() => window.Pilark.S.agents.has("f-api"));
		await open("f-api");
		say("quit");
		await page.waitForFunction(() => window.Pilark.S.leaving.has("f-api"));
		assert.equal(await sub(), "Reconnecting…");
	},

	/** Closing sessions from the list comes back to it, where you were, also when it was the session on screen. */
	async tidying({ page, say }) {
		page.on("dialog", (d) => d.accept());
		say("many");
		await page.waitForFunction(() => window.Pilark.S.agents.has("f-many6"));
		const list = () => page.evaluate(() => [live.title(), document.querySelector(".sheet-search input")?.value, document.querySelector("#sessionsList")?.scrollTop]);
		const row = (agent) => `#sessionsList .row-wrap[data-agent="${agent}"]`;
		const close = async (agent) => {
			await page.evaluate((r) => document.querySelector(`${r} .row-more`).click(), row(agent));
			await page.evaluate(() => live.inSheet("Close session").click());
			await page.waitForFunction((r) => document.querySelector(`${r} .sub`)?.textContent.includes("Closing…"), {}, row(agent));
			assert.equal(await page.evaluate((r) => document.activeElement === document.querySelector(`${r} .row`), row(agent)), true, "the focus is on its row");
		};
		const gone = (agent) => page.waitForFunction((r) => !document.querySelector(r), {}, row(agent));

		await page.evaluate(() => document.querySelector("#sessionBtn").click());
		const scroll = await page.evaluate(() => ((document.querySelector("#sessionsList").scrollTop = 60), document.querySelector("#sessionsList").scrollTop));
		assert.ok(scroll > 0, "the list scrolls");
		await close("f-many6");
		assert.deepEqual(await list(), ["Sessions", "", scroll]);
		await gone("f-many6");
		assert.equal(await page.evaluate(() => window.Pilark.S.view.agent), "f-api");

		// Once it's gone, the focus is on the row that took its place, in sight.
		const next = await page.evaluate(() => {
			const rows = [...document.querySelectorAll("#sessionsList .row-wrap")].slice(-2).map((r) => r.dataset.agent);
			document.querySelector("#sessionsList").scrollTop = 9999;
			return rows;
		});
		await close(next[0]);
		await gone(next[0]);
		const focus = () =>
			page.evaluate(() => {
				const [row, list] = [document.activeElement, document.querySelector("#sessionsList")].map((e) => e.getBoundingClientRect());
				return [document.activeElement.closest(".row-wrap")?.dataset.agent, row.top >= list.top - 1 && row.bottom <= list.bottom + 1];
			});
		await page.waitForFunction((a) => document.activeElement.closest(".row-wrap")?.dataset.agent === a, {}, next[1]);
		assert.deepEqual(await focus(), [next[1], true]);

		// The one on screen: the next opens behind the list, which marks it.
		await close("f-api");
		await gone("f-api");
		await page.waitForFunction(() => document.querySelector("#sessionsList .row-wrap.current")?.dataset.agent === window.Pilark.S.view?.agent);
		assert.equal((await list())[0], "Sessions");

		// What you searched for stays; opened again later, the list starts afresh.
		await page.focus(".sheet-search input");
		await page.keyboard.type("the");
		const found = await page.$eval("#sessionsList .row-wrap", (r) => r.dataset.agent);
		await close(found);
		assert.deepEqual((await list()).slice(0, 2), ["Sessions", "the"]);
		await gone(found);
		await page.evaluate(() => (document.querySelector(".sheet-close").click(), document.querySelector("#sessionBtn").click()));
		assert.deepEqual(await list(), ["Sessions", "", 0]);

		// A name the search doesn't find: the search goes, and the session you renamed is there.
		const rename = async (agent, name) => {
			await page.evaluate((r) => document.querySelector(`${r} .row-more`).click(), row(agent));
			await page.evaluate((n) => ((document.querySelector("#sheetBody .field input").value = n), live.inSheet("Save").click()), name);
			await page.waitForFunction(() => live.title() === "Sessions");
		};
		const named = await page.$eval("#sessionsList .row-wrap:not(.current)", (r) => r.dataset.agent);
		await rename(named, "qqq");
		await page.focus(".sheet-search input");
		await page.keyboard.type("qqq");
		await rename(named, "zzz");
		assert.equal((await list())[1], "");
		assert.deepEqual(await focus(), [named, true]);

		// You closed the sheet before the answer came: the list doesn't open by itself.
		const last = await page.$eval("#sessionsList .row-wrap:not(.current)", (r) => r.dataset.agent);
		await page.evaluate((r) => {
			document.querySelector(`${r} .row-more`).click();
			live.inSheet("Close session").click();
			document.querySelector(".sheet-close").click();
		}, row(last));
		await page.waitForFunction((a) => !window.Pilark.S.agents.has(a), {}, last);
		assert.equal(await page.$eval("#sheet", (s) => s.hidden), true);
	},

	/** Start a new session, on a computer's last pi, goes to that session: from another one, and from itself. */
	async renewing({ page, say }) {
		page.on("dialog", (d) => d.accept());
		say("box");
		await page.waitForFunction(() => live.inSheet("Add"));
		await page.evaluate(() => live.inSheet("Add").click());
		await page.waitForFunction(() => window.Pilark.S.agents.has("f-deploy"));
		await page.evaluate(() => document.querySelector(".sheet-close")?.click());
		await page.evaluate(() => window.Pilark.openAgent("f-api"));
		for (const from of ["f-api", "f-deploy"]) {
			assert.equal(await page.evaluate(() => window.Pilark.S.view.agent), from);
			const was = await page.evaluate(() => window.Pilark.S.agents.get("f-deploy").sessionId);
			say("close renew");
			await page.evaluate(() => document.querySelector("#sessionBtn").click());
			await page.evaluate(() => document.querySelector('#sessionsList .row-wrap[data-agent="f-deploy"] .row-more').click());
			await page.evaluate(() => live.inSheet("Start a new session").click());
			await page.waitForFunction(() => document.querySelector("#sheet").hidden && window.Pilark.S.view?.agent === "f-deploy");
			await page.waitForFunction((s) => (window.Pilark.S.agents.get("f-deploy")?.sessionId ?? s) !== s, {}, was);
			await page.waitForFunction(() => window.Pilark.S.view?.agent === "f-deploy" && document.querySelector("#empty").textContent.includes("Nothing here yet"));
		}
	},

	/** Closing the session on screen opens the idle one that was active last, wherever it is in the list, but not one that is closing too. */
	async leaving({ page, say }) {
		page.on("dialog", (d) => d.accept());
		const show = async (agent) => {
			await page.evaluate((a) => window.Pilark.openAgent(a), agent);
			await page.waitForFunction((a) => window.Pilark.S.view?.agent === a && !window.Pilark.S.view.loading, {}, agent);
		};
		const close = () => page.evaluate(() => live.menu("Close session"));
		const gone = (...agents) => page.waitForFunction((l) => l.every((a) => !window.Pilark.S.agents.has(a)), {}, agents);
		const next = () => page.waitForFunction(() => window.Pilark.S.view && window.Pilark.S.agents.has(window.Pilark.S.view.agent) && window.Pilark.S.view.agent).then((v) => v.jsonValue());

		// Only idle sessions are left, and the one that was active last (api) is the last to arrive.
		say("many");
		await page.waitForFunction(() => window.Pilark.S.agents.has("f-many6"));
		for (const agent of ["f-web", "f-infra"]) {
			await show(agent);
			await close();
		}
		await show("f-many0");
		say("quit");
		await gone("f-api", "f-web", "f-infra");
		say("back");
		await page.waitForFunction(() => [...window.Pilark.S.agents.keys()].at(-1) === "f-api");
		await close();
		await gone("f-many0");
		assert.equal(await next(), "f-api", "the one that was active last");

		// auth leaves first, while api, the most recent, is still closing: billing is next, without a stop at api.
		await show("f-many2");
		await close();
		await sleep(300);
		await show("f-api");
		await close();
		await show("f-many2");
		await page.evaluate(() => {
			window.names = [];
			new MutationObserver(() => names.push(document.querySelector("#sessionName").textContent)).observe(document.querySelector("#sessionName"), { childList: true, characterData: true, subtree: true });
		});
		await gone("f-many2", "f-api");
		assert.equal(await next(), "f-many1");
		assert.ok(!(await page.evaluate(() => names)).includes("api"), "not the one that closes too");
	},

	/** A session you close that goes on after all: its pi turned out to be the last one, or works on something new. */
	async staying({ page, say, open }) {
		page.on("dialog", (d) => d.accept());
		say("close renew");
		await page.evaluate(() => live.menu("Close session"));
		await page.waitForFunction(() => !window.Pilark.S.agents.has("f-api"));
		await page.waitForFunction(() => live.toasts().includes("api started a new session: it's the last pi there"));
		await page.evaluate(() => window.Pilark.openAgent("f-api"));
		await page.waitForFunction(() => document.querySelector("#empty").textContent.includes("Nothing here yet"));
		assert.ok(!(await page.evaluate(() => document.querySelector("#sessionSub").textContent)).includes("Closing"));
		await page.evaluate(() => live.menu("Close session"));
		await page.waitForFunction(() => document.querySelector("#sessionSub").textContent === "Closing…");
		say("work");
		await page.waitForFunction(() => document.querySelector("#sessionSub").textContent.startsWith("Working"));
	},

	/** The connection drops while a session loads, as when the pi that serves the app is closed: no error, it loads once it is back. */
	async dropping({ page, say, open, errors, box }) {
		// The end of a computer's event stream is noticed `late` ms after a request to it failed: either may come first.
		await page.evaluate(() => {
			window.late = 300;
			const { fetch } = window;
			window.fetch = async (url, o) => {
				const res = await fetch(url, o);
				if (!String(url).includes("/api/stream") || !res.body) return res;
				const reader = res.body.getReader();
				const wait = () => new Promise((r) => setTimeout(r, late));
				const read = () =>
					reader.read().then(
						async (part) => (part.done && (await wait()), part),
						async (e) => (await wait(), Promise.reject(e)),
					);
				return { ok: res.ok, status: res.status, body: { getReader: () => ({ read }) } };
			};
		});
		say("box");
		await page.waitForFunction(() => live.inSheet("Add"));
		await page.evaluate(() => live.inSheet("Add").click());
		await page.waitForFunction(() => window.Pilark.S.agents.has("f-deploy"));
		await page.evaluate(() => {
			window.failed = false;
			new MutationObserver(() => (failed ||= document.querySelector("#empty").textContent.includes("Could not load"))).observe(document.querySelector("#empty"), { childList: true, characterData: true, subtree: true });
		});
		say("slow");
		await sleep(200);
		await page.evaluate(() => window.Pilark.openAgent("f-deploy"));
		await page.waitForFunction(() => document.querySelector("#empty").textContent.includes("Loading"));
		say("box off");
		await sleep(1000);
		assert.deepEqual(await page.evaluate(() => [failed, document.querySelector("#empty").textContent.includes("Loading")]), [false, true]);
		say("slow off");
		say("box on");
		await page.waitForFunction(() => window.Pilark.S.view?.agent === "f-deploy" && !window.Pilark.S.view.loading, { timeout: 15_000 });
		assert.equal(await page.evaluate(() => failed), false);

		// It is back, but asking it for its sessions fails: that is said, with a way to try again.
		await page.evaluate(() => (window.late = 0));
		await open("f-web");
		say("slow");
		await sleep(200);
		await page.evaluate(() => window.Pilark.openAgent("f-deploy"));
		await page.waitForFunction(() => document.querySelector("#empty").textContent.includes("Loading"));
		say("box off");
		await sleep(500);
		await page.evaluate((box) => {
			const { fetch } = window;
			window.fetch = (url, o) => (String(url).includes(`${box}/api/rpc`) ? Promise.reject(new Error("no answer")) : fetch(url, o));
			window.answers = () => (window.fetch = fetch);
		}, box);
		say("slow off");
		say("box on");
		await page.waitForFunction(() => document.querySelector("#empty").textContent.includes("Could not load the session: no answer"), { timeout: 15_000 });
		await page.evaluate(() => (answers(), document.querySelector("#empty .btn").click()));
		await page.waitForFunction(() => !window.Pilark.S.view.loading);
		assert.deepEqual(errors.splice(0).filter((e) => !LOST.test(e)), []);
	},

	/** Voice mode or Send, never both or none; the focus goes with the swap, at once. Also when code writes the text. */
	async swapping({ page }) {
		const state = () => page.evaluate(() => [live.lastButton(), document.activeElement?.id]);
		await page.focus("#voiceBtn");
		assert.deepEqual(await state(), ["voiceBtn", "voiceBtn"]);
		const written = await page.evaluate(() => {
			live.write("One\ntwo\nthree");
			return [live.lastButton(), document.activeElement.id, document.querySelector("#input").offsetHeight > 80];
		});
		assert.deepEqual(written, ["sendBtn", "sendBtn", true], "before the call returns");
		assert.deepEqual(await page.evaluate(() => (live.write(" "), [live.lastButton(), document.activeElement.id])), ["voiceBtn", "voiceBtn"]);
		await page.evaluate(() => live.attach("a.bin", 10));
		await page.waitForFunction(() => live.lastButton() === "sendBtn");
		await page.focus("#attachments .att-x");
		await page.keyboard.press("Enter");
		assert.deepEqual(await state(), ["voiceBtn", "attachBtn"], "the last attachment removed");
		// A tap that doesn't take the focus, as on an iPhone: it stays in the text, with the keyboard.
		await page.evaluate(() => live.attach("b.bin", 10));
		await page.waitForSelector("#attachments .att-x");
		await page.focus("#input");
		await page.evaluate(() => document.querySelector("#attachments .att-x").click());
		assert.deepEqual(await state(), ["voiceBtn", "input"]);
		await page.focus("#input");
		await page.keyboard.type("Go on");
		assert.deepEqual(await state(), ["sendBtn", "input"]);
		await page.focus("#sendBtn");
		await page.keyboard.press("Enter");
		await page.waitForFunction(() => document.querySelector("#input").value === "");
		assert.equal((await state())[0], "voiceBtn", "sent");
	},

	/** Sending: what doesn't arrive stays, and what you sent goes where you sent it. */
	async sending({ page, say, open }) {
		const sent = (text) => page.evaluate((t) => [...document.querySelectorAll("#transcript .msg.user")].filter((m) => m.textContent.includes(t)).length, text);
		const box = () => page.evaluate(() => [document.querySelector("#input").value, document.querySelectorAll("#attachments .att").length, document.querySelector("#input").readOnly, document.querySelector("#sendBtn").getAttribute("aria-label")]);
		await page.type("#input", "Plot these");
		await page.evaluate(() => live.attach("fail.csv", 10));
		await page.waitForSelector("#attachments .file-chip");

		// A computer whose Pilark knows no files.
		await page.evaluate(() => {
			const { features } = window.Pilark.S;
			for (const [id, all] of features) (window.all ??= []).push([id, all]), features.set(id, new Set([...all].filter((f) => f !== "files")));
		});
		await page.tap("#sendBtn");
		await page.waitForFunction(() => live.toasts().some((t) => t.includes("runs an older Pilark; update it to send files")));
		assert.deepEqual(await box(), ["Plot these", 1, false, "Send"]);
		await page.evaluate(() => all.forEach(([id, f]) => window.Pilark.S.features.set(id, f)));
		assert.equal(await sent("Plot these"), 0);

		await page.tap("#sendBtn");
		await page.waitForFunction(() => document.querySelector("#sendBtn").classList.contains("sending"));
		say("doc"); // the session goes on meanwhile
		await page.waitForFunction(() => document.querySelectorAll(".tool-open").length > 1);
		assert.deepEqual(await box(), ["Plot these", 1, true, "Sending…"]);
		await page.waitForFunction(() => live.toasts().some((t) => t.includes("couldn't save fail.csv")));
		assert.deepEqual(await box(), ["Plot these", 1, false, "Send"], "after an error");
		await page.tap("#attachments .att-x");

		// Another session is opened while a file is still being read: the message goes where you tapped Send.
		await page.evaluate(() => {
			live.attach("late.bin", 6 * 1024 * 1024);
			document.querySelector("#sendBtn").click();
			window.Pilark.openAgent("f-web");
		});
		await page.waitForFunction(() => document.querySelector("#input").value === "" && !document.querySelector("#sendBtn").classList.contains("sending"));
		await settled(page);
		assert.equal(await sent("late.bin"), 0);
		await open("f-api");
		assert.equal(await sent("late.bin"), 1);

		// Cited while a message is on its way: only the quote stays.
		await page.evaluate(() => {
			live.write("Look at this");
			live.attach("notes.bin", 10);
		});
		await page.waitForSelector("#attachments .file-chip");
		await page.evaluate(() => {
			getSelection().selectAllChildren(document.querySelector("#i-a3 .md strong"));
			document.querySelector("#i-a3").scrollIntoView();
		});
		await page.waitForSelector("#citeBtn:not([hidden])");
		await page.evaluate(() => document.querySelector("#sendBtn").click());
		await page.waitForFunction(() => document.querySelector("#sendBtn").classList.contains("sending"));
		await page.evaluate(() => document.querySelector("#citeBtn").click());
		assert.match((await box())[0], /^Look at this\n\n> /);
		await page.waitForFunction(() => !document.querySelector("#sendBtn").classList.contains("sending"));
		await settled(page);
		assert.match((await box())[0], /^> /);
	},

	/** `/` shows pi's commands, for a finger and for the keyboard. */
	async commands({ page, open }) {
		const shown = () => page.$$eval("#suggest:not([hidden]) button .cmd", (l) => l.map((n) => n.textContent));
		const state = () => page.evaluate(() => [document.querySelector("#input").value, document.activeElement?.id, document.querySelector("#suggest").hidden]);
		await page.type("#input", "/");
		await page.waitForSelector("#suggest:not([hidden])");
		assert.deepEqual(await shown(), ["/review", "/compact"]);
		await page.keyboard.type("RE");
		assert.deepEqual(await shown(), ["/review"]);
		await page.tap("#suggest button");
		assert.deepEqual(await state(), ["/review ", "input", true]);
		await page.evaluate(() => live.write(""));
		await page.keyboard.type("/c");
		assert.deepEqual(await shown(), ["/compact"]);
		await open("f-web"); // asked again there
		await page.waitForSelector("#suggest:not([hidden])");
		for (let i = 0; i < 2; i++) {
			await page.keyboard.down("Shift");
			await page.keyboard.press("Tab");
			await page.keyboard.up("Shift");
		}
		assert.equal(await page.evaluate(() => document.activeElement.textContent.startsWith("/compact")), true);
		await page.keyboard.press("Enter");
		assert.deepEqual(await state(), ["/compact ", "input", true]);
		await page.keyboard.type("now");
		assert.deepEqual(await state(), ["/compact now", "input", true]);
	},

	/** Several questions: one goes, here or in the terminal, and what you typed into another stays. */
	async questions({ page, say, heard }) {
		const cards = () => page.$$eval("#prompts .prompt .ptitle", (l) => l.map((n) => n.textContent));
		const count = (n) => page.waitForFunction((n) => document.querySelectorAll("#prompts .prompt").length === n, {}, n);
		const news = () => page.evaluate(() => live.toasts().filter((t) => !t.startsWith("Paired")));
		say("ask");
		await count(1);
		say("type");
		await count(2);
		await page.type("#prompts input", "fix/cents");
		await page.evaluate(() => {
			window.field = document.querySelector("#prompts input");
			field.setSelectionRange(4, 9);
		});
		const kept = async (when) => assert.deepEqual(await page.evaluate(() => [field.isConnected, field.value, field.selectionStart, field.selectionEnd, document.activeElement === field, field.disabled]), [true, "fix/cents", 4, 9, true, false], when);
		say("pick");
		await count(3);
		await kept("another question came");
		say("answer");
		await count(2);
		await kept("one was answered in the terminal");
		assert.deepEqual(await cards(), ["What should the branch be called?", "Which branch should the PR target?"]);
		assert.deepEqual(await news(), ["Answered in the terminal"]);
		await page.tap("#prompts .pact.col button");
		await count(1);
		assert.deepEqual(await page.evaluate(() => [field.isConnected, field.value]), [true, "fix/cents"], "one was answered here");
		await page.focus("#prompts input");
		// Enter that ends a word being composed (Japanese, Chinese, Korean) isn't an answer yet.
		await page.evaluate(() => field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true })));
		await settled(page);
		assert.equal(await page.evaluate(() => field.disabled), false, "a word is still being composed");
		await page.keyboard.press("Enter");
		await count(0);
		assert.deepEqual(heard().match(/^answer .*/gm), ['answer f-api "main"', 'answer f-api "fix/cents"']);
		assert.ok((await news()).length <= 1, "an answer from here is no news");
	},

	/** Further up in the chat when pi asks: the arrow down stays between the chat's top and the question, and gives way where that has no room. */
	async arrows({ page, say }) {
		const count = (n) => page.waitForFunction((n) => document.querySelectorAll("#prompts .prompt").length === n, {}, n);
		const size = async (width, height) => {
			await page.setViewport({ ...page.viewport(), width, height });
			await page.evaluate(() => {
				const s = live.scroller();
				s.scrollTop = s.scrollHeight;
			});
			await settled(page);
			await page.evaluate(() => (live.scroller().scrollTop -= 400));
			await sleep(300);
		};
		/** Whether the arrow down shows, once the arrows and the cards rest. It never lies over anything but the chat. */
		const down = async (when) => {
			await settled(page);
			await sleep(300);
			const { arrow, up, chat, next } = await page.evaluate(() => {
				const box = (s) => document.querySelector(s)?.getBoundingClientRect().toJSON();
				return { arrow: box("#jumpBtn:not([hidden])"), up: box("#prevBtn:not([hidden])"), chat: box("#scroller"), next: box("#prompts .prompt") ?? box("#composer") };
			});
			if (!arrow) return false;
			assert.ok(arrow.top >= (up?.bottom ?? chat.top) && arrow.bottom <= Math.min(chat.bottom, next.top), `${when}: ${JSON.stringify({ arrow, up, chat, next })}`);
			assert.equal(Math.round(chat.bottom - arrow.bottom), 12, `${when}: just above what is below the chat`);
			return true;
		};
		/** The keyboard as iOS reports it: only the visual viewport shrinks. */
		const keyboard = (height) =>
			page.evaluate((kb) => {
				delete visualViewport.height;
				const seen = innerHeight - kb;
				if (kb) Object.defineProperty(visualViewport, "height", { configurable: true, get: () => seen });
				document.querySelector("#input")[kb ? "focus" : "blur"]({ preventScroll: true });
				visualViewport.dispatchEvent(new Event("resize"));
			}, height);
		const top = () => page.evaluate(() => live.top("#jumpBtn"));

		for (const [width, height] of [[390, 844], [320, 700], [1280, 800]]) {
			await size(width, height);
			assert.equal(await down(`${width} px`), true);
			const before = await top();
			say("ask");
			await count(1);
			assert.equal(await down(`${width} px, asked`), true);
			assert.ok((await top()) < before - 100, "it made room for the card");
			say("answer");
			await count(0);
			assert.equal(await down(`${width} px, answered`), true);
			assert.equal(await top(), before);
		}

		// Little room: the header, the other arrow and the card's buttons stay free, and it comes back with the room.
		await size(844, 390);
		const seen = [await down("landscape")];
		say("ask");
		await count(1);
		seen.push(await down("landscape, asked"));
		say("pick");
		await count(2);
		seen.push(await down("landscape, two questions"));
		say("answer");
		await count(1);
		say("answer");
		await count(0);
		seen.push(await down("landscape, answered"));
		assert.deepEqual(seen, [true, false, false, true]);
		// The strip of the chat that is left beside a question still scrolls to the end. Last, as a swipe may go on by itself.
		say("ask");
		await count(1);
		const strip = await (await page.$("#scroller")).boundingBox();
		for (let i = 0; i < 20 && (await page.evaluate(() => live.fromEnd() > 1)); i++) {
			const y = strip.y + strip.height - 4;
			await page.touchscreen.touchStart(400, y);
			for (let d = 20; d <= 160; d += 20) await page.touchscreen.touchMove(400, y - d);
			await page.touchscreen.touchEnd();
			await sleep(150);
		}
		assert.ok((await page.evaluate(() => live.fromEnd())) <= 1, "swiped to the end");
		say("answer");
		await count(0);

		await size(390, 844);
		await keyboard(336);
		const typing = [await down("typing")];
		say("ask");
		await count(1);
		typing.push(await down("typing, asked"));
		say("pick");
		await count(2);
		typing.push(await down("typing, two questions"));
		await keyboard(0);
		typing.push(await down("two questions"));
		say("answer");
		await count(1);
		assert.deepEqual(typing, [true, true, false, true]);
		await page.tap("#jumpBtn");
		await page.waitForFunction(() => document.querySelector("#jumpBtn").hidden && live.fromEnd() <= 1);
	},

	/** One of your messages with its sheet open: it is found again under its final id, and an edit stays when it can't be sent any more. */
	async message({ page, say, open, heard }) {
		const send = async (text) => {
			await page.evaluate((t) => live.write(t), text);
			await page.tap("#sendBtn");
			await page.waitForFunction((t) => [...document.querySelectorAll("#transcript .msg.user .utext")].at(-1)?.textContent === t, {}, text);
		};
		const openSheet = () => page.evaluate(() => [...document.querySelectorAll("#transcript .msg.user .utext")].at(-1).click());
		const row = (title) => page.evaluate((t) => [...document.querySelectorAll("#sheetBody .row")].find((r) => r.querySelector(".title").textContent === t).click(), title);
		const note = () => page.evaluate(() => document.querySelector(".sheet-gone:not([hidden])")?.textContent ?? "");
		const noted = (words) => page.waitForFunction((w) => document.querySelector(".sheet-gone:not([hidden])")?.textContent.includes(w), {}, words);

		await send("Check the rounding");
		const before = await page.evaluate(() => live.last().id);
		await openSheet();
		say("saved");
		await page.waitForFunction((id) => !document.getElementById(id) && live.last()?.id === `i-e${id.slice(2)}`, {}, before);
		assert.deepEqual([await note(), await page.$$eval("#sheetBody .row", (l) => l.filter((r) => r.disabled).length)], ["", 0], "it has its final id");
		say("work");
		await page.waitForFunction(() => document.querySelector("#sheetBody .sub").textContent.startsWith("Stops pi"));
		await row("Redo from here");
		assert.equal(await page.$eval("#sheetBody .sub", (n) => n.textContent), " Going back…");
		await page.waitForFunction(() => document.querySelector("#sheet").hidden);
		assert.match(heard(), /^redo f-api "Check the rounding"/m);
		// The sheet can close before the transcript has loaded again, with the message under its new id.
		await page.waitForFunction(() => [...document.querySelectorAll("#transcript .msg.user")].at(-1)?.id.startsWith("i-r"));
		say("done");
		const redos = () => heard().match(/^redo /gm).length;

		// The words have the focus before the tap ends, or the phone wouldn't bring up its keyboard.
		const edit = async () => {
			await openSheet();
			const at = await page.evaluate(() => {
				[...document.querySelectorAll("#sheetBody .row")].find((r) => r.textContent.startsWith("Edit and redo")).click();
				window.field = document.querySelector("#sheetBody textarea");
				return [document.activeElement === field, field.selectionStart, field.value.length];
			});
			assert.deepEqual(at, [true, at[2], at[2]]);
			await page.keyboard.type(" again");
			await page.evaluate(() => {
				const files = new DataTransfer();
				for (const name of ["a.bin", "b.bin"]) files.items.add(new File([new Uint8Array(10)], name));
				const input = document.querySelector("#sheetBody input[type=file]");
				input.files = files.files;
				input.dispatchEvent(new Event("change", { bubbles: true }));
			});
			await page.waitForFunction(() => document.querySelectorAll("#sheetBody .att").length === 2);
		};
		const kept = () => page.evaluate(() => [field.isConnected, field.value, document.querySelectorAll("#sheetBody .att").length, document.querySelector("#sheetBody .btn.primary").disabled]);
		await edit();
		// The focus stays in the strip, and then goes to what adds another.
		const focus = () => page.evaluate(() => document.activeElement.getAttribute("aria-label") ?? document.activeElement.textContent);
		await page.focus("#sheetBody .att-x[aria-label='Remove b.bin']");
		await page.keyboard.press("Enter");
		assert.equal(await focus(), "Remove a.bin");
		await page.keyboard.press("Enter");
		assert.equal(await focus(), "Add image or file");

		// A pasted image is attached, here as in the composer; pasted text is left to the browser.
		const paste = (sel, image) =>
			page.evaluate(
				async ([sel, image]) => {
					const clipboardData = new DataTransfer();
					if (image) {
						const c = Object.assign(document.createElement("canvas"), { width: 4, height: 4 });
						c.getContext("2d").fillRect(0, 0, 4, 4);
						clipboardData.items.add(new File([await new Promise((r) => c.toBlob(r))], "image.png", { type: "image/png" }));
					} else clipboardData.setData("text/plain", "words");
					// False once the app has taken the paste.
					return document.querySelector(sel).dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
				},
				[sel, image],
			);
		assert.equal(await paste("#sheetBody textarea", false), true);
		assert.equal(await paste("#sheetBody textarea", true), false);
		await page.waitForSelector("#sheetBody .att img[alt='Attached image']");
		assert.deepEqual(await kept(), [true, "Check the rounding again", 1, false]);
		assert.equal(await page.$$eval("#attachments .att", (l) => l.length), 0, "it belongs to the edit");
		await page.tap(".sheet-close");
		assert.equal(await paste("#input", true), false);
		await page.waitForSelector("#attachments .att img[alt='Attached image']");
		await page.evaluate(() => document.querySelector("#attachments .att-x").click());

		// It goes with the edit, which holds still on its way.
		await openSheet();
		await row("Edit and redo");
		await paste("#sheetBody textarea", true);
		await page.waitForSelector("#sheetBody .att");
		// While the sheet slides up, its button can still be below the screen, where a tap fails.
		await page.evaluate(() => Promise.all(document.querySelector(".sheet-panel").getAnimations().map((a) => a.finished)));
		await page.tap("#sheetBody .btn.primary");
		await page.waitForSelector("#sheetBody .btn.primary.going");
		assert.equal(await paste("#sheetBody textarea", true), false);
		await sleep(300); // long enough to read an image
		assert.deepEqual(
			await page.evaluate(() => [document.querySelector("#sheetBody textarea").readOnly, ...[...document.querySelectorAll("#sheetBody :is(.att-x, .att-add)")].map((b) => b.disabled)]),
			[true, true, true],
		);
		await page.waitForFunction(() => document.querySelector("#sheet").hidden);
		assert.match(heard(), /^redo f-api "Check the rounding" images=1 files=$/m);
		await page.waitForFunction(() => [...document.querySelectorAll("#transcript .msg.user")].at(-1)?.querySelector(".thumb"));
		// The rest is about a message of only words.
		await send("Check the sums");
		await send("Check the rounding");

		// Closed while a file you added is still being read: pi doesn't go back.
		await edit();
		await page.evaluate(() => {
			const { readAsDataURL } = FileReader.prototype;
			const read = new Promise((r) => (window.finishReading = r));
			FileReader.prototype.readAsDataURL = function (file) {
				read.then(() => readAsDataURL.call(this, file));
			};
			const files = new DataTransfer();
			files.items.add(new File([new Uint8Array(10)], "c.bin"));
			const input = document.querySelector("#sheetBody input[type=file]");
			input.files = files.files;
			input.dispatchEvent(new Event("change", { bubbles: true }));
			document.querySelector("#sheetBody .btn.primary").click();
		});
		await page.waitForSelector("#sheetBody .btn.primary.going");
		await page.evaluate(() => document.querySelector(".sheet-close").click());
		await page.evaluate(() => finishReading());
		await sleep(500);
		assert.equal(redos(), 2);

		await edit();
		assert.deepEqual(await kept(), [true, "Check the rounding again", 2, false]);
		say("renew");
		await noted("Reconnecting");
		assert.deepEqual(await kept(), [true, "Check the rounding again", 2, true], "pi is away for a moment");
		await noted("no longer in the session");
		assert.deepEqual(await kept(), [true, "Check the rounding again", 2, true], "a new session");
		await page.tap(".sheet-close");

		await send("Check the rounding");
		await edit();
		say("quit");
		await noted("no longer shared");
		assert.deepEqual(await kept(), [true, "Check the rounding again", 2, true], "the session left");
		await page.tap(".sheet-close");

		// A computer whose Pilark knows neither.
		say("back");
		await page.waitForFunction(() => window.Pilark.S.agents.has("f-api"));
		await open("f-api");
		const offered = async () => {
			await page.evaluate(() => document.querySelector("#menuBtn").click());
			const menu = await page.$$eval("#sheetBody .row .title", (l) => l.some((t) => t.textContent === "Files"));
			await page.evaluate(() => document.querySelector(".sheet-close").click());
			return [menu, await page.$$eval("#transcript :is(.utext, .tool-open:not([hidden]))", (l) => l.length)];
		};
		say("doc");
		await page.waitForSelector(".tool-open:not([hidden])");
		assert.deepEqual(await offered(), [true, 2]);
		await page.evaluate(() => {
			const { features } = window.Pilark.S;
			for (const [id, all] of features) features.set(id, new Set([...all].filter((f) => f !== "redo" && f !== "documents")));
		});
		assert.deepEqual(await offered(), [false, 0]);
	},

	/** The menu's Web search switch: pi's state, also when the session changes under the menu. */
	async searching({ page, say, open, heard }) {
		const on = () => page.evaluate(() => document.querySelector('#sheetBody [role="switch"]')?.getAttribute("aria-checked") ?? null);
		const flip = () => page.evaluate(() => document.querySelector('#sheetBody [role="switch"]').click());
		const is = (v) => page.waitForFunction((v) => document.querySelector('#sheetBody [role="switch"]')?.getAttribute("aria-checked") === v, {}, v);
		const menu = () => page.evaluate(() => document.querySelector("#menuBtn").click());
		const close = () => page.evaluate(() => document.querySelector(".sheet-close").click());

		let requests = 0;
		const count = () => requests++;
		page.on("request", count);
		await menu();
		assert.equal(await on(), "true");
		await new Promise((r) => setTimeout(r, 1000));
		page.off("request", count);
		assert.ok(requests >= 1 && requests <= 2, `the menu asks pi once, not again for each answer: ${requests} requests`);
		const busy = await page.evaluate(async () => {
			const row = document.querySelector('#sheetBody [role="switch"]');
			row.click();
			await Promise.resolve();
			return [row.getAttribute("aria-busy"), row.getAttribute("aria-checked")];
		});
		assert.deepEqual(busy, ["true", "true"], "it waits for pi");
		await is("false");
		await page.waitForSelector('#sheetBody [role="switch"][aria-busy="false"]');
		assert.match(heard(), /^setWebSearch f-api false$/m);
		// pi works on under the open menu.
		say("work");
		await page.waitForFunction(() => window.Pilark.S.agents.get("f-api").status === "working");
		assert.equal(await on(), "false");
		await flip();
		await is("true");
		// The session leaves: the switch says why it can't be used.
		say("quit");
		await page.waitForFunction(() => document.querySelector('#sheetBody [role="switch"]:disabled .sub')?.textContent === "Reconnecting…");
		await close();

		// A session without web search has no switch, until pi has a tool for it: the menu asks as it opens.
		await open("f-web");
		await menu();
		assert.equal(await on(), null);
		await close();
		say("search comes");
		await page.waitForFunction(() => (document.querySelector(".sheet-close")?.click(), document.querySelector("#menuBtn").click(), new Promise((r) => setTimeout(() => r(!!document.querySelector('#sheetBody [role="switch"]')), 200))));
		assert.equal(await on(), "true");
	},

	/** The default model: starred, remembered, given to a new session; pi's own where it can't be used. */
	async defaulting({ page, say, heard }) {
		const picker = async () => {
			await page.evaluate(() => document.querySelector("#modelBtn").click());
			await page.waitForSelector("#sheetBody .row-wrap");
		};
		const stars = () => page.$$eval("#sheetBody .row-more[aria-pressed=true]", (l) => l.map((b) => b.getAttribute("aria-label")));
		const star = (name) => page.evaluate((n) => document.querySelector(`#sheetBody .row-more[aria-label="Start new sessions with ${n}"]`).click(), name);
		const close = () => page.evaluate(() => document.querySelector(".sheet-close").click());
		const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("pilark-default-model")));
		const again = async () => {
			await page.reload();
			await page.waitForFunction(() => window.Pilark?.S.agents.has("f-api") && window.Pilark.S.view && !window.Pilark.S.view.loading);
		};
		const newSession = async () => {
			await page.evaluate(() => document.querySelector("#sessionBtn").click());
			await page.evaluate(() => live.inSheet("New session").click());
			await page.waitForFunction(() => live.title() === "New session");
		};
		const begin = () => page.evaluate(() => live.inSheet("Start pi").click());
		const onNew = () => page.waitForFunction(() => window.Pilark.S.view.agent.startsWith("f-new"));

		await picker();
		assert.deepEqual(await stars(), []);
		await star("Claude Opus 5.5");
		await star("GPT-6 Luna");
		// The session goes on under the open picker: the star stays.
		say("work");
		await page.waitForFunction(() => window.Pilark.S.agents.get("f-api").status === "working");
		await settled(page);
		assert.deepEqual(await stars(), ["Start new sessions with GPT-6 Luna"]);
		await close();
		assert.equal(await page.evaluate(() => window.Pilark.S.agents.get("f-api").model.id), "claude-opus-5-5", "the session keeps its own");

		await again();
		await picker();
		assert.deepEqual(await stars(), ["Start new sessions with GPT-6 Luna"], "remembered");
		await close();
		await newSession();
		assert.ok(await page.evaluate(() => document.querySelector("#sheetBody").textContent.includes("Starts with your default, GPT-6 Luna, if ")));
		await begin();
		await onNew();
		assert.match(heard(), /^spawn .* gpt-6-luna$/m);
		assert.equal(await page.evaluate(() => window.Pilark.S.agents.get(window.Pilark.S.view.agent).model.id), "gpt-6-luna");

		// Tapped again, it is gone.
		await picker();
		await star("GPT-6 Luna");
		assert.deepEqual(await stars(), []);
		assert.equal(await stored(), null);
		await close();

		// A model that computer doesn't have.
		await page.evaluate(() => (localStorage.setItem("pilark-default-model", JSON.stringify({ provider: "x", id: "gone", name: "Gone 1" })), window.Pilark.openAgent("f-api")));
		await again();
		await newSession();
		await begin();
		await page.waitForFunction(() => live.toasts().some((t) => t.includes("it can't use Gone 1 there")));
		await onNew();

		// A pi older than its computer's hub: what to do, not that the model is missing.
		say("old pi");
		await page.evaluate(() => window.Pilark.openAgent("f-api"));
		await newSession();
		await begin();
		await page.waitForFunction(() => live.toasts().some((t) => t.includes("update Pilark there and restart pi")));
		await onNew();

		// It has no star to tap here, but a button.
		await picker();
		assert.deepEqual(await stars(), []);
		assert.ok(await page.evaluate(() => document.querySelector("#sheetBody").textContent.includes("Gone 1, which isn't in this list")));
		await page.evaluate(() => live.inSheet("Clear default").click());
		await settled(page);
		assert.deepEqual([await stored(), await page.evaluate(() => [!!live.inSheet("Clear default"), document.activeElement.className])], [null, [false, "row-more"]]);
		await star("GPT-6 Luna");
		await close();

		// A computer with an older Pilark offers no star.
		await page.evaluate(() => {
			const { features } = window.Pilark.S;
			for (const [id, all] of features) features.set(id, new Set([...all].filter((f) => f !== "spawnModel")));
		});
		await picker();
		assert.equal(await page.$("#sheetBody .row-more"), null);
		await close();
		await newSession();
		assert.match(await page.$eval("#sheetBody", (b) => b.textContent), /Starts with the default from pi's settings: update Pilark on .+ to use yours/);
	},

	/** New session in a folder pi doesn't trust yet: asked in the sheet, about that folder only, and nothing starts before. */
	async trusting({ page, say, heard }) {
		const tap = (words) => page.evaluate((w) => live.inSheet(w).click(), words);
		const sheet = () => page.$eval("#sheetBody", (b) => b.textContent);
		const type = (folder) =>
			page.evaluate((f) => {
				const input = document.querySelector("#sheetBody input");
				input.value = f;
				input.dispatchEvent(new Event("input", { bubbles: true }));
			}, folder);
		const ask = async (folder = "/home/you/new-clone") => {
			await page.evaluate(() => document.querySelector("#sessionBtn").click());
			await tap("New session");
			await page.waitForFunction(() => live.title() === "New session");
			await type(folder);
			await page.evaluate(() => {
				const prompt = document.querySelector("#sheetBody textarea");
				prompt.value = "Look around";
				prompt.dispatchEvent(new Event("input", { bubbles: true }));
			});
			await tap("Start pi");
			await page.waitForFunction(() => document.querySelector("#sheetBody").textContent.includes("Trust this folder?"));
		};
		await ask();
		await settled(page);
		assert.doesNotMatch(heard(), /^spawn/m, "nothing started");
		assert.ok(await page.evaluate(() => document.activeElement.textContent.startsWith("pi found settings, extensions or skills for /home/you/new-clone.")), "the focus is on the question");
		assert.equal(await page.$eval("#sheetBody textarea", (t) => t.value), "Look around");
		// The session goes on under the question, which stays; another folder is another question.
		say("work");
		await page.waitForFunction(() => window.Pilark.S.agents.get("f-api").status === "working");
		assert.match(await sheet(), /Trust this folder/);
		await type("/home/you/other");
		assert.doesNotMatch(await sheet(), /Trust this folder/);
		assert.match(await sheet(), /Start pi/);
		await type("/home/you/new-clone");
		const waits = () => page.$$eval("#sheetBody .going", (l) => l.map((x) => x.closest("button").textContent.trim().replace(/\s+/g, " ")));
		await tap("Don't trust");
		await settled(page);
		assert.deepEqual(await waits(), ["Don't trust Starting pi…"], "on the answer you tapped");
		assert.ok(await page.evaluate(() => live.inSheet("Trust once").disabled));
		await page.waitForFunction(() => window.Pilark.S.view.agent.startsWith("f-new"));
		assert.match(heard(), /^spawn .*new-clone trust no$/m);
		await page.evaluate(() => document.querySelector("#sessionBtn").click());
		await tap("New session");
		await type("/home/you/slow-shell");
		await tap("Start pi");
		await settled(page);
		assert.deepEqual(await waits(), ["Starting pi…"]);
		await page.waitForFunction(() => !document.querySelector("#sheetBody .going"));
		await ask();
		await page.evaluate(() => document.querySelector(".sheet-close").click());
		await settled(page);
		assert.equal(heard().match(/^spawn/gm).length, 2, "closing the sheet starts nothing");

		// Closed before the computer answers.
		await page.evaluate(() => document.querySelector("#sessionBtn").click());
		await tap("New session");
		await type("/home/you/new-clone");
		await page.evaluate(() => (live.inSheet("Start pi").click(), document.querySelector(".sheet-close").click()));
		await page.waitForFunction(() => live.toasts().some((t) => t.includes("needs to know if you trust /home/you/new-clone")));
		assert.ok(await page.$eval("#sheet", (s) => s.hidden), "it doesn't open again");

		// A small screen: the answers are on it. A start that fails keeps the question, and works again.
		await page.setViewport({ ...page.viewport(), width: 375, height: 553 });
		await ask("/home/you/busy-clone");
		await settled(page);
		await page.evaluate(() => Promise.all(document.querySelector(".sheet-panel").getAnimations().map((x) => x.finished)));
		const seen = await page.$$eval("#sheetBody .group .row", (l) => l.map((r) => r.getBoundingClientRect()).map((b) => [b.top, b.bottom, innerHeight]));
		assert.ok(seen.length === 3 && seen.every(([top, bottom, height]) => top >= 0 && bottom <= height), JSON.stringify(seen));
		await tap("Trust once");
		await page.waitForFunction(() => live.toasts().some((t) => t.includes("still busy")));
		assert.match(await sheet(), /Trust this folder/);
		assert.deepEqual([await waits(), await page.evaluate(() => live.inSheet("Trust once").disabled)], [[], false]);
		await tap("Trust once");
		await page.waitForFunction(() => window.Pilark.S.agents.get(window.Pilark.S.view.agent)?.cwd === "/home/you/busy-clone");
		assert.match(heard(), /^spawn .*busy-clone trust once$/m);

		// A pi with an older Pilark doesn't ask here: where to look.
		say("old pi");
		await page.evaluate(() => window.Pilark.openAgent("f-api"));
		await page.evaluate(() => document.querySelector("#sessionBtn").click());
		await tap("New session");
		await type("/home/you/other");
		await tap("Start pi");
		await page.waitForFunction(() => live.toasts().some((t) => t.includes("look at its terminal")));
	},

	/** Resume's list while sessions open and close under it: the search, the focus and what you read stay. Late answers, errors, and a pi or computer that is too old. */
	async resumable({ page, say }) {
		const { openList, rows, note, settledOn, tap } = resume(page);
		const list = () => page.evaluate(() => [document.activeElement === document.querySelector(".sheet-search input"), document.querySelector(".sheet-search input").value, document.querySelector("#closedList").scrollTop]);

		await openList();
		await settledOn("Rounding", "web", "Importer", "infra", "Release notes", "api");
		assert.equal(await page.evaluate(() => document.activeElement.id), "sheetTitle", "no keyboard over the list");
		assert.equal(await page.evaluate(() => live.subtitle()), "Opens in a new herdr tab on MacBook Pro");
		// What a screen reader says: name, time, first prompt, folder, and why one can't be resumed.
		assert.deepEqual(await page.$$eval("#closedList .row", (l) => [l[2], l[3]].map((r) => r.innerText.split("\n").filter(Boolean))), [
			["Importer", "yesterday · Read the bank's new export format", "…/work/old-importer", "Its folder is gone"],
			["infra", "3 days ago · …/work/infra"],
		]);

		// One opens in the terminal, and ends again: now the latest. You search meanwhile.
		await page.focus(".sheet-search input");
		await page.keyboard.type("the re");
		await settledOn("Rounding", "Importer", "Release notes");
		assert.equal(await page.$eval(".sheet-controls [role=status]", (e) => e.textContent), "3 sessions");
		say("closed open");
		await settledOn("Importer", "Release notes");
		say("closed quit");
		await settledOn("Rounding", "Importer", "Release notes");
		assert.match(await page.$eval("#closedList .sub", (e) => e.textContent), /^just now · /);
		assert.deepEqual(await list(), [true, "the re", 0]);
		await page.keyboard.press("Escape");
		assert.deepEqual(await list(), [true, "", 0], "Escape clears the search first");
		await page.keyboard.press("Escape");
		assert.equal(await page.$eval("#sheet", (s) => s.hidden), true);

		// The same far down a long list: what you read stays where it is, though a row joins above it or leaves.
		say("closed many");
		await openList();
		await page.waitForFunction(() => document.querySelectorAll("#closedList .row").length === 100);
		assert.equal(await page.$eval("#closedList > .note", (e) => e.textContent), "Older sessions: use /resume in pi");
		await page.focus(".sheet-search input");
		await page.evaluate(() => Promise.all(document.querySelector(".sheet-panel").getAnimations().map((x) => x.finished)));
		await page.evaluate(() => (document.querySelector("#closedList").scrollTop = 1500));
		const at = () => page.evaluate(() => Math.round(document.querySelector('#closedList .row[data-id="cm24"]').getBoundingClientRect().top));
		const before = await at();
		for (const [cmd, first] of [["closed open", "web"], ["closed quit", "Rounding"]]) {
			say(cmd);
			await page.waitForFunction((t) => document.querySelector("#closedList .title").textContent === t, {}, first);
			await settled(page);
			assert.ok(Math.abs((await at()) - before) <= 1, `${cmd}: from ${before} to ${await at()}`);
			assert.equal((await list())[0], true, `${cmd}: the focus`);
		}

		// A slow answer that is overtaken by a newer one changes nothing.
		await page.$eval(".sheet-close", (b) => b.click());
		say("closed slow");
		await sleep(200);
		await openList();
		assert.equal(await note(), "Looking for closed sessions…");
		say("closed none");
		await sleep(200);
		say("many");
		await page.waitForFunction(() => document.querySelector(".sheet-state").textContent.trim() === "No closed sessions on MacBook Pro.");
		say("closed go");
		await sleep(400);
		assert.deepEqual([await rows(), await note()], [[], "No closed sessions on MacBook Pro."]);

		// An error, twice; then Try again has the list, and the focus isn't lost with the button.
		await page.$eval(".sheet-close", (b) => b.click());
		say("closed fails");
		await sleep(200);
		await openList();
		const failed = () => page.waitForFunction(() => document.querySelector(".sheet-state").textContent === "Can't tell which sessions are open; try again.");
		await failed();
		await page.$eval(".sheet-retry", (b) => b.click());
		await failed();
		say("closed");
		await sleep(200);
		await page.evaluate(() => document.querySelector(".sheet-retry").focus());
		await page.keyboard.press("Enter");
		await page.waitForFunction(() => document.querySelectorAll("#closedList .row").length > 5);
		assert.deepEqual([await note(), await page.$eval(".sheet-retry", (b) => b.hidden), await page.evaluate(() => document.activeElement.id)], ["", true, "sheetTitle"]);

		// The first pi is older than its hub: the next one is asked, and resumes.
		await page.$eval(".sheet-close", (b) => b.click());
		say("old pi first");
		await sleep(200);
		await openList();
		await page.waitForFunction(() => document.querySelectorAll("#closedList .row").length > 5);
		assert.equal(await note(), "");
		await tap("infra");
		await page.waitForFunction(() => live.inSheet("Trust once"));

		// All are, then a hub that is too old, and no pi in herdr.
		await page.$eval(".sheet-close", (b) => b.click());
		say("old pi");
		await sleep(200);
		await openList();
		await page.waitForFunction(() => document.querySelector(".sheet-state").textContent === "Restart pi on MacBook Pro to resume its sessions here.");
		assert.equal(await page.$eval(".sheet-retry", (b) => b.hidden), true);
		await page.evaluate(() => {
			const { features } = window.Pilark.S;
			for (const [id, all] of features) features.set(id, new Set([...all].filter((f) => f !== "resume")));
		});
		await settled(page);
		assert.equal(await note(), "Update Pilark on MacBook Pro to resume its sessions here.");
		await page.evaluate(() => {
			const { agents } = window.Pilark.S;
			for (const [id, a] of agents) agents.set(id, { ...a, herdr: false });
		});
		await settled(page);
		assert.equal(await note(), "No pi in herdr is shared on MacBook Pro right now.");
		await page.$eval(".sheet-close", (b) => b.click());
		const buttons = () =>
			page.evaluate(() => {
				document.querySelector("#sessionBtn").click();
				const all = [...document.querySelectorAll("#sheetBody .btn")].filter((b) => b.offsetParent).map((b) => b.textContent);
				document.querySelector(".sheet-close").click();
				return all;
			});
		assert.deepEqual(await buttons(), [], "no herdr");
		await page.evaluate(() => {
			const { agents } = window.Pilark.S;
			for (const [id, a] of agents) agents.set(id, { ...a, herdr: true });
		});
		assert.deepEqual(await buttons(), ["New session"], "a computer that is too old");
	},

	/** Resume's list with two computers: each its own, also when the one you left answers late; one that goes offline and comes back. */
	async resumableThere({ page, errors, say }) {
		const { openList, note, settledOn } = resume(page);
		say("box");
		await page.waitForFunction(() => live.inSheet("Add"));
		await page.evaluate(() => live.inSheet("Add").click());
		await page.waitForFunction(() => window.Pilark.S.agents.has("f-deploy"));
		await page.evaluate(() => document.querySelector(".sheet-close")?.click());
		await page.evaluate(() => window.Pilark.openAgent("f-api"));
		const pick = (name) => page.evaluate((n) => [...document.querySelectorAll("#sheetBody .seg button")].find((b) => b.textContent === n).click(), name);
		const chosen = () => page.evaluate(() => [document.querySelector("#sheetBody .seg [aria-pressed=true]").textContent, live.subtitle()]);

		say("closed slow");
		await sleep(200);
		await openList();
		assert.deepEqual(await chosen(), ["MacBook Pro", "Opens in a new herdr tab on MacBook Pro"], "the computer of the session on screen");
		assert.equal(await note(), "Looking for closed sessions…");
		say("closed many"); // the next answers come at once
		await sleep(200);
		await pick("hetzner-box");
		await settledOn("Staging", "backup");
		assert.equal(await page.evaluate(() => document.activeElement.textContent), "hetzner-box", "the focus stays on the computer");
		say("closed go");
		await sleep(400);
		await settledOn("Staging", "backup");
		assert.deepEqual(await chosen(), ["hetzner-box", "Opens in a new herdr tab on hetzner-box"]);

		// It goes offline: what it listed stays, with the reason, and it is asked again once it is back.
		say("box off");
		await page.waitForFunction(() => document.querySelector(".sheet-state").textContent === "hetzner-box can't be reached right now.");
		await settledOn("Staging", "backup");
		assert.equal(await page.$eval(".sheet-retry", (b) => b.hidden), true);
		say("closed none");
		say("box on");
		await page.waitForFunction(() => document.querySelector(".sheet-state").textContent === "No closed sessions on hetzner-box.", { timeout: 20_000 });

		// Too old, and chosen all the same: it says what to do.
		await page.evaluate(() => {
			const { features } = window.Pilark.S;
			const box = [...features.keys()].at(-1);
			features.set(box, new Set([...features.get(box)].filter((f) => f !== "resume")));
		});
		say("closed");
		await pick("MacBook Pro");
		await settledOn("Rounding", "web", "Importer", "infra", "Release notes", "api");
		await pick("hetzner-box");
		await settled(page);
		assert.equal(await note(), "Update Pilark on hetzner-box to resume its sessions here.");
		assert.deepEqual(errors.splice(0).filter((e) => !LOST.test(e)), []);
	},

	/** A tap on a closed session: it opens with its messages. The folder that needs trust, and Back. Failures, and one that is open or starting already. */
	async resuming({ page, say, heard, open }) {
		const { openList, rows, note, settledOn, tap, opened, toast } = resume(page);
		const asked = (id) => heard().match(new RegExp(`^asked to resume \\{"id":"${id}".*$`, "gm")) ?? [];
		const started = (id) => heard().match(new RegExp(`^resume .* ${id}\\b.*$`, "gm")) ?? [];
		const shown = () => page.evaluate(() => window.Pilark.S.view.sessionId);
		const closeSheet = () => page.$eval(".sheet-close", (b) => b.click());
		const listed = () => page.waitForFunction(() => document.querySelectorAll("#closedList .row").length);

		// A default model for new sessions isn't for this one: it keeps its own.
		await page.evaluate(() => localStorage.setItem("pilark-default-model", JSON.stringify({ provider: "openai-codex", id: "gpt-6-luna", name: "GPT-6 Luna" })));
		await page.reload();
		await page.waitForFunction(() => window.Pilark?.S.agents.has("f-api"));
		await open("f-api");

		// It is open by then, in a pi the phone knows.
		await openList();
		await listed();
		say("closed taken");
		await sleep(200);
		await tap("Rounding");
		await page.waitForFunction(() => window.Pilark.S.view?.agent === "f-web" && document.querySelector("#sheet").hidden);

		// Two quick taps. You look at another session meanwhile.
		await open("f-api");
		await openList();
		await listed();
		await page.evaluate(() => {
			const row = document.querySelector("#closedList .row");
			row.focus();
			row.click();
			row.click();
		});
		await settled(page);
		assert.deepEqual(await page.$$eval("#closedList .row", (l) => l.map((r) => [r.querySelector(".going")?.textContent.trim() ?? "", r.disabled])), [["Starting pi…", false], ...Array(5).fill(["", true])]);
		assert.equal(await page.evaluate(() => document.activeElement.dataset.id), "c1", "the focus stays");
		await toast("Starting pi…");
		assert.equal(await page.$eval("#sheet", (x) => x.hidden), true);
		await page.evaluate(() => window.Pilark.openAgent("f-web"));
		await opened("c1");
		await settled(page);
		assert.deepEqual([asked("c1").at(-1), asked("c1").length, started("c1").length], ['asked to resume {"id":"c1","trust":"ask","attempt":true}', 2, 1], "the first was for the one open elsewhere");
		assert.match(await page.$eval("#transcript", (t) => t.textContent), /Fix the rounding in the monthly report[^]*That's all for today/);
		assert.equal(await page.evaluate(() => live.fromEnd()), 0, "at its end");

		// The question takes the list's place, and Back brings it back as it was: search, place and focus.
		say("closed many");
		await openList();
		await page.waitForFunction(() => document.querySelectorAll("#closedList .row").length > 50);
		await page.focus(".sheet-search input");
		await page.keyboard.type("work");
		await page.evaluate(() => Promise.all(document.querySelector(".sheet-panel").getAnimations().map((x) => x.finished)));
		await page.evaluate(() => (document.querySelector("#closedList").scrollTop = 90));
		await settled(page);
		const place = () => page.evaluate(() => [document.querySelector(".sheet-search input").value, document.querySelector("#closedList").scrollTop, document.querySelector('#closedList [data-id="c4"]').getBoundingClientRect().top]);
		const before = await place();
		assert.equal(before[1], 90);
		const question = () => page.waitForFunction(() => document.querySelector("#sheetBody").textContent.includes("Trust this folder?"));
		await tap("infra");
		await question();
		await settled(page);
		assert.ok(await page.evaluate(() => document.activeElement.textContent.startsWith("pi found settings, extensions or skills for /Users/you/work/infra.")), "the focus is on the question");
		assert.deepEqual(await page.$$eval("#closedList, .sheet-controls", (l) => l.map((e) => e.offsetParent)), [null, null]);
		await page.evaluate(() => live.inSheet("Back").click());
		await settled(page);
		assert.deepEqual(await place(), before);
		assert.equal(await page.evaluate(() => document.activeElement.dataset.id), "c4");
		assert.equal(started("c4").length, 0, "nothing started");

		// Closed before the answer: it says that nothing started.
		await page.evaluate(() => (document.querySelector('#closedList [data-id="c4"]').click(), document.querySelector(".sheet-close").click()));
		await toast("pi didn't start: it needs to know if you trust /Users/you/work/infra");
		assert.equal(await shown(), "c1");
		// On a small screen the answers and Back are on it, also when the question doesn't fit: how tall it is depends on the font.
		const size = page.viewport();
		await page.setViewport({ ...size, width: 375, height: 480 });
		await openList();
		await listed();
		await tap("infra");
		await question();
		await settled(page);
		await page.evaluate(() => Promise.all(document.querySelector(".sheet-panel").getAnimations().map((x) => x.finished)));
		const seen = await page.$$eval("#sheetBody .answers .row, #sheetBody .btn", (l) => l.filter((x) => x.offsetParent).map((x) => x.getBoundingClientRect()).map((b) => [b.top, b.bottom, innerHeight]));
		assert.ok(seen.length === 4 && seen.every(([top, bottom, height]) => top >= 0 && bottom <= height), JSON.stringify(seen));
		await page.evaluate(() => live.inSheet("Trust once").click());
		await settled(page);
		assert.deepEqual(await page.$$eval("#sheetBody .answers .row, #sheetBody > .btn", (l) => l.map((b) => [b.querySelector(".going")?.textContent.trim() ?? "", b.disabled])), [["", true], ["Starting pi…", true], ["", true], ["", true]]);
		await opened("c4");
		assert.match(started("c4").join(), /trust once$/);
		await page.setViewport(size);
		say("closed");

		// The shell is busy at first: the reason, and it can be tapped again.
		await openList();
		await settledOn("web", "Importer", "Release notes", "api");
		assert.equal(await page.$eval('#closedList [data-id="c3"]', (r) => r.disabled && getComputedStyle(r).opacity), "1", "its folder is gone, which stays readable");
		await page.focus('#closedList [data-id="c5"]');
		await tap("Release notes");
		await toast("The shell in the new herdr tab is still busy");
		await settled(page);
		assert.deepEqual(await page.$$eval("#closedList .row", (l) => l.map((r) => [!!r.querySelector(".going"), r.disabled])), [[false, false], [false, true], [false, false], [false, false]]);
		assert.equal(await page.evaluate(() => document.activeElement.dataset.id), "c5");
		await tap("Release notes");
		// The sheet closed before the answer: pi starts all the same.
		await closeSheet();
		await opened("c5");

		// Open by then, in a pi the phone doesn't know yet; then starting already, asked for by another phone.
		await openList();
		await settledOn("web", "Importer", "api");
		await tap("api");
		await toast("That session is open already");
		await opened("c6");
		await openList();
		await settledOn("web", "Importer");
		await tap("web");
		await toast("Starting pi…");
		await opened("c2");
		assert.deepEqual([started("c6"), started("c2")], [[], []], "no second pi");

		// Gone: the reason, the list loads again, and the phone doesn't wait for it any more.
		say("quit");
		await openList();
		await page.waitForFunction(() => document.querySelector("#closedList .title")?.textContent === "api");
		say("closed none");
		await sleep(200);
		await tap("api");
		await toast("That session is no longer on this computer.");
		await page.waitForFunction(() => document.querySelector(".sheet-state").textContent === "No closed sessions on MacBook Pro.");
		assert.deepEqual([await rows(), await note()], [[], "No closed sessions on MacBook Pro."]);
		await closeSheet();
		say("back");
		await page.waitForFunction(() => window.Pilark.S.agents.has("f-api"));
		await sleep(300);
		assert.equal(await shown(), "c2");
	},

	/** The session you are asked about opens elsewhere; then the pi that carries the request quits during the start. */
	async resumingLeft({ page, say, heard }) {
		const { openList, rows, settledOn, tap, opened, toast } = resume(page);
		const asks = () => page.evaluate(() => document.querySelector("#sheetBody").textContent.includes("Trust this folder?"));
		await openList();
		await settledOn("Rounding", "web", "Importer", "infra", "Release notes", "api");
		await tap("infra");
		await page.waitForFunction(() => document.querySelector("#sheetBody").textContent.includes("Trust this folder?"));
		say("closed open c4");
		await settledOn("Rounding", "web", "Importer", "Release notes", "api");
		assert.equal(await asks(), false, "the question goes with its session");
		say("closed quit");
		await page.waitForFunction(() => document.querySelector("#closedList .title").textContent === "infra");
		await settled(page);
		assert.deepEqual([await asks(), (await rows()).length], [false, 6], "and doesn't come back with it");

		say("closed slow");
		await sleep(200);
		await tap("Rounding");
		await logs(heard, /^asked to resume \{"id":"c1"/m);
		say("quit");
		await toast("The connection dropped. If pi started, the session opens here.");
		say("closed go");
		await opened("c1");
	},

	/** The connection drops after the tap: the phone waits, and opens the session, which arrives during the gap or after it. */
	async resumingLost({ page, errors, say, heard }) {
		const { openList, settledOn, tap, opened, toast } = resume(page);
		await page.evaluateOnNewDocument(network);
		await page.reload();
		await page.waitForFunction(() => window.Pilark?.S.view?.agent === "f-api" && !window.Pilark.S.view.loading);
		const drop = () =>
			page.evaluate(() => {
				streams.offline = true;
				for (const c of streams.open) c.abort();
			});
		const comeBack = async () => {
			await page.evaluate(() => (streams.offline = false));
			await page.waitForFunction(() => window.Pilark.S.online);
		};
		const listed = () => page.waitForFunction(() => document.querySelectorAll("#closedList .row").length);
		const count = (line) => heard().match(line)?.length ?? 0;
		/** The session ID of each pi that opened one. */
		const starts = (id) => count(new RegExp(`^resume .* ${id}\\b`, "gm"));

		// It arrives during the gap.
		await openList();
		await listed();
		say("closed slow");
		await sleep(200);
		await tap("Rounding");
		await logs(heard, /^asked to resume \{"id":"c1"/m);
		await drop();
		await toast("The connection dropped. If pi started, the session opens here.");
		assert.equal(await page.evaluate(() => live.title()), "Resume a session", "the list stays");
		say("closed go");
		await logs(heard, /^resume MacBook Pro c1$/m);
		await sleep(900);
		await comeBack();
		await opened("c1");

		// It arrives after the gap. Another tap meanwhile starts no second pi.
		await openList();
		await listed();
		say("closed slow");
		await sleep(200);
		await tap("Release notes");
		await logs(heard, /^asked to resume \{"id":"c5"/m);
		await drop();
		await page.waitForFunction(() => document.querySelector('#closedList [data-id="c5"]').disabled);
		await comeBack();
		await page.waitForFunction(() => !document.querySelector('#closedList [data-id="c5"]').disabled);
		await tap("Release notes");
		await toast("Starting pi…");
		say("closed go"); // its first start fails: the phone has no way to know, and waits
		await sleep(500);
		assert.notEqual(await page.evaluate(() => window.Pilark.S.view.sessionId), "c5");
		await openList();
		await listed();
		await tap("Release notes");
		await opened("c5");
		assert.deepEqual([starts("c1"), starts("c5")], [1, 1]);

		// After two minutes it stops waiting: what opens later doesn't take you there.
		await openList();
		await settledOn("web", "Importer", "infra", "api");
		say("closed slow");
		await sleep(200);
		await page.evaluate(() => {
			const { setTimeout } = window;
			window.realTimeout = setTimeout;
			window.setTimeout = (f, ms, ...a) => setTimeout(f, ms === 120_000 ? 1500 : ms, ...a);
		});
		await tap("infra");
		await page.waitForFunction(() => live.inSheet("Don't trust"));
		await page.evaluate(() => live.inSheet("Don't trust").click());
		await logs(heard, /"id":"c4","trust":"no"/);
		await settled(page);
		assert.ok(await page.evaluate(() => live.inSheet("Back").disabled));
		await page.waitForFunction(() => !live.inSheet("Back").disabled); // the request still hangs
		say("closed go");
		await page.waitForFunction(() => [...window.Pilark.S.agents.values()].some((a) => a.sessionId === "c4"));
		await settled(page);
		assert.equal(await page.evaluate(() => window.Pilark.S.view.sessionId), "c5");
		await page.evaluate(() => document.querySelector(".sheet-close")?.click());

		await page.evaluate(() => (window.setTimeout = window.realTimeout));

		// A computer that comes back with another hub can't replay the gap: the session is in its list.
		say("closed");
		say("box");
		await page.waitForFunction(() => live.inSheet("Add"));
		await page.evaluate(() => live.inSheet("Add").click());
		await page.waitForFunction(() => window.Pilark.S.agents.has("f-deploy"));
		await page.evaluate(() => document.querySelector(".sheet-close")?.click());
		await openList();
		await page.evaluate(() => [...document.querySelectorAll("#sheetBody .seg button")].find((b) => b.textContent === "hetzner-box").click());
		await settledOn("Staging", "backup");
		say("closed slow");
		await sleep(200);
		await tap("Staging");
		await logs(heard, /^asked to resume \{"id":"b1"/m);
		await drop();
		say("closed go");
		await logs(heard, /^resume hetzner-box b1$/m);
		await sleep(900);
		say("box off");
		await sleep(300);
		say("box on");
		await sleep(1000);
		await comeBack();
		await opened("b1");
		assert.deepEqual(errors.splice(0).filter((e) => !LOST.test(e)), []);
	},

	/** An open document: pi edits it, it is deleted, its session leaves. What you read doesn't move. */
	async document({ page, say }) {
		await page.setViewport({ ...page.viewport(), width: 280 }); // where "Deleted" gives the sheet's head another line
		await page.evaluate(() => document.querySelector(".tool-open").click());
		await page.waitForSelector(".doc-body table");
		await page.evaluate(async () => {
			await Promise.all(document.querySelector(".sheet-panel").getAnimations().map((a) => a.finished));
			window.text = document.querySelector(".doc-body");
			text.scrollTop = 200;
			const words = document.querySelector(".doc-body table td").firstChild;
			getSelection().setBaseAndExtent(words, 0, words, words.length);
			window.words = words;
			window.selected = getSelection().toString();
		});
		const y = () => page.evaluate(() => Math.round(document.querySelector(".doc-body table").getBoundingClientRect().top));
		const same = () => page.evaluate(() => words.isConnected && !!selected && getSelection().toString() === selected);
		const note = () => page.evaluate(() => document.querySelector(".doc-note:not([hidden])")?.textContent ?? "");
		const before = await y();
		say("doc");
		await page.waitForSelector(".doc-fresh:not([hidden])");
		assert.deepEqual([await y(), await same(), await note()], [before, true, ""], "edited");
		assert.equal(await page.$eval(".doc-fresh", (b) => b.textContent), "Updated · Show latest");
		await page.tap(".doc-fresh");
		await page.waitForFunction(() => document.querySelectorAll(".doc-body .md-box.done").length === 2);
		assert.deepEqual([await y(), await page.evaluate(() => document.activeElement === text && document.querySelector(".doc-fresh").hidden)], [before, true], "the latest");

		await page.evaluate(() => {
			window.words = document.querySelector(".doc-body table td").firstChild;
			getSelection().setBaseAndExtent(words, 0, words, words.length);
		});
		say("doc delete");
		await page.waitForFunction(() => document.querySelector(".doc-note:not([hidden])")?.textContent.includes("stays here until you close it"));
		assert.ok(Math.abs((await y()) - before) <= 1, "deleted");
		assert.equal(await same(), true);
		say("quit");
		await page.waitForFunction(() => document.querySelector(".doc-note:not([hidden])")?.textContent === "This session is no longer shared.");
		assert.ok(Math.abs((await y()) - before) <= 1, "its session left");
		assert.equal(await same(), true);
	},

	/** An open document's ⋯: its rows act on the text you read, also when pi changes it under the open popover. */
	async documentActions({ page, say }) {
		const dir = mkdtempSync(join(tmpdir(), "pilark-download-"));
		try {
			const cdp = await page.createCDPSession();
			await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dir, eventsEnabled: true });
			let complete = 0;
			cdp.on("Browser.downloadProgress", (e) => void (e.state === "completed" && complete++));
			await page.evaluate(() => {
				window.copied = [];
				navigator.clipboard.writeText = async (text) => void copied.push(text);
				document.querySelector(".tool-open").click();
			});
			await page.waitForSelector(".doc-body table");
			const open = async () => {
				await page.evaluate(() => (document.querySelector(".doc-more").focus(), document.querySelector(".doc-more").click()));
				await page.waitForSelector("#docActions[data-open]");
			};
			const choose = (words) => page.evaluate((w) => [...document.querySelectorAll("#docActions .row")].find((r) => r.textContent.includes(w)).click(), words);
			const closed = () => page.evaluate(() => [!document.querySelector("#docActions[data-open]"), document.activeElement.className.includes("doc-more"), !document.querySelector("#sheet").hidden]);
			// Once Chrome says it is complete: the file is there a moment before its text.
			const saved = async (name, count) => {
				for (let i = 0; i < 100 && complete < count; i++) await sleep(50);
				assert.equal(complete, count, "downloads that are complete");
				return readFileSync(join(dir, name), "utf8");
			};

			await open();
			say("doc");
			await page.waitForSelector(".doc-fresh:not([hidden])");
			assert.ok(await page.$("#docActions[data-open]"), "stays open while pi edits the document");
			await choose("Copy to clipboard");
			assert.deepEqual(await closed(), [true, true, true]);
			await open();
			await choose("Download file");
			assert.deepEqual(await closed(), [true, true, true]);
			const file = await saved("rounding.md", 1);
			assert.match(file, /^---\nstatus: draft\n[^]*# Round totals once/);
			assert.deepEqual(await page.evaluate(() => copied), [file], "both are the text on screen");

			rmSync(join(dir, "rounding.md"));
			await page.evaluate(() => document.querySelector(".doc-fresh").click());
			await open();
			await choose("Download file");
			const latest = await saved("rounding.md", 2);
			assert.match(latest, /# Round totals once/);
			assert.notEqual(latest, file, "the latest, once it is shown");

			say("quit");
			await page.waitForFunction(() => document.querySelector(".doc-note:not([hidden])")?.textContent === "This session is no longer shared.");
			await open();
			await choose("Copy to clipboard");
			assert.equal(await page.evaluate(() => copied.length), 2, "also when the session has left");
			await open();
			await choose("All files");
			assert.equal(await page.evaluate(() => live.title()), "Files");
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	},

	/** Files that aren't Markdown: they show character by character, source code scrolls sideways, and your place, Cite and a change work as in Markdown. */
	async documentSource({ page, say }) {
		const dir = mkdtempSync(join(tmpdir(), "pilark-download-"));
		try {
			const cdp = await page.createCDPSession();
			await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dir, eventsEnabled: true });
			let complete = 0;
			cdp.on("Browser.downloadProgress", (e) => void (e.state === "completed" && complete++));
			await page.evaluate(() => {
				window.copied = [];
				navigator.clipboard.writeText = async (text) => void copied.push(text);
				window.body = () => document.querySelector(".doc-body");
				window.pre = () => document.querySelector(".doc-body pre");
				/** The text of the line at the top, where no line wraps. */
				window.lineAtTop = () => pre().textContent.split("\n")[Math.floor((body().getBoundingClientRect().top + 2 - pre().getBoundingClientRect().top) / parseFloat(getComputedStyle(pre()).lineHeight))];
				/** Selects from the start of the line with `from` to the end of `to`, and brings it into view. */
				window.pickCode = (from, to) => {
					const text = pre().textContent;
					const start = text.lastIndexOf("\n", text.indexOf(from)) + 1;
					live.select(live.characters(pre(), start, text.indexOf(to, start) + to.length));
					body().scrollTop += getSelection().getRangeAt(0).getBoundingClientRect().top - body().getBoundingClientRect().top - 100;
				};
			});
			const open = async (path) => {
				await page.evaluate((p) => [...document.querySelectorAll(".tool-open")].findLast((b) => b.getAttribute("aria-label") === `Open ${p}`).click(), path);
				await page.waitForFunction((name) => (document.querySelector("#docTab")?.textContent ?? live.title()) === name && document.querySelector(".doc-body > *"), {}, path.split("/").at(-1));
			};
			const close = () => page.evaluate(() => document.querySelector(".sheet-close").click());
			const choose = (words) =>
				page.evaluate((w) => {
					document.querySelector(".doc-more").click();
					[...document.querySelectorAll("#docActions .row")].find((r) => r.textContent.includes(w)).click();
				}, words);
			const look = () => page.evaluate(() => ({ lines: Math.round(pre().offsetHeight / parseFloat(getComputedStyle(pre()).lineHeight)), written: pre().textContent.trimEnd().split("\n").length, sideways: body().scrollWidth - body().clientWidth, page: document.documentElement.scrollWidth - innerWidth, own: pre().scrollWidth - pre().clientWidth, blocks: pre().querySelectorAll(":not(span)").length }));

			// In the sheet: the characters are the file's, also in the copy and the download, which keeps the name.
			const files = { "src/report.ts": ["// The page may hold no <script> of", '.replaceAll("&", "&amp;")'], "notes/run.log": ["<script> & # title are plain characters here"], "web/report.html": ['<title>Totals &amp; accounts</title>', '<script>document.title = "# title";</script>'], Makefile: ["\tnode src/report.ts > web/report.html"] };
			for (const [n, [path, words]] of Object.entries(files).entries()) {
				await open(path);
				const shown = await page.evaluate(() => pre().textContent);
				for (const w of words) assert.ok(shown.includes(w), `${path}: ${w}`);
				await choose("Copy to clipboard");
				const file = await page.evaluate(() => copied.at(-1));
				assert.equal(shown, file.replace("\uFEFF", "").replaceAll("\r\n", "\n"), path);
				assert.equal(file.startsWith("\uFEFF") && file.includes("\r\n"), path === "web/report.html");
				await choose("Download file");
				for (let i = 0; i < 100 && complete <= n; i++) await sleep(50);
				// Read without decoding, which would drop the byte order mark.
				assert.ok(readFileSync(join(dir, path.split("/").at(-1))).equals(Buffer.from(file)), `${path}, saved under its name`);
				const { lines, written, sideways, ...rest } = await look();
				assert.deepEqual(rest, { page: 0, own: 0, blocks: 0 }, path);
				if (path === "notes/run.log") assert.ok(lines > written && sideways === 0, `the log wraps: ${lines} lines of ${written}`);
				else assert.equal(lines, written, `${path}: no line wraps`);
				if (path === "src/report.ts") {
					assert.ok(sideways > 1500, `its longest line is ${sideways} px wider than the view`);
					assert.equal(await page.evaluate(() => body().scrollWidth - pre().offsetWidth), 32, "room on both sides of it");
				}
				await close();
			}
			await open("notes/empty.txt");
			assert.equal(await page.evaluate(() => body().textContent.trim()), "This file is empty.");
			await close();

			// Scrolled sideways, with text selected, as pi changes the file on the computer.
			await open("src/report.ts");
			const at = await page.evaluate(() => {
				body().scrollTo(300, 400);
				return [lineAtTop(), body().scrollTop, body().scrollLeft];
			});
			assert.equal(at[2], 300);
			await page.evaluate(() => {
				live.select(live.characters(pre(), 500, 540));
				window.selected = String(getSelection());
			});
			say("doc code");
			await page.waitForSelector(".doc-fresh:not([hidden])");
			assert.deepEqual(await page.evaluate(() => [lineAtTop(), body().scrollTop, body().scrollLeft]), at);
			assert.ok(await page.evaluate(() => !!selected && String(getSelection()) === selected && !pre().textContent.includes("at the very end")), "still what you read");
			await page.evaluate(() => document.querySelector(".doc-fresh").click()); // under the toasts
			await page.waitForFunction(() => pre().textContent.includes("at the very end"));
			assert.deepEqual(await page.evaluate(() => [lineAtTop(), body().scrollTop, body().scrollLeft]), at, "the latest");

			// Cite keeps the indentation, and names the file.
			await page.evaluate(() => pickCode("return lines.reduce", "\n}"));
			await page.waitForSelector(".doc-read .cite-btn:not([hidden])");
			await page.evaluate(() => document.querySelector(".doc-read .cite-btn").click());
			assert.equal(await page.$eval("#input", (i) => i.value), "From src/report.ts:\n\n> \treturn lines.reduce((sum, line) => sum + line.amount, 0);\n> }\n\n");

			// Beside the chat: the line at the top stays, whatever becomes of the width or the frame.
			await page.evaluate(() => (live.write(""), document.activeElement.blur()));
			const size = async (width) => {
				await page.setViewport({ ...page.viewport(), width, height: 800, deviceScaleFactor: 1 });
				await settled(page);
				await settled(page);
			};
			await size(1280);
			await open("src/report.ts");
			const LINE = "export function readMarch(folder: string): Line[] {";
			await page.evaluate((line) => (body().scrollTop = pre().textContent.split("\n").indexOf(line) * parseFloat(getComputedStyle(pre()).lineHeight) + 14), LINE);
			await sleep(200); // your place is noted
			const stays = async (what) => assert.equal(await page.evaluate(() => lineAtTop()), LINE, what);
			await stays("scrolled there");
			await open("notes/run.log");
			await page.evaluate(() => (body().scrollTop = 300));
			await open("src/report.ts");
			await settled(page);
			await stays("another tab and back");
			await page.focus("#docDivider");
			for (const key of ["End", "Home", "ArrowRight", "Enter"]) {
				await page.keyboard.press(key);
				await settled(page);
				await stays(`divider: ${key}`);
			}
			await page.click("#docFull");
			await settled(page);
			await stays("full width");
			await page.click("#docFull");
			await settled(page);
			await stays("beside the chat again");
			await page.focus(".doc-body");
			await size(800);
			assert.deepEqual(await page.evaluate(() => [!!document.querySelector("#docPane"), live.title()]), [false, "report.ts"]);
			await stays("in the sheet");
			await size(1280);
			assert.ok(await page.$("#docPane"));
			await stays("beside the chat once more");
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	},

	/** Source code gets its colours later than its text. Nothing moves then, what you selected stays, and colours never land on another text. */
	async documentColours({ page, say, open: openSession, errors }) {
		await page.evaluateOnNewDocument(highlighter);
		await page.reload();
		await page.waitForFunction(() => window.Pilark?.S.view && !window.Pilark.S.view.loading);
		await openSession("f-api");
		say("doc languages");
		await page.waitForFunction(() => document.querySelector('[aria-label="Open src/longer.ts"]'));

		const open = async (path) => {
			await page.evaluate((p) => [...document.querySelectorAll(".tool-open")].findLast((b) => b.getAttribute("aria-label") === `Open ${p}`).click(), path);
			await page.waitForFunction((name) => (document.querySelector("#docTab")?.textContent ?? live.title()) === name && document.querySelector(".doc-body pre"), {}, path.split("/").at(-1));
		};
		const close = async () => {
			await page.evaluate(() => {
				for (let button; (button = document.querySelector(".doc-head [aria-label^=Close]")); ) button.click();
				document.querySelector(".sheet-close")?.click();
			});
			await page.waitForFunction(() => !document.querySelector(".doc-body"));
		};
		/** Waits for an answer of the worker that is held. */
		const answered = () => page.waitForFunction(() => worker.held.length === 1);
		const release = () => page.evaluate(() => worker.held.shift()());
		const coloured = () => page.waitForFunction(() => code.coloured());
		const text = () => page.evaluate(() => code.pre().textContent);
		/** Where the view, the text and one of its characters are, and what has the focus. From the view's corner, as the sheet still slides in. */
		const place = () => page.evaluate(() => {
			const [body, pre] = [document.querySelector(".doc-body"), code.pre()];
			const from = body.getBoundingClientRect();
			const boxes = [pre.getBoundingClientRect(), live.characters(pre, 900, 901).getBoundingClientRect()].map(({ x, y, width, height }) => [x - from.x, y - from.y, width, height]);
			return { at: [body.scrollTop, body.scrollLeft], boxes, size: [body.scrollWidth, body.scrollHeight], focus: document.activeElement === body, text: pre.textContent };
		});

		// By name. The text that is read aloud is the same, before and after.
		await page.evaluate(() => (worker.holding = true));
		for (const [path, cls] of [["src/app.ts", "keyword"], ["src/app.py", "keyword"], ["web/App.svelte", "tag"], ["config.toml", "section"], ["Dockerfile", "keyword"]]) {
			await open(path);
			await answered();
			const read = () => page.evaluate(() => [code.coloured(), code.pre().textContent, code.pre().innerText]);
			const aloud = async () => JSON.stringify((await page.accessibility.snapshot({ root: await page.$(".doc-body"), interestingOnly: false })), (key, value) => (["elementHandle", "loaderId", "backendNodeId"].includes(key) ? undefined : value)).match(/"role":"StaticText","name":"((?:[^"\\]|\\.)*)"/g).map((n) => JSON.parse(`{${n}}`).name).join("");
			const [before, spoken] = [await read(), await aloud()];
			assert.equal(before[0], false, `${path} is there before its colours`);
			await release();
			await coloured();
			assert.deepEqual(await read(), [true, before[1], before[2]], path);
			assert.equal(await aloud(), spoken, path);
			assert.ok(spoken.length > 10);
			assert.ok(await page.$(`.doc-body pre .hljs-${cls}`), `${path}: ${cls}`);
			await close();
		}
		await page.evaluate(() => (worker.holding = false));

		// An unknown ending, plain text and more than 150,000 characters: the worker isn't asked. Exactly that many are coloured.
		await page.evaluate(() => (worker.asked = []));
		for (const path of ["report.xyz", "notes/run.log", "src/longer.ts"]) {
			await open(path);
			await sleep(100);
			assert.deepEqual(await page.evaluate(() => [worker.asked.length, code.coloured(), document.querySelector(".doc-note").hidden]), [0, false, true], path);
			if (path === "src/longer.ts") assert.equal((await text()).length, 150_001);
			await close();
		}
		await open("src/long.ts");
		await coloured();
		assert.equal((await text()).length, 150_000);
		await close();
		// In too many pieces: the worker is asked, and the file stays plain.
		await page.evaluate(() => (worker.asked = []));
		await open("src/dense.js");
		await page.waitForFunction(() => worker.asked.length === 1);
		await page.evaluate(() => window.Pilark.highlight("1", "json")); // it comes after the file's answer
		await settled(page);
		assert.deepEqual(await page.evaluate(() => [code.coloured(), code.pre().childElementCount, document.querySelector(".doc-note").hidden]), [false, 0, true]);
		await close();

		for (const wide of [false, true]) {
			const where = wide ? "beside the chat" : "in the sheet";
			await page.evaluate(() => (worker.holding = false));
			if (wide) {
				await page.setViewport({ ...page.viewport(), width: 1280, height: 800, deviceScaleFactor: 1 });
				await settled(page);
			}
			// Scrolled both ways, and to the very end of both.
			for (const end of [false, true]) {
				await page.evaluate(() => (worker.holding = true));
				await open("src/report.ts");
				await page.evaluate((e) => {
					const body = document.querySelector(".doc-body");
					body.focus();
					body.scrollTo(e ? 99_999 : 301, e ? 99_999 : 405);
				}, end);
				await settled(page);
				await answered();
				const before = await place();
				assert.ok(before.at.every((n) => n > 0) && before.focus, where);
				assert.equal(await page.evaluate(() => code.coloured()), false);
				await release();
				await coloured();
				await settled(page);
				// Each element's width is rounded to 1/64 of a pixel, so in a long line that adds up to a part of one.
				const after = await place();
				const by = [after, before].map((p) => [...p.at, ...p.boxes.flat(), ...p.size]).reduce((a, b) => Math.max(...a.map((n, i) => Math.abs(n - b[i]))));
				assert.ok(by < 0.5, `nothing moves ${where}, end: ${end}: ${by} px`);
				assert.deepEqual([after.focus, after.text === before.text], [true, true]);
				await close();
			}

			// With text selected the colours wait. Cite stays.
			await open("src/report.ts");
			await page.evaluate(() => live.select(live.characters(code.pre(), 60, 95)));
			await page.waitForSelector(".doc-read .cite-btn:not([hidden])");
			await answered();
			const selected = await page.evaluate(() => String(getSelection()));
			assert.equal(selected.length, 35);
			await release();
			await sleep(150);
			const still = () => page.evaluate(() => [String(getSelection()), !document.querySelector(".doc-read .cite-btn").hidden, code.coloured()]);
			assert.deepEqual(await still(), [selected, true, false], `selected ${where}`);
			await page.evaluate(() => getSelection().removeAllRanges());
			await coloured();
			// They are kept: selecting now changes nothing.
			await page.evaluate(() => live.select(live.characters(code.pre(), 60, 95)));
			await page.waitForSelector(".doc-read .cite-btn:not([hidden])");
			assert.deepEqual(await still(), [selected, true, true]);
			await page.evaluate(() => getSelection().removeAllRanges());
			await close();

			// pi changes the file while the worker is busy: what it says about the old text is dropped.
			await open("src/report.ts");
			await answered();
			const old = await text();
			say("doc code");
			await page.waitForSelector(".doc-fresh:not([hidden])");
			await page.evaluate(() => document.querySelector(".doc-fresh").click());
			await page.waitForFunction((t) => code.pre().textContent !== t, {}, old);
			await release();
			await answered(); // about the new one
			await settled(page);
			assert.equal(await page.evaluate(() => code.coloured()), false, `no colours of the old text ${where}`);
			const latest = await text();
			await release();
			await coloured();
			assert.equal(await text(), latest);
			// Changed when it has its colours: plain, then coloured.
			await page.evaluate(() => (worker.holding = false));
			await close();

			// Closed before the answer.
			await page.evaluate(() => (worker.holding = true));
			await open("src/report.ts");
			await answered();
			await close();
			await release();
			await settled(page);
		}

		// By mouse: the colours that come while a selection starts wait for its end.
		await open("src/report.ts");
		await answered();
		const box = await page.evaluate(() => {
			const { left, top, height } = live.characters(code.pre(), 10, 11).getBoundingClientRect();
			return [left, top + height / 2];
		});
		await page.mouse.move(...box);
		await page.mouse.down();
		await release();
		await settled(page);
		assert.equal(await page.evaluate(() => code.coloured()), false, "pressed");
		await page.mouse.move(box[0] + 120, box[1], { steps: 4 });
		await page.mouse.up();
		await settled(page);
		const dragged = await page.evaluate(() => [String(getSelection()), code.coloured()]);
		assert.ok(dragged[0].length > 5 && (await text()).slice(9, 60).includes(dragged[0]) && !dragged[1], `dragged: ${dragged}`);
		await page.mouse.click(box[0], box[1] + 200);
		await coloured();
		await close();

		// Two tabs, one left before its answer: each has its own text and colours, and keeps them.
		await open("src/app.py");
		await answered();
		await open("src/app.ts");
		await release(); // of the first
		await answered();
		await settled(page);
		assert.deepEqual([await page.evaluate(() => code.coloured()), (await text()).includes("export const")], [false, true], "not the other tab's");
		await page.evaluate(() => (worker.holding = false));
		await release();
		await coloured();
		const tab = (name) => page.evaluate((n) => [...document.querySelectorAll(".doc-tab")].find((t) => t.textContent === n).click(), name);
		await tab("app.py");
		await coloured();
		assert.ok((await text()).startsWith("def total"));
		await page.evaluate(() => (worker.asked = []));
		for (const [name, start] of [["app.ts", "export const"], ["app.py", "def total"]]) {
			await tab(name);
			assert.deepEqual(await page.evaluate((s) => [code.coloured(), code.pre().textContent.startsWith(s)], start), [true, true], `${name}: at once`);
		}
		await settled(page);
		assert.equal(await page.evaluate(() => worker.asked.length), 0, "without asking again");
		await close();

		// The worker fails while it loads, can't start, or has no answer: the text stays, and nothing is said. The next file is coloured.
		for (const [i, failing] of ["load", "start", "answer"].entries()) {
			await page.evaluate((f) => (worker.failing = f), failing);
			if (i < 2) await page.evaluate(() => worker.lose());
			await open("src/report.ts");
			await page.waitForFunction((n) => worker.failed === n, {}, i + 1);
			await settled(page);
			assert.deepEqual(await page.evaluate(() => [code.coloured(), code.pre().textContent.length > 2000, document.querySelector(".doc-note").hidden, live.toasts().filter((t) => !/finished|report\.ts/.test(t))]), [false, true, true, []], failing);
			await close();
			await page.evaluate(() => (worker.failing = null));
			await open("src/app.ts");
			await coloured();
			await close();
		}
		assert.deepEqual(errors, []);
	},

	/** Mermaid diagrams take the place of their code, in messages and in Markdown files, and what you read stays where it is. */
	async diagrams({ page, say, open: openSession, heard, errors }) {
		const asked = [];
		page.on("request", (r) => /\/workers\/mermaid-worker-/.test(r.url()) && asked.push(r.url()));
		const count = (n, where = "#transcript") => page.waitForFunction((n, w) => document.querySelectorAll(`${w} .diagram img`).length === n, {}, n, where);
		await settled(page);
		assert.equal(asked.length, 0, "a transcript without one doesn't load Mermaid");

		// While pi writes, the code; then those near the view, and the end stays in view.
		say("keep");
		say("diagrams");
		await page.waitForSelector('#transcript pre[data-lang="mermaid"]');
		assert.equal(await page.evaluate(() => document.querySelectorAll(".diagram").length), 0);
		await logs(heard, /written/);
		await settled(page);
		assert.ok((await page.evaluate(() => live.fromEnd())) < 4);

		// Going up, each is drawn before you reach it, and the line you read stays where it is.
		await page.evaluate(() => {
			window.words = [...document.querySelectorAll("#transcript .md p")].find((p) => p.textContent === "Not a diagram:");
			words.scrollIntoView();
			live.scroller().dispatchEvent(new WheelEvent("wheel", { deltaY: -1 }));
		});
		const top = () => page.evaluate(() => Math.round(words.getBoundingClientRect().top));
		const before = await top();
		await count(3);
		await settled(page);
		assert.ok(Math.abs((await top()) - before) <= 1, `the text below stays: ${before}, ${await top()}`);
		const diagrams = () =>
			page.evaluate(() =>
				[...document.querySelectorAll("#transcript .diagram")].map((b) => {
					const { width, height } = b.firstChild.getBoundingClientRect();
					return { label: b.ariaLabel, fits: b.getBoundingClientRect().right <= innerWidth, shape: Math.abs(width / height - b.firstChild.naturalWidth / b.firstChild.naturalHeight) < 0.02, src: b.firstChild.src };
				}),
			);
		const light = await diagrams();
		assert.deepEqual(light.map(({ label, fits, shape }) => [label, fits, shape]), [["Open diagram: From file to total", true, true], ["Open diagram", true, true], ["Open diagram", true, true]]);
		assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("#transcript pre[data-lang]")].map((pre) => pre.textContent)), ['flowchart TD\n  A[Read --> "'], "what can't be drawn stays code");

		// In the other theme they are drawn anew, in the same buttons.
		await page.evaluate(() => (window.buttons = [...document.querySelectorAll(".diagram")]));
		await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
		await page.waitForFunction((old) => [...document.querySelectorAll(".diagram img")].every((img, i) => img.src !== old[i]), {}, light.map((d) => d.src));
		assert.ok(await page.evaluate(() => buttons.every((b) => b.isConnected)));
		await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
		await page.waitForFunction((old) => [...document.querySelectorAll(".diagram img")].every((img, i) => img.src === old[i]), {}, light.map((d) => d.src));

		// In full size, with its code to copy. Escape gives the focus back.
		await page.evaluate(() => {
			window.copied = [];
			Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text) => void copied.push(text) } });
			buttons[1].focus();
			buttons[1].click();
		});
		await page.waitForSelector(".viewer img:not([hidden])");
		await page.click(".viewer-btn.copy");
		await page.waitForFunction(() => live.toasts().includes("Copied"));
		assert.deepEqual(await page.evaluate(() => [document.querySelector(".viewer").ariaLabel, copied.length, copied[0].startsWith("sequenceDiagram\n")]), ["Diagram", 1, true]);
		await page.keyboard.press("Escape");
		await page.waitForFunction(() => !document.querySelector(".viewer"));
		assert.ok(await page.evaluate(() => document.activeElement === buttons[1]));

		// The transcript loads again: they are there at once.
		await page.evaluate(() => window.Pilark.loadCurrent());
		await page.waitForFunction(() => !buttons[0].isConnected && document.querySelector("#transcript > *"));
		assert.equal(await page.evaluate(() => document.querySelectorAll("#transcript .diagram").length), 3);

		assert.equal(asked.length, 1, "one worker for all of them");

		// In a file: what you read stays as those above it are drawn, for the first time as the page has just loaded.
		say("doc diagrams");
		await page.waitForSelector('[aria-label="Open docs/diagrams.md"]');
		for (const wide of [false, true]) {
			if (wide) await page.setViewport({ ...page.viewport(), width: 1280, height: 800, deviceScaleFactor: 1 });
			await page.reload();
			await page.waitForFunction(() => window.Pilark?.S.view && !window.Pilark.S.view.loading);
			await openSession("f-api");
			const there = await page.evaluate(async () => {
				[...document.querySelectorAll(".tool-open")].findLast((b) => b.getAttribute("aria-label") === "Open docs/diagrams.md").click();
				while (!document.querySelector(".doc-body p")) await new Promise(requestAnimationFrame);
				window.words = [...document.querySelectorAll(".doc-body p")].find((p) => p.textContent === "Not a diagram:");
				window.reading = () => words.getBoundingClientRect().top - document.querySelector(".doc-body").getBoundingClientRect().top;
				words.scrollIntoView();
				return [reading(), document.querySelectorAll(".doc-body .diagram").length];
			});
			await count(3, ".doc-body");
			await settled(page);
			const now = await page.evaluate(() => reading());
			assert.ok(there[1] === 0 && Math.abs(now - there[0]) <= 1, `${wide ? "beside the chat" : "in the sheet"}: ${there}, ${now}`);
			assert.equal(await page.evaluate(() => document.querySelectorAll(".doc-body pre").length), 1);
		}
		assert.deepEqual(errors, []);
	},

	/** Diagrams that have to wait: what didn't load is tried again, and what you select or focus in the code isn't lost. */
	async diagramsLater({ page, say, open: openSession, heard, errors }) {
		await page.evaluateOnNewDocument(network);
		await page.evaluateOnNewDocument(() => {
			const Real = window.Worker;
			window.workers = { failing: true, failed: 0 };
			window.Worker = class extends Real {
				constructor(...a) {
					if (workers.failing && /mermaid/.test(a[0])) throw (workers.failed++, new Error("no worker"));
					super(...a);
				}
			};
		});
		const theme = (value) => page.emulateMediaFeatures([{ name: "prefers-color-scheme", value }]);
		const load = async () => {
			await page.reload();
			await page.waitForFunction(() => window.Pilark?.S.view && !window.Pilark.S.view.loading);
			await openSession("f-api");
		};
		const file = async (name) => {
			await page.waitForSelector(`[aria-label="Open docs/${name}.md"]`);
			await page.evaluate((l) => [...document.querySelectorAll(".tool-open")].findLast((b) => b.ariaLabel === l).click(), `Open docs/${name}.md`);
		};
		const drawn = () => page.evaluate(() => document.querySelectorAll(".doc-body .diagram").length);
		const scrollTo = (y) => page.evaluate((y) => void (document.querySelector(".doc-body").scrollTop = y), y);
		const failed = (n) => page.waitForFunction((n) => workers.failed >= n, {}, n);
		const all = () => page.waitForFunction(() => document.querySelectorAll(".doc-body .diagram").length === 3);
		await theme("dark");
		await page.setViewport({ ...page.viewport(), width: 1280, height: 500, deviceScaleFactor: 1 });
		await load();
		say("keep");
		say("doc blocks");
		say("doc diagrams");
		for (const name of ["blocks", "diagrams"]) await page.waitForSelector(`[aria-label="Open docs/${name}.md"]`);

		// The computer comes back: those in view are drawn without a touch, and the focus stays with the one that had it.
		await file("diagrams");
		await failed(1);
		await settled(page);
		assert.equal(await drawn(), 0);
		await page.evaluate(() => {
			workers.failing = false;
			document.querySelector(".doc-body pre").focus();
			streams.offline = true;
			for (const c of streams.open) c.abort();
		});
		await page.waitForFunction(() => !window.Pilark.S.online);
		assert.equal(await drawn(), 0);
		await page.evaluate(() => (streams.offline = false));
		await page.waitForFunction(() => document.querySelector(".doc-body .diagram"));
		assert.ok(await page.evaluate(() => document.activeElement === document.querySelector(".doc-body .diagram")), "the focus goes from the code to its diagram");

		// Or you come back to them.
		await load();
		await file("diagrams");
		await failed(1);
		await settled(page);
		await page.evaluate(() => (workers.failing = false));
		await scrollTo(1e6);
		await settled(page);
		assert.ok(await page.evaluate(() => !!document.querySelector(".doc-body pre")), "the first is too far away to be tried");
		await scrollTo(0);
		await page.waitForSelector('.doc-body [aria-label="Open diagram: From file to total"]');
		await scrollTo(1e6);
		await all();

		// Another tab, and the other theme meanwhile: the same place, in the middle of a diagram, and then the new colours.
		await page.evaluate(() => {
			document.querySelector(".doc-body li .diagram").scrollIntoView();
			document.querySelector(".doc-body").scrollTop += 60;
		});
		await settled(page);
		await new Promise((done) => setTimeout(done, 200)); // your place is noted
		const at = () => page.evaluate(() => [Math.round(document.querySelector(".doc-body li .diagram").getBoundingClientRect().top), document.querySelector(".doc-body li img").src]);
		const before = await at();
		const tab = (name) => page.evaluate((n) => [...document.querySelectorAll(".doc-tab")].find((t) => t.textContent.includes(n)).click(), name);
		await file("blocks");
		await page.waitForFunction(() => document.querySelector(".doc-body")?.textContent.includes("def total"));
		await theme("light");
		await tab("diagrams");
		await all();
		await page.waitForFunction((src) => document.querySelector(".doc-body li img").src !== src, {}, before[1]);
		await settled(page);
		assert.ok(Math.abs((await at())[0] - before[0]) <= 1, `back at the same place: ${before[0]}, ${(await at())[0]}`);

		// In the viewer it follows the theme too, and a screen reader gets its code.
		await page.evaluate(() => document.querySelector(".doc-body li .diagram").click());
		await page.waitForSelector(".viewer img:not([hidden])");
		assert.match(await page.$eval(".viewer .sr-only", (e) => e.textContent), /Working --> Waiting/);
		await theme("dark");
		await page.waitForFunction((src) => document.querySelector(".viewer img").src === src, {}, before[1]);
		await page.keyboard.press("Escape");

		// While you select in the code of a message, it stays; then the diagram comes.
		await page.evaluate(() => document.querySelector(".doc-pane [aria-label^=Close]")?.click());
		say("diagrams");
		await page.waitForFunction(() => document.querySelectorAll('#transcript pre[data-lang="mermaid"]').length === 4);
		await page.evaluate(() => {
			window.code = [...document.querySelectorAll('#transcript pre[data-lang="mermaid"]')][2];
			getSelection().selectAllChildren(code);
			code.scrollIntoView();
		});
		const selected = await page.evaluate(() => String(getSelection()));
		await logs(heard, /written/);
		await page.waitForFunction(() => document.querySelectorAll("#transcript .diagram").length === 2);
		await settled(page);
		assert.deepEqual(await page.evaluate(() => [code.isConnected, String(getSelection())]), [true, selected]);
		await page.evaluate(() => getSelection().removeAllRanges());
		await page.waitForFunction(() => !code.isConnected && document.querySelectorAll("#transcript .diagram").length === 3);
		assert.deepEqual(errors, []);
	},

	/** The code blocks of a Markdown document get their colours one after the other, by the same rules as source code. */
	async blockColours({ page, say, open: openSession, errors }) {
		await page.evaluateOnNewDocument(highlighter);
		await page.reload();
		await page.waitForFunction(() => window.Pilark?.S.view && !window.Pilark.S.view.loading);
		await openSession("f-api");
		// A message with a Python block is on screen: the highlighter isn't even started for it.
		assert.deepEqual(await page.evaluate(() => [!!document.querySelector("#transcript .md pre"), document.querySelectorAll("#transcript pre[data-lang], #transcript .md pre span").length, worker.asked.length]), [true, 0, 0]);
		await page.evaluate(() => {
			window.blocks = () => [...document.querySelectorAll(".doc-body pre")];
			/** Which of the document's blocks have colours. */
			window.colours = () => blocks().flatMap((pre, i) => (pre.querySelector("[class^=hljs-]") ? [i] : [])).join();
		});
		const open = async (path = "docs/blocks.md") => {
			await page.evaluate((p) => [...document.querySelectorAll(".tool-open")].findLast((b) => b.getAttribute("aria-label") === `Open ${p}`).click(), path);
			await page.waitForFunction((name) => (document.querySelector("#docTab")?.textContent ?? live.title()) === name && document.querySelector(".doc-body pre"), {}, path.split("/").at(-1));
		};
		const close = async () => {
			await page.evaluate(() => {
				for (let button; (button = document.querySelector(".doc-head [aria-label^=Close]")); ) button.click();
				document.querySelector(".sheet-close")?.click();
			});
			await page.waitForFunction(() => !document.querySelector(".doc-body"));
		};
		const hold = (on) => page.evaluate((h) => (worker.holding = h), on);
		const answered = () => page.waitForFunction(() => worker.held.length === 1);
		const release = () => page.evaluate(() => worker.held.shift()());
		const until = (which) => page.waitForFunction((w) => colours() === w, {}, which);
		const colours = () => page.evaluate(() => window.colours());
		const text = () => page.evaluate(() => document.querySelector(".doc-text").textContent);
		// 0 is the front matter, then: python, ts in a list, sh, no language, an unknown one, indented, an attempt to break out.
		const [PYTHON, ALL] = ["1", "1,2,3"];

		for (const wide of [false, true]) {
			const where = wide ? "beside the chat" : "in the sheet";
			if (wide) {
				await page.setViewport({ ...page.viewport(), width: 1280, height: 800, deviceScaleFactor: 1 });
				await settled(page);
			}
			say("doc blocks");
			await page.waitForFunction((n) => [...document.querySelectorAll('[aria-label="Open docs/blocks.md"]')].length === n, {}, wide ? 3 : 1);

			// Scrolled down, and a block sideways, which has the focus: nothing moves.
			await hold(true);
			await page.evaluate(() => (worker.asked = []));
			await open();
			await answered();
			const place = () => page.evaluate(() => {
				const body = document.querySelector(".doc-body");
				const from = body.getBoundingClientRect();
				const boxes = [...document.querySelectorAll(".doc-text > *, .doc-body pre")].map((e) => e.getBoundingClientRect()).map((b) => [b.x - from.x, b.y - from.y, b.width, b.height]);
				return { scrolled: body.scrollTop, sideways: blocks()[1].scrollLeft, focus: blocks().indexOf(document.activeElement), reachable: blocks().every((pre) => pre.tabIndex === 0), boxes, text: document.querySelector(".doc-text").textContent };
			});
			await page.evaluate(() => {
				blocks()[1].focus();
				blocks()[1].scrollLeft = 123;
				document.querySelector(".doc-body").scrollTop = 90;
			});
			await settled(page);
			const before = await place();
			assert.deepEqual([before.scrolled, before.sideways, before.focus, before.reachable, await colours()], [90, 123, 1, true, ""], where);
			await release();
			await until(PYTHON); // shown while the next one is still waited for
			await answered();
			await hold(false);
			await release();
			await until(ALL);
			await settled(page);
			const { boxes, ...after } = await place();
			assert.deepEqual({ ...after, boxes: before.boxes }, before, where);
			const by = Math.max(...boxes.flat().map((n, i) => Math.abs(n - before.boxes.flat()[i])));
			assert.ok(by < 0.01, `nothing moves ${where}: ${by} px`);
			assert.deepEqual(await page.evaluate(() => [worker.asked.map((r) => r.language).join(), document.querySelectorAll(".doc-body img").length, blocks()[7].textContent]), ["python,typescript,bash", 0, 'return "<b>"'], where);
			await close();

			// A selection keeps only the block it touches waiting. Cite stays.
			await hold(true);
			await open();
			await answered();
			await page.evaluate(() => live.select(live.characters(blocks()[1], 4, 19)));
			await page.waitForSelector(".doc-read .cite-btn:not([hidden])");
			await hold(false);
			await release();
			await until("2,3");
			const still = () => page.evaluate(() => [String(getSelection()), !document.querySelector(".doc-read .cite-btn").hidden]);
			assert.deepEqual(await still(), ["total(lines):  ", true], `selected ${where}`);
			await page.evaluate(() => getSelection().removeAllRanges());
			await until(ALL);
			await close();

			// pi changes the file while the worker is busy with the old one: its colours don't get onto the new one.
			await hold(true);
			await open();
			await answered();
			const old = await text();
			say("doc blocks");
			await page.waitForSelector(".doc-fresh:not([hidden])");
			await page.evaluate(() => document.querySelector(".doc-fresh").click());
			await page.waitForFunction((t) => document.querySelector(".doc-text").textContent !== t, {}, old);
			const latest = await text();
			await release();
			await answered(); // about the new one
			await settled(page);
			assert.deepEqual([await colours(), await text()], ["", latest], `no colours of the old text ${where}`);
			await hold(false);
			await release();
			await until(ALL);
			assert.equal(await text(), latest);
			await close();
		}

		// By mouse: only the block a selection starts in waits.
		await hold(true);
		await open();
		await answered();
		const at = await page.evaluate(() => {
			const { left, top, height } = live.characters(blocks()[1], 4, 5).getBoundingClientRect();
			return [left, top + height / 2];
		});
		await page.mouse.move(...at);
		await page.mouse.down();
		await hold(false);
		await release();
		await until("2,3");
		await page.mouse.up();
		await until(ALL);

		// A tab left in the middle asks for no more, and has what it got when you come back. A finished one asks for nothing.
		await close();
		await hold(true);
		await open();
		await answered();
		await release();
		await until(PYTHON);
		await answered();
		await open("src/report.ts");
		await page.evaluate(() => (worker.asked = []));
		await release(); // of the tab that was left
		await answered();
		await hold(false);
		await release();
		await page.waitForFunction(() => code.coloured());
		assert.deepEqual(await page.evaluate(() => worker.asked.splice(0).map((r) => r.language)), ["typescript"], "only the tab on screen");
		await hold(true);
		const tab = (name) => page.evaluate((n) => [...document.querySelectorAll(".doc-tab")].find((t) => t.textContent === n).click(), name);
		await tab("blocks.md");
		assert.equal(await colours(), PYTHON, "at once");
		await answered();
		await hold(false);
		await release();
		await until(ALL);
		await tab("report.ts");
		await page.evaluate(() => (worker.asked = []));
		await tab("blocks.md");
		assert.equal(await colours(), ALL, "at once");
		await settled(page);
		assert.equal(await page.evaluate(() => worker.asked.length), 0, "without asking again");
		await close();

		// A block without an answer stays plain, and the others get their colours. Coming back to the tab doesn't ask for it again.
		await page.evaluate(() => (worker.without = "typescript"));
		await open();
		await until("1,3");
		await open("src/report.ts");
		await page.evaluate(() => (worker.asked = []));
		await tab("blocks.md");
		await settled(page);
		assert.deepEqual([await colours(), await page.evaluate(() => worker.asked.length)], ["1,3", 0]);
		await page.evaluate(() => (worker.without = null));
		await close();

		// Too many pieces in all blocks together: the block that goes too far stays plain, and a small one after it is coloured.
		say("doc languages");
		await page.waitForFunction(() => document.querySelector('[aria-label="Open docs/dense.md"]'));
		await open("docs/dense.md");
		await until("0,2");
		await close();

		// Without the worker the document is readable, nothing is said, and it isn't started for each block.
		await page.evaluate(() => ((worker.failing = "load"), worker.lose()));
		await open();
		await page.waitForFunction(() => worker.failed === 1);
		await sleep(150);
		assert.deepEqual(await page.evaluate(() => [worker.failed, colours(), document.querySelector(".doc-note").hidden, live.toasts().filter((t) => !/finished|blocks\.md/.test(t))]), [1, "", true, []]);
		await page.evaluate(() => (worker.failing = null));
		await close();
		await open();
		await until(ALL);
		assert.deepEqual(errors, []);
	},

	/** A document beside the chat, on a wide window: the chat stays usable, and what becomes of the document meanwhile. */
	async split({ page, say, heard }) {
		const size = async (width) => {
			await page.setViewport({ ...page.viewport(), width, height: 800, deviceScaleFactor: 1 });
			await settled(page);
		};
		const shown = () => page.evaluate(() => ({ pane: document.querySelector("#docTab")?.textContent ?? null, sheet: document.querySelector("#sheet").hidden ? null : live.title() }));
		const focused = () => page.evaluate(() => document.activeElement.getAttribute("aria-label") ?? document.activeElement.id);
		const openIt = async () => {
			await page.evaluate(() => (document.querySelector(".tool-open").focus(), document.querySelector(".tool-open").click()));
			await page.waitForSelector(".doc-body table");
		};

		await size(999);
		await openIt();
		assert.deepEqual(await shown(), { pane: null, sheet: "rounding.md" }, "999 px");
		await page.keyboard.press("Escape");
		await size(1280);
		assert.deepEqual(await shown(), { pane: null, sheet: null }, "what you closed stays closed");

		// The step in the chat, then the list, whose sheet goes.
		assert.equal(await page.$eval(".tool-open", (b) => b.getAttribute("aria-haspopup")), null);
		await openIt();
		assert.deepEqual(await shown(), { pane: "rounding.md", sheet: null });
		assert.equal(await focused(), "docTab");
		assert.deepEqual(await page.evaluate(() => [".doc-tabs", ".doc-body"].map((q) => document.querySelector(q).getAttribute("aria-label"))), ["Open files", "File"]);
		assert.deepEqual(await page.evaluate(() => [document.querySelector("#app"), document.querySelector("#docPane")].map((n) => [n.getBoundingClientRect().left, n.getBoundingClientRect().width])), [[0, 640], [640, 640]]);
		await page.keyboard.press("Tab");
		assert.equal(await focused(), "Full width", "Tab goes on from its tab");
		await page.keyboard.press("Tab");
		assert.equal(await focused(), "Close rounding.md");
		await page.evaluate(() => (document.querySelector("#menuBtn").focus(), live.menu("Files")));
		await page.waitForSelector(".documents .row");
		await page.evaluate(() => live.inSheet("CHANGELOG.md").click());
		await page.waitForFunction(() => document.querySelector(".doc-body")?.textContent.includes("Totals add instead"));
		assert.deepEqual([await shown(), await focused(), await page.$$eval(".doc-body", (l) => l.length)], [{ pane: "CHANGELOG.md", sheet: null }, "docTab", 1], "another one comes to the front");
		await page.keyboard.press("Escape");
		assert.deepEqual([await shown(), await focused()], [{ pane: "rounding.md", sheet: null }, "docTab"], "only the one on screen closes");
		await page.keyboard.press("Escape");
		assert.deepEqual([await shown(), await focused()], [{ pane: null, sheet: null }, "Menu"]);

		// Escape: the popover goes first, and in the message box it leaves the document open.
		await openIt();
		await page.evaluate(() => (document.querySelector(".doc-more").focus(), document.querySelector(".doc-more").click()));
		await page.waitForSelector("#docActions[data-open]");
		await page.keyboard.press("Escape");
		assert.deepEqual([await page.$("#docActions[data-open]"), (await shown()).pane, await focused()], [null, "rounding.md", "File actions"]);
		await page.focus("#input");
		await page.keyboard.press("Escape");
		assert.equal((await shown()).pane, "rounding.md");
		await page.focus(".doc-body");
		await page.keyboard.press("Escape");
		assert.deepEqual([await shown(), await focused()], [{ pane: null, sheet: null }, "Open docs/plans/rounding.md"]);

		// The chat beside it.
		await openIt();
		say("ask");
		await page.waitForSelector("#prompts .prompt");
		await page.tap("#prompts .pact button.primary");
		await page.waitForFunction(() => !document.querySelector("#prompts .prompt"));
		assert.match(heard(), /^answer f-api /m);
		await page.type("#input", "Read it");
		await page.keyboard.down("Control");
		await page.keyboard.press("Enter");
		await page.keyboard.up("Control");
		await page.waitForFunction(() => document.querySelector("#input").value === "" && live.last().textContent.includes("Read it"));
		assert.equal((await shown()).pane, "rounding.md");

		// pi edits it, deletes it, and starts a new session: the text you read stays where it is.
		await page.evaluate(() => (document.querySelector(".doc-body").scrollTop = 200));
		const y = () => page.evaluate(() => live.top(".doc-body table"));
		const note = (words) => page.waitForFunction((w) => document.querySelector(".doc-note:not([hidden])")?.textContent.includes(w), {}, words);
		const before = await y();
		say("doc");
		await page.waitForSelector(".doc-fresh:not([hidden])");
		assert.equal(await y(), before, "edited");
		await page.tap(".doc-fresh");
		assert.equal(await y(), before, "the latest");
		say("doc delete");
		await note("stays here until you close it");
		assert.ok(Math.abs((await y()) - before) <= 1, "deleted");
		say("renew");
		await page.waitForFunction(() => document.querySelector("#empty").textContent.includes("Nothing here yet"));
		await note("no longer in this session");
		assert.ok(Math.abs((await y()) - before) <= 1, "a new session in the same pi");
		await page.focus(".doc-body");
		await page.keyboard.press("Escape");
		assert.equal(await focused(), `${await page.$eval("#sessionBtn", (b) => b.getAttribute("aria-label"))}`, "what opened it is gone");
	},

	/** The list of files, sorted and searched, while pi changes them. */
	async findingFiles({ page, say, open }) {
		const openList = async () => {
			await page.evaluate(() => (document.querySelector("#menuBtn").focus(), live.menu("Files")));
			await page.waitForSelector(".documents .row");
		};
		const names = () => page.$$eval(".documents .row .title", (l) => l.map((t) => t.textContent));
		const sections = () => page.$$eval(".documents .section", (l) => l.map((s) => s.textContent));
		const sort = (words) => page.evaluate((w) => [...document.querySelectorAll(".sheet-controls .seg button")].find((b) => b.textContent === w).click(), words);
		const controls = () => page.evaluate(() => [document.querySelector(".sheet-controls .seg [aria-pressed=true]")?.textContent ?? null, document.querySelector(".sheet-search input").offsetParent ? document.querySelector(".sheet-search input").value : null]);
		const said = () => page.$eval(".sheet-controls [role=status]", (s) => s.textContent);
		const focused = () => page.evaluate(() => document.activeElement.dataset.key ?? document.activeElement.getAttribute("aria-label") ?? document.activeElement.id);
		const focusRow = (key) => page.evaluate((k) => document.querySelector(`.documents [data-key="${k}"]`).focus(), key);
		const first = (key) => page.waitForFunction((k) => document.querySelector(".documents .row")?.dataset.key === k, {}, key);
		const top = () => page.evaluate(() => live.top(".sheet-panel"));

		// pi changes a file: it goes to the front, and the focus with it.
		await openList();
		assert.deepEqual([await controls(), await names(), await focused()], [["Recent", ""], ["CHANGELOG.md", "empty.txt", "Makefile", "report.html", "run.log", "report.ts", "rounding.md", "first-look.md"], "sheetTitle"]);
		await focusRow("src/report.ts");
		say("doc code");
		await first("src/report.ts");
		assert.equal(await focused(), "src/report.ts");
		await sort("Type");
		assert.deepEqual([await sections(), await names()], [["Markdown· 3", "Code· 3", "Text· 2"], ["CHANGELOG.md", "rounding.md", "first-look.md", "report.ts", "Makefile", "report.html", "empty.txt", "run.log"]]);
		await focusRow("docs/plans/rounding.md");
		say("doc");
		await first("docs/plans/rounding.md");
		assert.equal(await focused(), "docs/plans/rounding.md", "in its section");

		// While you search: what you typed, the focus and the sheet stay.
		const before = await page.evaluate(async () => (await Promise.all(document.querySelector(".sheet-panel").getAnimations().map((a) => a.finished)), live.top(".sheet-panel")));
		await page.focus(".sheet-search input");
		await page.keyboard.type("report");
		assert.deepEqual([await sections(), await names(), await said(), await top()], [["Code· 2"], ["report.ts", "report.html"], "2 files", before]);
		await sort("Recent");
		await page.focus(".sheet-search input");
		await page.evaluate(() => (document.querySelector(".sheet-search input").value = ""));
		await page.keyboard.type("O .MD");
		assert.deepEqual([await names(), await said()], [["rounding.md", "CHANGELOG.md", "first-look.md"], "3 files"]);
		say("doc two");
		await first("/CHANGELOG.md");
		assert.deepEqual([await names(), await controls(), await focused(), await top()], [["CHANGELOG.md", "rounding.md", "first-look.md"], ["Recent", "O .MD"], "Search files", before]);

		// Nothing found, then Escape: first the words, then the sheet.
		await page.keyboard.type("x");
		assert.deepEqual([await page.$eval(".documents", (d) => d.textContent.trim()), await said(), await top()], ["No file matches “O .MDx”.", "No file matches", before]);
		await page.keyboard.press("Escape");
		assert.deepEqual([(await names()).length, await controls(), await said(), await focused()], [8, ["Recent", ""], "", "Search files"]);
		await sort("Name");
		assert.deepEqual(await names(), ["CHANGELOG.md", "empty.txt", "first-look.md", "Makefile", "report.html", "report.ts", "rounding.md", "run.log"]);
		await page.focus(".sheet-search input");
		await page.keyboard.press("Escape");
		assert.equal(await page.$eval("#sheet", (s) => s.hidden), true);

		// The sort is remembered, the search isn't: opened again, in another session, and after a reload.
		await openList();
		await page.focus(".sheet-search input");
		await page.keyboard.type("plans/round");
		assert.deepEqual(await names(), ["rounding.md"]);
		await page.evaluate(() => document.querySelector(".sheet-close").click());
		await openList();
		assert.deepEqual(await controls(), ["Name", ""]);
		await page.evaluate(() => document.querySelector(".sheet-close").click());
		say("doc web 4");
		await open("f-web");
		await openList();
		assert.deepEqual([await controls(), await names()], [["Name", null], ["first-look.md", "report.ts", "rounding.md", "run.log"]], "4 files");
		await page.evaluate(() => document.querySelector(".sheet-close").click());
		say("doc web 5");
		await sleep(100);
		await openList();
		await page.focus(".sheet-search input");
		await page.keyboard.type("notes");
		assert.deepEqual([await controls(), await names()], [["Name", "notes"], ["first-look.md", "run.log"]], "5 files");
		await page.evaluate(() => document.querySelector(".sheet-close").click());
		say("doc web 1");
		await sleep(100);
		await openList();
		assert.deepEqual([await controls(), await page.$eval(".sheet-controls", (c) => c.offsetHeight), await names()], [[null, null], 0, ["first-look.md"]], "1 file");
		await page.reload();
		await page.waitForFunction(() => window.Pilark?.S.agents.has("f-api"));
		await open("f-api");
		await openList();
		assert.deepEqual(await controls(), ["Name", ""]);

		// Many source files: the plan stays. The focus goes to the row that takes the place of one that is gone, or into the search.
		await focusRow("src/report.ts");
		say("doc many");
		await page.waitForFunction(() => document.querySelectorAll(".documents .row").length > 100);
		assert.deepEqual([(await names()).filter((n) => !n.startsWith("part-")), (await names()).length], [["CHANGELOG.md", "first-look.md", "rounding.md"], 203]);
		assert.match(await focused(), /^src\/parts\/part-/);
		await page.focus(".sheet-search input");
		await page.keyboard.type("part-51");
		await focusRow("src/parts/part-51.ts"); // the oldest: one more pushes it out
		say("doc code");
		await page.waitForFunction(() => document.querySelector(".documents").textContent.includes("No file matches"));
		assert.equal(await focused(), "Search files");
		await page.keyboard.press("Escape");

		// A small phone, without and with the on-screen keyboard: only the list scrolls, all of it, and it starts again at its top.
		for (const kb of [0, 260]) {
			await page.setViewport({ width: 320, height: 568, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
			await page.evaluate((kb) => {
				Object.defineProperty(visualViewport, "height", { configurable: true, get: () => innerHeight - kb });
				document.querySelector(".sheet-search input").focus();
				visualViewport.dispatchEvent(new Event("resize"));
			}, kb);
			await settled(page);
			const fit = await page.evaluate((kb) => {
				const [panel, list] = [".sheet-panel", ".documents"].map((s) => document.querySelector(s));
				const inside = (e) => e.getBoundingClientRect().top >= 0 && e.getBoundingClientRect().bottom <= innerHeight - kb;
				list.scrollTop = 99999;
				return { moves: panel.scrollHeight - panel.clientHeight, sideways: panel.scrollWidth - panel.clientWidth, controls: [...document.querySelectorAll(".sheet-controls button, .sheet-search input")].every(inside), last: inside([...list.querySelectorAll(".row")].at(-1)), scrolls: list.scrollTop > 0 };
			}, kb);
			assert.deepEqual(fit, { moves: 0, sideways: 0, controls: true, last: true, scrolls: true }, `keyboard: ${kb} px`);
			await sort(kb ? "Recent" : "Type");
			assert.equal(await page.$eval(".documents", (l) => l.scrollTop), 0, "a sort starts at the top");
		}
		await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

		// The session leaves: what is listed can be sorted and searched, but not opened.
		await page.focus(".sheet-search input");
		await page.keyboard.type("docs");
		say("quit");
		await page.waitForFunction(() => document.querySelector("#sheet .note:not([hidden])")?.textContent === "This session is no longer shared.");
		assert.deepEqual([await names(), await controls(), await focused()], [["rounding.md"], ["Recent", "docs"], "Search files"]);
		await page.keyboard.press("Escape");
		await sort("Type");
		assert.deepEqual([(await names()).slice(0, 3), await page.$$eval(".documents .row", (l) => l.every((r) => r.disabled))], [["CHANGELOG.md", "rounding.md", "first-look.md"], true]);
	},

	/** The document beside the chat closes when another session comes on screen, and lets go of what was on its way. */
	async splitSwitching({ page, say, open }) {
		await page.evaluateOnNewDocument(network);
		await page.reload();
		await page.waitForFunction(() => window.Pilark?.S.agents.has("f-api"));
		await open("f-api");
		await page.setViewport({ ...page.viewport(), width: 1280, height: 800, deviceScaleFactor: 1 });
		await settled(page);
		const now = () => page.evaluate(() => ({ pane: document.querySelector("#docTab")?.textContent ?? null, chat: document.querySelector("#app").getBoundingClientRect().width, focus: document.activeElement.id }));
		const openIt = () => page.evaluate(() => (document.querySelector(".tool-open").focus(), document.querySelector(".tool-open").click()));
		const closed = { pane: null, chat: 1280, focus: "sessionBtn" };

		await openIt();
		await page.waitForSelector(".doc-body table");
		await open("f-web");
		assert.deepEqual(await now(), closed, "you switched");
		await open("f-api");
		assert.deepEqual(await now(), closed, "and back");

		// Answers that come once their document is closed, or another one is open.
		const release = async () => {
			await page.evaluate(() => (streams.held.splice(0).forEach((r) => r()), (streams.held = null)));
			await sleep(300);
		};
		await page.evaluate(() => (streams.held = []));
		await openIt();
		await page.waitForFunction(() => streams.held.length);
		await page.keyboard.press("Escape");
		await release();
		assert.deepEqual([await now(), await page.evaluate(() => live.toasts().filter((t) => !t.startsWith("Paired")))], [{ ...closed, focus: "" }, []]);
		await page.evaluate(() => live.menu("Files"));
		await page.waitForSelector(".documents .row");
		await page.evaluate(() => (streams.held = []));
		await page.evaluate(() => live.inSheet("CHANGELOG.md").click());
		await page.waitForFunction(() => streams.held.length);
		await openIt();
		await page.waitForFunction(() => streams.held.length > 1);
		await release();
		assert.deepEqual(await page.evaluate(() => [document.querySelector("#docTab").textContent, !!document.querySelector(".doc-body table"), document.querySelectorAll(".doc-body").length]), ["rounding.md", true, 1]);

		// The connection drops and comes back: the same session.
		await page.evaluate(() => {
			streams.offline = true;
			for (const c of streams.open) c.abort();
		});
		await page.waitForFunction(() => !document.querySelector("#banner").hidden);
		await page.evaluate(() => (streams.offline = false));
		await page.waitForFunction(() => document.querySelector("#banner").hidden && !window.Pilark.S.view.loading);
		assert.deepEqual([(await now()).pane, await page.$eval(".doc-body", (b) => !!b.querySelector("table"))], ["rounding.md", true], "reconnected");

		// It leaves for good while you read, and the app opens another one.
		await page.focus(".doc-body");
		say("quit");
		await page.waitForFunction(() => window.Pilark.S.leaving.has("f-api"));
		assert.equal((await now()).pane, "rounding.md", "it may come back");
		await page.waitForFunction(() => window.Pilark.S.view.agent !== "f-api");
		await settled(page);
		assert.deepEqual(await now(), closed, "it left");
	},

	/** Several documents beside the chat, in tabs: one for each file, each with its place and its newer version. */
	async documentTabs({ page, say, open }) {
		await page.evaluateOnNewDocument(network);
		await page.reload();
		await page.waitForFunction(() => window.Pilark?.S.agents.has("f-api"));
		await open("f-api");
		await page.setViewport({ ...page.viewport(), width: 1280, height: 800, deviceScaleFactor: 1 });
		await settled(page);
		/** The tabs, the one on screen in brackets. */
		const tabs = () => page.evaluate(() => [...document.querySelectorAll("#docPane [role=tab]")].map((t) => (t.getAttribute("aria-selected") === "true" ? `[${t.textContent}]` : t.textContent).replace(/\u00a0/g, " ")).join(" "));
		const text = () => page.$eval(".doc-body", (b) => b.textContent);
		const until = (words) => page.waitForFunction((w) => document.querySelector(".doc-body")?.textContent.includes(w), {}, words);
		const focused = () => page.evaluate(() => document.activeElement.getAttribute("aria-label") ?? document.activeElement.id);
		const note = () => page.evaluate(() => document.querySelector(".doc-note:not([hidden])")?.textContent ?? null);
		const press = (key) => page.keyboard.press(key);
		/** From the last step on a file. */
		const fromStep = (path) => page.evaluate((p) => [...document.querySelectorAll(".tool-open")].findLast((b) => b.getAttribute("aria-label") === `Open ${p}`).click(), path);
		const fromList = async (words) => {
			await page.evaluate(() => (document.querySelector("#menuBtn").focus(), live.menu("Files")));
			await page.waitForFunction((w) => live.inSheet(w), {}, words);
			await page.evaluate((w) => live.inSheet(w).click(), words);
		};
		const click = (name, button = "left") => page.evaluateHandle((n) => [...document.querySelectorAll("#docPane [role=tab]")].find((t) => t.textContent.includes(n)), name).then((t) => t.click({ button }));
		const release = async () => {
			await page.evaluate(() => (streams.held.splice(0).forEach((r) => r()), (streams.held = null)));
			await sleep(300);
		};
		const PLAN = "docs/plans/rounding.md";

		// One tab for a file, from the list, and from another step, which only knows its name.
		await fromStep(PLAN);
		await until("Round totals once");
		assert.equal(await tabs(), "[rounding.md]");
		await fromList("CHANGELOG.md");
		await until("Totals add instead");
		assert.equal(await tabs(), "rounding.md [CHANGELOG.md]");
		await fromList("rounding.md");
		await until("Round totals once");
		assert.equal(await tabs(), "[rounding.md] CHANGELOG.md", "from the list");

		// The place in each, with a change in the background.
		await page.evaluate(() => (document.querySelector(".doc-body").scrollTop = 333));
		const y = () => page.evaluate(() => live.top(".doc-body table"));
		const before = await y();
		await click("CHANGELOG");
		assert.deepEqual([await tabs(), await focused()], ["rounding.md [CHANGELOG.md]", "docTab"]);
		await until("Totals add instead");
		assert.equal(await page.$eval(".doc-body", (b) => b.scrollTop), 0);
		say("doc");
		await page.waitForFunction((p) => [...document.querySelectorAll(".tool-open")].filter((b) => b.getAttribute("aria-label") === `Open ${p}`).length > 1, {}, PLAN);
		assert.equal(await page.$(".doc-fresh:not([hidden])"), null, "nothing on the one on screen");
		await click("rounding");
		assert.ok(Math.abs((await y()) - before) <= 2, `back at the same line: ${before}, ${await y()}`);
		await page.waitForSelector(".doc-fresh:not([hidden])");
		assert.equal(await page.$$eval(".doc-body .md-box.done", (l) => l.length), 1, "still the old text");
		assert.ok(Math.abs((await y()) - before) <= 2, "offered");
		await click("CHANGELOG");
		await click("rounding");
		assert.ok(await page.$(".doc-fresh:not([hidden])"), "still offered, before it is asked for again");
		await page.click(".doc-fresh");
		assert.equal(await page.$$eval(".doc-body .md-box.done", (l) => l.length), 2);
		await click("CHANGELOG");
		await fromStep(PLAN);
		await page.waitForFunction(() => document.querySelectorAll("#docPane [role=tab]").length === 2);
		assert.deepEqual([await tabs(), await focused()], ["[rounding.md] CHANGELOG.md", "docTab"], "from another step");
		assert.ok(Math.abs((await y()) - before) <= 2);

		// The same name in another folder, and more than fit. The keys go round them, and the one on screen is in view.
		say("doc more");
		await page.waitForFunction(() => [...document.querySelectorAll(".tool-open")].some((b) => b.getAttribute("aria-label").includes("offline")));
		await fromStep("docs/archive/rounding.md");
		await until("From docs/archive");
		assert.equal(await tabs(), "rounding.md · docs/plans CHANGELOG.md [rounding.md · docs/archive]");
		// In the middle of a long paragraph, whose lines are others once the window is narrower.
		const at = (index) =>
			page.evaluate((i) => {
				const words = [...document.querySelectorAll(".doc-body p")].at(-1).firstChild;
				const range = document.createRange();
				range.setStart(words, i);
				range.setEnd(words, i + 1);
				return range.getBoundingClientRect().top - live.top(".doc-body");
			}, index);
		await page.evaluate(() => (document.querySelector(".doc-body").scrollTop += [...document.querySelectorAll(".doc-body p")].at(-1).getBoundingClientRect().top - live.top(".doc-body") + 300));
		let first = 0;
		while ((await at(first)) < -5) first += 40;
		assert.ok(first > 500);
		const was = await at(first);
		await fromList("export.md");
		await page.setViewport({ ...page.viewport(), width: 1010 });
		await settled(page);
		await click("docs/archive");
		assert.ok(Math.abs((await at(first)) - was) <= 26, `at another width: from ${was} to ${await at(first)}`);
		await click("export");
		await page.setViewport({ ...page.viewport(), width: 1280 });
		await settled(page);
		await click("docs/archive");
		assert.ok(Math.abs((await at(first)) - was) <= 26, `and back: from ${was} to ${await at(first)}`);
		await click("export");
		await fromList("offline.md");
		await until("offline.md");
		const inView = () =>
			page.evaluate(() => {
				const [strip, tab, x, pane] = [".doc-tabs", "#docTab", ".doc-head .icon-btn:last-child", "#docPane"].map((s) => document.querySelector(s).getBoundingClientRect());
				return tab.left >= strip.left - 1 && tab.right <= strip.right + 1 && x.left >= strip.right && x.right <= pane.right && document.querySelector(".doc-tabs").scrollWidth > strip.width;
			});
		assert.ok(await inView());
		for (const [key, name] of [["Home", "rounding.md · docs/plans"], ["ArrowRight", "CHANGELOG.md"], ["ArrowLeft", "rounding.md · docs/plans"], ["ArrowLeft", "what-the-report-should-do-while-offline.md"], ["ArrowRight", "rounding.md · docs/plans"], ["End", "what-the-report-should-do-while-offline.md"], ["ArrowLeft", "export.md"]]) {
			await press(key);
			assert.ok((await tabs()).includes(`[${name}]`), `${key}: ${await tabs()}`);
			assert.deepEqual([await inView(), await focused()], [true, "docTab"], key);
		}

		// Closing: to the right, else to the left; another one with a middle click; Escape and Delete.
		await press("Tab");
		assert.equal(await focused(), "Full width", "one Tab stop");
		await press("Tab");
		assert.equal(await focused(), "Close export.md");
		await press("Enter");
		assert.deepEqual([(await tabs()).split(" ").at(-1), await focused()], ["[what-the-report-should-do-while-offline.md]", "docTab"]);
		await press("Delete");
		assert.equal(await tabs(), "rounding.md · docs/plans CHANGELOG.md [rounding.md · docs/archive]");
		await page.focus("#input");
		await click("CHANGELOG", "middle");
		assert.deepEqual([await tabs(), await focused()], ["rounding.md · docs/plans [rounding.md · docs/archive]", "Message"]);
		await page.focus(".doc-body");
		await press("Escape");
		assert.deepEqual([await tabs(), await focused()], ["[rounding.md]", "docTab"]);
		const all = () => page.evaluate(() => [...document.querySelectorAll("#docActions .row")].find((r) => r.textContent.includes("Close all"))?.click() ?? "none");
		assert.equal(await all(), "none", "only with several");
		await fromList("CHANGELOG.md");
		await page.click(".doc-more");
		await page.waitForSelector("#docActions[data-open]");
		await all();
		assert.deepEqual([await page.$("#docPane"), await focused()], [null, "Menu"]);

		// Answers that come late: after a change to another tab, and for one that turns out to be open already.
		await fromList("CHANGELOG.md");
		await until("Totals add instead");
		await page.evaluate(() => (streams.held = []));
		await fromStep(PLAN);
		await page.waitForFunction(() => streams.held.length);
		await click("CHANGELOG");
		await release();
		assert.deepEqual([await tabs(), (await text()).includes("Totals add instead")], ["[CHANGELOG.md] rounding.md", true]);
		say("doc");
		await sleep(300);
		await page.evaluate(() => (streams.held = []));
		await fromStep(PLAN);
		await page.waitForFunction(() => streams.held.length);
		assert.equal(await tabs(), "CHANGELOG.md rounding.md [rounding.md]");
		await click("CHANGELOG");
		await release();
		assert.deepEqual([await tabs(), (await text()).includes("Totals add instead")], ["[CHANGELOG.md] rounding.md", true], "the second goes, unseen");
		await page.evaluate(() => (streams.held = []));
		await fromStep("docs/plans/export.md");
		await page.waitForFunction(() => streams.held.length);
		await press("Escape");
		await release();
		assert.deepEqual([await tabs(), (await text()).includes("Round totals once"), await note()], ["CHANGELOG.md [rounding.md]", true, null], "closed while it was loading");

		// A new session in the same pi: the tabs stay. The file, written again, is still the one open.
		await click("rounding");
		await until("Round totals once");
		say("renew");
		await page.waitForFunction(() => document.querySelector("#empty").textContent.includes("Nothing here yet"));
		await page.waitForFunction(() => document.querySelector(".doc-note:not([hidden])")?.textContent.includes("no longer in this session"));
		assert.equal(await tabs(), "CHANGELOG.md [rounding.md]");
		await page.evaluate(() => (document.querySelector(".doc-body").scrollTop = 100));
		say("doc table");
		await page.waitForSelector(".tool-open:not([hidden])");
		await fromStep(PLAN);
		await page.waitForFunction(() => document.querySelectorAll("#docPane [role=tab]").length === 2 && document.querySelector(".doc-fresh:not([hidden])"));
		assert.deepEqual([await tabs(), await note(), (await text()).includes("Round totals once"), await focused()], ["CHANGELOG.md [rounding.md]", null, true, "docTab"]);
		await open("f-web");
		assert.equal(await page.$("#docPane"), null, "another session");
	},

	/** The chat beside a document: its width changes, but not what you read in it, and what floats over it stays over it. */
	async splitChat({ page, say, open }) {
		await page.evaluateOnNewDocument(network);
		await page.reload();
		await page.waitForFunction(() => window.Pilark?.S.agents.has("f-api"));
		await open("f-api");
		await page.setViewport({ ...page.viewport(), width: 1280, height: 800, deviceScaleFactor: 1 });
		await settled(page);
		const toggle = async (on) => {
			await page.evaluate((on) => (on ? document.querySelector(".tool-open") : document.querySelector(".doc-head .icon-btn:last-child")).click(), on);
			await sleep(200);
			assert.equal(await page.evaluate(() => !!document.querySelector("#docPane")), on);
		};

		// In the middle of a paragraph longer than the screen, with the browser's own scroll anchoring and without it (Safari).
		await page.evaluate(() => {
			const p = document.querySelector("#i-a3 .md p");
			p.textContent = Array.from({ length: 2500 }, (_, i) => `word${i}`).join(" ");
			const at = (index) => {
				const range = document.createRange();
				range.setStart(p.firstChild, index);
				range.setEnd(p.firstChild, index + 1);
				return range.getBoundingClientRect().top - live.scroller().getBoundingClientRect().top;
			};
			window.reading = {
				at,
				/** The first character of the line at the top. */
				first: () => {
					let index = 0;
					while (at(index) < -12) index += 5;
					return index;
				},
				into: (px) => (live.scroller().scrollTop += p.getBoundingClientRect().top - live.scroller().getBoundingClientRect().top + px),
			};
		});
		for (const anchor of ["auto", "none"]) {
			await page.evaluate((a) => ((live.scroller().style.overflowAnchor = a), (live.scroller().scrollTop = live.scroller().scrollHeight)), anchor);
			await settled(page);
			await page.evaluate(() => reading.into(500));
			await settled(page);
			for (const on of [true, false]) {
				const [index, was] = await page.evaluate(() => [(window.index = reading.first()), reading.at(window.index)]);
				assert.ok(index > 1000);
				await toggle(on);
				const is = await page.evaluate(() => reading.at(window.index));
				assert.ok(Math.abs(is - was) <= 25, `${on ? "opened" : "closed"}, anchoring ${anchor}: from ${was} to ${is}`);
			}
		}

		// What floats over the chat, with the connection lost.
		await toggle(true);
		const over = (...selectors) =>
			page.evaluate(
				(list) => {
					const chat = document.querySelector("#app").getBoundingClientRect();
					return list.filter((s) => {
						const n = document.querySelector(s);
						const { left, right, width } = n?.getBoundingClientRect() ?? {};
						return n?.hidden || !width || left < chat.left || right > chat.right;
					});
				},
				selectors,
			);
		await page.evaluate(() => {
			streams.offline = true;
			for (const c of streams.open) c.abort();
			const p = document.querySelector("#i-a3 .md p").firstChild;
			const [top, right] = [live.scroller().getBoundingClientRect().top + 200, document.querySelector("#i-a3 .md p").getBoundingClientRect().right];
			const { startOffset } = document.caretRangeFromPoint(right - 3, top);
			getSelection().setBaseAndExtent(p, startOffset - 9, p, startOffset);
		});
		await page.waitForFunction(() => !document.querySelector("#banner").hidden && !document.querySelector("#citeBtn").hidden);
		await sleep(300);
		assert.deepEqual(await over("#prevBtn", "#jumpBtn", "#banner", "#citeBtn"), []);
		await page.evaluate(() => (streams.offline = false));
		await page.waitForFunction(() => document.querySelector("#banner").hidden && !window.Pilark.S.view.loading);
		say("ask");
		await page.waitForSelector("#prompts .prompt");
		say("answer");
		await page.waitForFunction(() => live.toasts().includes("Answered in the terminal"));
		await sleep(300);
		assert.deepEqual(await over("#toasts", ".toast:last-child"), []);

		// At its end it follows, also through opening and closing while pi writes. Your text wraps again.
		await page.evaluate(() => (live.scroller().scrollTop = live.scroller().scrollHeight));
		await toggle(false);
		await page.evaluate(() => live.write("Round the totals to cents, once at the end. ".repeat(6)));
		const field = () => page.$eval("#input", (i) => [i.clientHeight, i.scrollHeight - i.clientHeight <= 1]);
		const [height] = await field();
		say("write");
		await page.waitForFunction(() => live.last().querySelectorAll("h2, h3, h4").length >= 2);
		for (const on of [true, false, true]) {
			await toggle(on);
			await page.waitForFunction(() => live.fromEnd() <= 1);
			const [now, whole] = await field();
			assert.ok(whole && (on ? now > height : now === height), "all of your text shows");
		}
		await page.waitForFunction(() => document.querySelector("#workBar").hidden, { timeout: 20_000 });
		await settled(page);
		assert.ok((await page.evaluate(() => live.fromEnd())) <= 1);

		// The on-screen keyboard: the document ends above it, as the chat does.
		await page.waitForSelector(".doc-body table");
		const heights = await page.evaluate(() => {
			document.documentElement.classList.add("kb");
			document.documentElement.style.setProperty("--kb", "300px");
			const bottom = (s) => document.querySelector(s).getBoundingClientRect().bottom;
			return [bottom("#app"), bottom("#docPane"), bottom(".doc-more") <= 500];
		});
		assert.deepEqual(heights, [500, 500, true]);
		await page.evaluate(() => (document.documentElement.classList.remove("kb"), document.documentElement.style.removeProperty("--kb")));

		await page.setViewport({ ...page.viewport(), width: 999 });
		await page.waitForFunction(() => !document.querySelector("#docPane"));
		assert.equal(await page.$eval("#app", (n) => n.getBoundingClientRect().width), 999, "too narrow for both");
	},
	/** You are at the end and write a long message, or the transcript gets shorter just before the message box grows: the browser may move the view then, but you didn't scroll up. */
	async shorter({ page, say, open }) {
		await open("f-api");
		for (const anchor of ["auto", "none"]) {
			await page.evaluate((a) => (live.scroller().style.overflowAnchor = a), anchor);
			// The box grows with each line, and then the page gets lower, as when the phone's keyboard opens.
			await page.evaluate(() => (live.scroller().scrollTop = live.scroller().scrollHeight));
			await settled(page);
			const line = await page.evaluate(() => window.Pilark.input().clientHeight);
			await page.focus("#input");
			await page.keyboard.type("some words that need several lines in the box, one key at a time");
			await settled(page);
			assert.ok((await page.evaluate(() => window.Pilark.input().clientHeight)) > line, "the box grew");
			assert.ok((await page.evaluate(() => live.fromEnd())) <= 1, `a new line, anchoring ${anchor}: ${await page.evaluate(() => live.fromEnd())}`);
			const view = page.viewport();
			await page.setViewport({ ...view, height: view.height - 300 });
			await settled(page);
			assert.ok((await page.evaluate(() => live.fromEnd())) <= 1, `a lower page, anchoring ${anchor}: ${await page.evaluate(() => live.fromEnd())}`);
			await page.setViewport(view);
			await settled(page);
			await page.evaluate(() => live.write("a sentence that takes some room in the box ".repeat(8).trim()));
			await settled(page);
			await page.evaluate(() => (live.scroller().scrollTop = live.scroller().scrollHeight));
			await settled(page);
			const height = await page.evaluate(() => window.Pilark.input().clientHeight);
			await page.focus("#input");
			await page.keyboard.type("abc", { delay: 80 });
			await sleep(200);
			assert.ok((await page.evaluate(() => live.fromEnd())) <= 1, `typing, anchoring ${anchor}: ${await page.evaluate(() => live.fromEnd())}`);
			await page.evaluate(() => live.write(""));
			assert.ok((await page.evaluate(() => window.Pilark.input().clientHeight)) < height, "the box gets small again");
			await settled(page);
		}
		// Without the browser's own scroll anchoring, as in Safari: Chrome's mostly hides this one.
		for (const [by, follows] of [[0, true], [40, false]]) {
			await page.evaluate(() => {
				const p = document.createElement("p");
				p.id = "ending";
				p.textContent = Array.from({ length: 600 }, (_, i) => `word${i}`).join(" ");
				document.querySelector("#transcript").append(p);
				live.scroller().scrollTop = live.scroller().scrollHeight;
			});
			await settled(page);
			assert.ok((await page.evaluate(() => live.fromEnd())) <= 1);
			// With `by`, you do scroll up then. The message comes after the frame without that text, before the next one.
			await page.evaluate(
				(by) =>
					new Promise((done) => {
						const { port1, port2 } = new MessageChannel();
						port1.onmessage = () => {
							if (by) live.scroller().scrollTop -= by;
							live.write("a sentence that takes some room in the box ".repeat(8).trim());
							done();
						};
						requestAnimationFrame(() => {
							document.querySelector("#ending").remove();
							port2.postMessage(null);
						});
					}),
				by,
			);
			await settled(page);
			assert.ok((await page.evaluate(() => live.scroller().scrollTop)) > 100, "there is something to scroll");
			say("write");
			await page.waitForFunction(() => window.Pilark.S.agents.get("f-api").status === "working" && live.last().textContent.includes("Part 2"));
			await settled(page);
			const fromEnd = await page.evaluate(() => live.fromEnd());
			assert.equal(fromEnd <= 1, follows, `scrolled up by ${by}: ${fromEnd} px from the end`);
			if (!follows) break; // the last round
			await page.waitForFunction(() => window.Pilark.S.agents.get("f-api").status === "idle", { timeout: 20_000 });
			await page.evaluate(() => live.write(""));
			await settled(page);
		}
	},

	/** The window's width changes, as a phone is turned or a window resized: the chat stays where you read it, or at its end, also while pi writes. */
	async resizing({ page, say, open }) {
		await page.evaluateOnNewDocument(network);
		await page.reload();
		await page.waitForFunction(() => window.Pilark?.S.agents.has("f-api"));
		await open("f-api");
		say("keep");
		const resize = (width, height = page.viewport().height) => page.setViewport({ ...page.viewport(), width, height, deviceScaleFactor: 1 });
		const size = async (width, height) => {
			await resize(width, height);
			await settled(page);
		};
		const lengthen = () =>
			page.evaluate(() => {
				const p = document.querySelector("#i-a3 .md p");
				p.textContent = Array.from({ length: 2500 }, (_, i) => `word${i}`).join(" ");
				const at = (text, index) => {
					const range = document.createRange();
					range.setStart(text, index);
					range.setEnd(text, index + 1);
					const { top, bottom } = range.getBoundingClientRect();
					const from = live.scroller().getBoundingClientRect().top;
					return { top: top - from, bottom: bottom - from };
				};
				window.reading = {
					/** Into a text, `px` below its start. */
					into: (px, text = p.firstChild) => (live.scroller().scrollTop += at(text, 0).top + px),
					/** Marks the line at the top, also one that is cut, as the transcript does; or says where it is now. */
					line: (mark, text = p.firstChild) => {
						if (mark) for (reading.text = text, reading.index = 0; at(text, reading.index).bottom <= 1; ) reading.index += 5;
						return at(reading.text, reading.index).top;
					},
				};
			});
		const line = (mark = false) => page.evaluate((m) => reading.line(m), mark);
		const near = async (was, what, within = 26) => {
			const is = await line();
			assert.ok(Math.abs(is - was) <= within, `${what}: from ${was} to ${is}`);
		};
		const anchoring = (how) => page.evaluate((a) => void (live.scroller().style.overflowAnchor = a), how);
		const fromEnd = () => page.evaluate(() => live.fromEnd());
		const toEnd = async () => {
			await page.evaluate(() => (live.scroller().scrollTop = live.scroller().scrollHeight));
			await settled(page);
		};
		/** To the middle of the long paragraph. */
		const read = async (px = 900) => {
			await page.evaluate((px) => reading.into(px), px);
			await sleep(200);
			const top = await line(true);
			assert.ok((await page.evaluate(() => reading.index)) > 400);
			return top;
		};
		await lengthen();

		for (const anchor of ["auto", "none"]) {
			await anchoring(anchor);
			// A phone and a tablet turned, a window resized: the same line, and back at the old width the same place.
			for (const [[width, height], other] of [[[1280, 800], [800, 800]], [[800, 800], [1280, 800]], [[390, 844], [844, 390]], [[844, 390], [390, 844]], [[1180, 820], [820, 1180]]]) {
				await size(width, height);
				const was = await read();
				await size(...other);
				await near(was, `from ${width} to ${other[0]} px, anchoring ${anchor}`);
				await sleep(200);
				await size(width, height);
				await near(was, `and back to ${width} px, anchoring ${anchor}`, 2);
			}
			// In steps, as a window is resized by its edge: they don't add up.
			await size(1280, 800);
			const was = await read();
			for (let width = 1270; width >= 400; width -= 87) await size(width);
			await near(was, `in steps, anchoring ${anchor}`);
			await Promise.all([700, 1100, 500, 900].map((width) => resize(width)));
			for (let width = 430; width <= 1280; width += 85) await size(width);
			await near(was, `in steps and back, anchoring ${anchor}`, 2);
			// Only the height, as with the on-screen keyboard: nothing moves.
			const top = await page.evaluate(() => live.scroller().scrollTop);
			for (const height of [450, 800]) {
				await size(1280, height);
				assert.equal(await page.evaluate(() => live.scroller().scrollTop), top, `${height} px high`);
			}

			// What changed since you stopped doesn't count: a step above opens, and a moment later the width changes.
			await page.evaluate(() => {
				const step = document.createElement("div");
				step.id = "opened";
				document.querySelector("#i-a3").before(step);
			});
			await read();
			for (const height of ["700px", "0px"]) {
				await page.evaluate((h) => (document.querySelector("#opened").style.height = h), height);
				await settled(page);
				const now = await line(true);
				await size(500);
				await near(now, `with ${height} more above, anchoring ${anchor}`);
				await size(1280);
				await near(now, `with ${height} more above and back, anchoring ${anchor}`, 2);
			}
			await page.evaluate(() => document.querySelector("#opened").remove());
			// Just scrolled: it goes by where you are, not by where you were.
			// Right after a scroll the text from before is kept, and what is between the two wraps anew: at 500 px it is about twice as high.
			await read();
			for (const by of [60, 250, 2500, -1800]) {
				await page.evaluate((by) => (live.scroller().scrollTop += by), by);
				await settled(page);
				const now = await line(true);
				await size(500);
				const is = await line();
				assert.ok(Math.abs(is - now) <= Math.min(2 * Math.abs(by), 750) + 26, `just scrolled by ${by}, anchoring ${anchor}: from ${now} to ${is}`);
				await size(1280);
				await near(now, `just scrolled by ${by} and back, anchoring ${anchor}`, 2);
			}
		}

		// With a document that goes from the pane to the sheet and back.
		await page.evaluate(() => document.querySelector(".tool-open").click());
		await page.waitForFunction(() => document.querySelector("#docPane .doc-body")?.textContent.includes("Round totals once"));
		await settled(page);
		for (const anchor of ["auto", "none"]) {
			await anchoring(anchor);
			const was = await read();
			for (const [width, within] of [[990, 26], [1280, 2], [800, 26], [600, 26], [1010, 26], [1280, 2]]) {
				await size(width);
				assert.equal(await page.evaluate(() => !!document.querySelector("#docPane")), width >= 1000);
				await near(was, `at ${width} px with a document, anchoring ${anchor}`, within);
			}
			// Beside each other again after full width, in which the window changed.
			await page.click("#docFull");
			await size(1100);
			await sleep(150);
			await page.click("#docFull");
			await settled(page);
			await near(was, `after full width, anchoring ${anchor}`);
			await page.click("#docFull");
			await size(1280);
			await size(800);
			await near(was, `narrow in full width, anchoring ${anchor}`);
			await size(1280);
			await near(was, `and back beside the chat, anchoring ${anchor}`, 2);
		}
		await page.click("#docPane .doc-head .icon-btn:last-child");
		await settled(page);

		// Near the end: at the end of a shorter text there is no more to scroll. That isn't where you wanted to go.
		const end = () => page.evaluate(() => {
			const long = document.createElement("p");
			long.id = "ending";
			long.textContent = Array.from({ length: 600 }, (_, i) => `word${i}`).join(" ");
			document.querySelector("#transcript").append(long);
		});
		await end();
		for (const anchor of ["auto", "none"]) {
			await anchoring(anchor);
			await size(390, 800);
			await toEnd();
			await page.evaluate(() => (live.scroller().scrollTop -= 150));
			await sleep(200);
			const was = await page.evaluate(() => live.scroller().scrollTop);
			await size(1280);
			assert.ok((await fromEnd()) <= 1);
			await sleep(200);
			await size(390);
			const is = await page.evaluate(() => live.scroller().scrollTop);
			assert.ok(Math.abs(is - was) <= 2, `near the end, anchoring ${anchor}: from ${was} to ${is}`);
		}
		await page.evaluate(() => document.querySelector("#ending").remove());
		// But what pi writes at that end is followed: there is no more to scroll, and no arrow to say so.
		for (const anchor of ["auto", "none"]) {
			await anchoring(anchor);
			await end();
			await size(390, 800);
			await toEnd();
			await page.evaluate(() => (live.scroller().scrollTop -= 150));
			await sleep(200);
			await size(1280);
			assert.ok((await fromEnd()) <= 1);
			const height = await page.evaluate(() => live.scroller().scrollHeight);
			say("write");
			await page.waitForFunction((was) => live.scroller().scrollHeight > was + 300, {}, height);
			await settled(page);
			assert.ok((await fromEnd()) <= 1, `what is new at the end of a shorter text, anchoring ${anchor}: ${await fromEnd()}`);
			await page.waitForFunction(() => window.Pilark.S.agents.get("f-api").status === "idle", { timeout: 20_000 });
			await settled(page);
			await page.evaluate(() => document.querySelector("#ending").remove());
		}

		// The message box is as high as its text needs at the new width, also when a document changed the width before.
		await page.evaluate(() => live.write("a sentence that takes some room in the box ".repeat(8).trim()));
		const box = () => page.evaluate(() => [window.Pilark.input().clientHeight, window.Pilark.input().scrollHeight]);
		const heights = [];
		for (const width of [390, 844, 390, 1280, 1000]) {
			await size(width);
			const [height, needs] = await box();
			await page.evaluate(() => window.Pilark.autosize());
			assert.deepEqual([height, needs], await box(), `the message box at ${width} px`);
			heights.push(height);
		}
		assert.ok(heights[0] > heights[1] && heights[0] === heights[2], `${heights}`);
		await page.evaluate(() => live.write(""));

		// At its end it stays there, whatever the browser does by itself, and follows.
		for (const anchor of ["auto", "none"]) {
			await anchoring(anchor);
			await toEnd();
			for (const [width, height] of [[1280, 800], [800, 800], [390, 844], [844, 390], [390, 844], [1280, 800], [390, 800]]) {
				await size(width, height);
				assert.ok((await fromEnd()) <= 1, `at the end at ${width} px, anchoring ${anchor}: ${await fromEnd()}`);
			}
			// Its own scroll can be heard of before the new width.
			await page.evaluate(() => {
				document.querySelector("#app").style.maxWidth = "300px";
				live.scroller().scrollTop -= 200;
				live.scroller().dispatchEvent(new Event("scroll"));
			});
			await settled(page);
			assert.ok((await fromEnd()) <= 1, "a scroll before the new width");
			await page.evaluate(() => (document.querySelector("#app").style.maxWidth = ""));
			await settled(page);
			say("write");
			await page.waitForFunction(() => window.Pilark.S.agents.get("f-api").status === "working" && live.last().textContent.includes("Part 1"));
			for (const [width, height] of [[390, 844], [844, 390], [390, 844], [1280, 800], [390, 800]]) {
				await size(width, height);
				assert.ok((await fromEnd()) <= 1, `while pi writes at ${width} px, anchoring ${anchor}: ${await fromEnd()}`);
				await sleep(120);
			}
			// You read further up meanwhile, also in what pi is writing: there you stay.
			await page.waitForFunction(() => live.last().textContent.includes("Part 4"));
			await page.evaluate(() => {
				const heading = [...live.last().querySelectorAll("h2, h3, h4")][0];
				reading.into(3, heading.firstChild);
			});
			await sleep(200);
			for (const [px, what] of [[null, "in what pi writes"], [900, "further up"]]) {
				const was = px ? await read(px) : await page.evaluate(() => reading.line(true, [...live.last().querySelectorAll("h2, h3, h4")][0].firstChild));
				for (const width of [844, 390, 1280, 390]) {
					await size(width);
					await near(was, `${what} at ${width} px, anchoring ${anchor}`);
				}
				await near(was, `${what} and back, anchoring ${anchor}`, 2);
			}
			assert.equal(await page.evaluate(() => window.Pilark.S.agents.get("f-api").status), "working");
			await page.waitForFunction(() => window.Pilark.S.agents.get("f-api").status === "idle", { timeout: 20_000 });
			await settled(page);
			assert.ok((await fromEnd()) > 500, "it doesn't follow");
		}

		// The connection drops, and the transcript loads again: what you read stays, and then again at another width.
		await anchoring("none");
		await page.evaluate(() => (live.scroller().scrollTop += live.top("#i-u1") - live.top("#scroller") + 20));
		await settled(page);
		await size(844);
		const view = await page.evaluateHandle(() => {
			streams.offline = true;
			for (const c of streams.open) c.abort();
			window.before = live.top("#i-u1") - live.top("#scroller");
			return window.Pilark.S.view;
		});
		await page.waitForFunction(() => !window.Pilark.S.online);
		await settled(page);
		await page.evaluate(() => (streams.offline = false));
		await page.waitForFunction((v) => window.Pilark.S.online && window.Pilark.S.view !== v && !window.Pilark.S.view.loading, {}, view);
		await settled(page);
		const moved = () => page.evaluate(() => Math.abs(live.top("#i-u1") - live.top("#scroller") - before));
		assert.ok((await moved()) <= 1, "after a reconnect");
		await size(390);
		await size(844);
		assert.ok((await moved()) <= 2, "after a reconnect and a change of the width");

		// Earlier messages load above, and at once the width changes.
		say("long");
		await page.waitForFunction(() => window.Pilark.S.agents.has("f-long"));
		await open("f-long");
		await page.evaluate(() => (live.scroller().scrollTop = 0));
		await sleep(200);
		await page.evaluate(() => {
			window.first = document.querySelector("#transcript .msg.user");
			window.items = document.querySelectorAll("#transcript > *").length;
			document.querySelector("#olderBtn").click();
		});
		await page.waitForFunction(() => document.querySelectorAll("#transcript > *").length > items);
		const place = () => page.evaluate(() => first.getBoundingClientRect().top - live.scroller().getBoundingClientRect().top);
		const old = await place();
		await size(390);
		assert.ok(Math.abs((await place()) - old) <= 60, `earlier messages: from ${old} to ${await place()}`);
		await size(844);
		assert.ok(Math.abs((await place()) - old) <= 2, `earlier messages and back: from ${old} to ${await place()}`);

		// A new session is at its end, as always.
		await open("f-api");
		await page.evaluate(() => (live.scroller().scrollTop -= 500));
		await sleep(200);
		say("resume");
		await page.waitForSelector("#i-l71u");
		await settled(page);
		assert.equal(await fromEnd(), 0);
		await size(390);
		assert.ok((await fromEnd()) <= 1, "a session that came later");
	},

	/** The window gets narrow and wide again, as a tablet is turned: the documents go between pane and sheet, or wait, and what you read stays. */
	async rotate({ page, say, open }) {
		await page.evaluateOnNewDocument(network);
		await page.evaluateOnNewDocument(microphone);
		await page.reload();
		await page.waitForFunction(() => window.Pilark?.S.agents.has("f-api"));
		await open("f-api");
		const resize = (width, height = 800) => page.setViewport({ ...page.viewport(), width, height, deviceScaleFactor: 1 });
		const size = async (width, height) => {
			await resize(width, height);
			await settled(page);
		};
		/** The tabs beside the chat, the one on screen in brackets, or null; and the open sheet's title. */
		const now = () =>
			page.evaluate(() => ({
				pane: document.querySelector("#docPane") && [...document.querySelectorAll("#docPane [role=tab]")].map((t) => (t.getAttribute("aria-selected") === "true" ? `[${t.textContent}]` : t.textContent).replace(/\u00a0/g, " ")).join(" "),
				sheet: document.querySelector("#sheet").hidden ? null : live.title() ?? "",
				views: document.querySelectorAll(".doc-body").length,
			}));
		const focused = () => page.evaluate(() => document.activeElement.getAttribute("aria-label") ?? document.activeElement.id);
		const until = (words) => page.waitForFunction((w) => document.querySelector(".doc-body")?.textContent.includes(w), {}, words);
		const fromStep = (path) => page.evaluate((p) => { const b = [...document.querySelectorAll(".tool-open")].findLast((b) => b.getAttribute("aria-label") === `Open ${p}`); b.focus(); b.click(); }, path);
		const press = (key) => page.keyboard.press(key);
		const click = (selector) => page.$eval(selector, (b) => b.click());
		const [PLAN, ARCHIVE] = ["docs/plans/rounding.md", "docs/archive/rounding.md"];
		const both = "rounding.md · docs/plans [rounding.md · docs/archive]";
		const beside = { pane: both, sheet: null, views: 1 };
		const over = { pane: null, sheet: "rounding.md", views: 1 };
		const waiting = { pane: null, sheet: null, views: 0 };
		const openBoth = async () => {
			await fromStep(PLAN);
			await until("Round totals once");
			await fromStep(ARCHIVE);
			await until("From docs/archive");
			await settled(page);
		};
		/** The line at the top of a long paragraph: marks it, or says where it is now. */
		const line = (mark = false) =>
			page.evaluate(async (mark) => {
				// Where the sheet slides in, its lines are at fractions of a pixel.
				await Promise.all((document.querySelector(".sheet-panel")?.getAnimations() ?? []).map((x) => x.finished));
				const text = [...document.querySelectorAll(".doc-body p")].at(-1).firstChild;
				const at = (index) => {
					const range = document.createRange();
					range.setStart(text, index);
					range.setEnd(text, index + 1);
					return range.getBoundingClientRect().top - live.top(".doc-body");
				};
				if (mark) for (window.marked = 0; at(marked) < -5; ) marked += 5;
				return at(marked);
			}, mark);
		/** To the middle of that paragraph, with the browser's own scroll anchoring or without it (Safari). */
		const read = async (anchor) => {
			await page.evaluate((a) => {
				const body = document.querySelector(".doc-body");
				body.style.overflowAnchor = a;
				body.scrollTop += [...document.querySelectorAll(".doc-body p")].at(-1).getBoundingClientRect().top - live.top(".doc-body") + 300;
			}, anchor);
			await sleep(200); // it is noted
			const top = await line(true);
			assert.ok((await page.evaluate(() => marked)) > 400);
			return top;
		};
		// Wrapped anew, it can be on the line above, which is 25.6 px high. Scrolling rounds to whole pixels, before and after.
		const near = async (was, what, within = 27) => {
			const is = await line();
			assert.ok(Math.abs(is - was) <= within, `${what}: from ${was} to ${is}`);
		};

		/** The same in the chat, in which a paragraph is made long. */
		await page.evaluate(() => {
			const p = document.querySelector("#i-a3 .md p");
			p.textContent = Array.from({ length: 2500 }, (_, i) => `word${i}`).join(" ");
			const at = (index) => {
				const range = document.createRange();
				range.setStart(p.firstChild, index);
				range.setEnd(p.firstChild, index + 1);
				return range.getBoundingClientRect().top - live.scroller().getBoundingClientRect().top;
			};
			window.chat = {
				read: (anchor) => {
					live.scroller().style.overflowAnchor = anchor;
					live.scroller().scrollTop += at(0) + 900;
					for (chat.index = 0; at(chat.index) < -5; ) chat.index += 5;
					return at(chat.index);
				},
				line: () => at(chat.index),
			};
		});
		const chatNear = async (was, what, within = 26) => {
			const is = await page.evaluate(() => chat.line());
			assert.ok(Math.abs(is - was) <= within, `the chat ${what}: from ${was} to ${is}`);
		};

		// Both ways, as an iPad is turned, and by mouse: the same tabs, the same lines, the focus in the document's frame.
		await size(1280);
		say("doc more");
		await page.waitForFunction(() => [...document.querySelectorAll(".tool-open")].some((b) => b.getAttribute("aria-label").includes("offline")));
		await openBoth();
		assert.deepEqual(await now(), beside);
		for (const anchor of ["auto", "none"]) {
			const chat = await page.evaluate((a) => window.chat.read(a), anchor);
			const was = await read(anchor);
			await page.focus(".doc-body");
			await size(800);
			await page.evaluate((a) => (document.querySelector(".doc-body").style.overflowAnchor = a), anchor);
			assert.deepEqual([await now(), await focused()], [over, "sheetTitle"]);
			await near(was, `into the sheet, anchoring ${anchor}`);
			await chatNear(chat, `into the sheet, anchoring ${anchor}`);
			await size(1280);
			assert.deepEqual([await now(), await focused()], [beside, "docTab"]);
			await near(was, `and back, anchoring ${anchor}`, 2);
			await chatNear(chat, `and back, anchoring ${anchor}`, 2);
			// In steps, as a window is resized by its edge.
			for (const width of [1200, 1100, 1010, 990, 900, 700, 600]) await size(width);
			await near(was, `in steps, anchoring ${anchor}`);
			await chatNear(chat, `in steps, anchoring ${anchor}`);
			await sleep(200);
			for (const width of [900, 1000, 1150, 1280]) await size(width);
			await near(was, `in steps and back, anchoring ${anchor}`, 2);
			await chatNear(chat, `in steps and back, anchoring ${anchor}`, 2);
		}
		// While you still scroll, nothing older than a moment counts.
		await page.evaluate(() => (document.querySelector(".doc-body").scrollTop += 200));
		await settled(page);
		const scrolled = await line(true);
		await size(800);
		await sleep(200);
		await size(1280);
		assert.deepEqual(await now(), beside);
		assert.ok(Math.abs((await line()) - scrolled) <= 226);

		// Several times quickly.
		await Promise.all([800, 1280, 999, 1000, 700, 1180, 820].map((width) => resize(width)));
		await settled(page);
		assert.deepEqual(await now(), over);
		await Promise.all([1280, 800, 1280].map((width) => resize(width)));
		await settled(page);
		assert.deepEqual(await now(), beside);

		// A newer version stays offered.
		await page.evaluate(() => [...document.querySelectorAll("#docPane [role=tab]")][0].click());
		await until("Round totals once");
		say("doc");
		await page.waitForSelector(".doc-fresh:not([hidden])");
		const text = await page.$eval(".doc-body", (b) => b.textContent);
		for (const width of [800, 1280]) {
			await size(width);
			assert.deepEqual([(await now()).views, !!(await page.$(".doc-fresh:not([hidden])")), await page.$eval(".doc-body", (b) => b.textContent)], [1, true, text], `offered at ${width} px`);
		}
		await page.click(".doc-fresh");
		await size(800);
		assert.equal(await page.$$eval(".doc-body .md-box.done", (l) => l.length), 2, "the latest goes too");
		await size(1280);
		assert.equal((await now()).pane, "[rounding.md · docs/plans] rounding.md · docs/archive");
		await page.evaluate(() => [...document.querySelectorAll("#docPane [role=tab]")][1].click());

		// Where a sheet would cover what you do, all of them wait: the menu, your message, a question, an image, voice mode, dictation.
		await page.evaluate(() => (document.querySelector("#menuBtn").focus(), document.querySelector("#menuBtn").click()));
		const menu = (await now()).sheet;
		await size(800);
		assert.deepEqual(await now(), { ...waiting, sheet: menu }, "the menu stays");
		await size(1280);
		assert.deepEqual(await now(), { ...beside, sheet: menu });
		await size(800);
		await press("Escape");
		assert.deepEqual([await now(), await focused()], [waiting, "Menu"]);
		await size(1280);
		assert.deepEqual([await now(), await focused()], [beside, "Menu"]);

		await page.focus("#input");
		await page.keyboard.type("Round the totals");
		await page.evaluate(() => document.querySelector("#input").setSelectionRange(5, 9));
		const field = () => page.$eval("#input", (i) => [document.activeElement === i, i.value, i.selectionStart, i.selectionEnd]);
		for (const [width, is] of [[800, waiting], [1280, beside]]) {
			await size(width);
			assert.deepEqual([await now(), await field()], [is, [true, "Round the totals", 5, 9]], `writing at ${width} px`);
		}

		say("type");
		await page.waitForSelector("#prompts input");
		await page.focus("#prompts input");
		await page.keyboard.type("cents");
		for (const [width, is] of [[800, waiting], [1280, beside]]) {
			await size(width);
			assert.deepEqual([await now(), await page.evaluate(() => document.activeElement.closest("#prompts") && document.activeElement.value)], [is, "cents"], `answering at ${width} px`);
		}
		say("answer");
		await page.waitForFunction(() => !document.querySelector("#prompts .prompt"));

		const viewing = () => page.evaluate(() => !!document.querySelector(".viewer-stage")?.checkVisibility());
		await click("#transcript .thumbs button");
		assert.equal(await viewing(), true);
		await size(800);
		assert.deepEqual([await now(), await viewing()], [waiting, true], "looking at an image");
		await size(1280);
		await press("Escape");
		assert.deepEqual(await now(), beside);

		const d = dictation(page);
		await d.down();
		await d.until("rec");
		await page.evaluate(() => (document.querySelector(".doc-body").focus(), document.activeElement.id));
		for (const [width, is] of [[800, waiting], [1280, beside]]) {
			await size(width);
			assert.deepEqual([await now(), await page.evaluate(() => [mic.now().strip, mic.on() > 0])], [is, ["rec", true]], `dictating at ${width} px`);
		}
		await d.click("#dictBar .rec-x");
		await d.up();
		await page.waitForFunction(() => mic.now().strip !== "rec");

		await page.evaluate(() => live.write(""));
		const v = await voice(page);
		await v.start();
		for (const [width, is] of [[800, waiting], [1280, beside]]) {
			await size(width);
			assert.deepEqual([await now(), (await v.has()).open], [is, true], `voice mode at ${width} px`);
		}
		await v.click("#vEnd");
		await page.waitForFunction(() => document.querySelector("#voice").hidden);

		// Opening one while they wait adds it to them; one that waits comes to the front, also when that is known only later.
		await page.focus("#input");
		await size(800);
		await fromStep("docs/plans/export.md");
		await page.waitForFunction(() => live.title() === "export.md" && document.querySelector(".doc-note[hidden]"));
		await size(1280);
		assert.equal((await now()).pane, "rounding.md · docs/plans rounding.md · docs/archive [export.md]");
		await page.focus("#input");
		await size(800);
		say("doc");
		await sleep(300);
		await fromStep(PLAN);
		await until("Round totals once");
		await settled(page);
		assert.deepEqual(await now(), over);
		await size(1280);
		assert.equal((await now()).pane, "[rounding.md · docs/plans] rounding.md · docs/archive export.md", "one tab for a file");

		// Closing the sheet closes them all, and so does the list. The focus goes back to what opened the document.
		await size(800);
		await press("Escape");
		assert.deepEqual([await now(), await focused()], [waiting, `Open ${PLAN}`]);
		await size(1280);
		assert.deepEqual(await now(), waiting, "no pane");
		await openBoth();
		await size(800);
		await click(".doc-more");
		await page.evaluate(() => [...document.querySelectorAll("#docActions .row")].find((r) => r.textContent.includes("All files")).click());
		await page.waitForSelector(".documents .row");
		await size(1280);
		assert.deepEqual(await now(), { ...waiting, sheet: "Files" });
		await press("Escape");

		// Opened in the sheet, it goes beside the chat, and its opener gets the focus after the last one.
		await size(800);
		await fromStep(ARCHIVE);
		await until("From docs/archive");
		assert.deepEqual(await now(), over);
		const opened = await read("none");
		await size(1280);
		assert.deepEqual([await now(), await focused()], [{ pane: "[rounding.md]", sheet: null, views: 1 }, "docTab"]);
		await near(opened, "opened in the sheet");
		await press("Escape");
		assert.deepEqual([await now(), await focused()], [waiting, `Open ${ARCHIVE}`]);

		// The on-screen keyboard changes only the height.
		await openBoth();
		for (const [height, kb] of [[450, true], [800, false]]) {
			await page.evaluate((on) => (document.documentElement.classList.toggle("kb", on), document.documentElement.style.setProperty("--kb", on ? "350px" : "0px")), kb);
			await size(1280, height);
			assert.deepEqual(await now(), beside, `${height} px high`);
		}

		// Another session: those that wait are gone. One in the sheet stays there, as its session isn't on screen.
		await page.focus("#input");
		await size(800);
		assert.deepEqual(await now(), waiting);
		await open("f-web");
		await size(1280);
		assert.deepEqual(await now(), waiting, "another session");
		await open("f-api");
		await size(800);
		await fromStep(PLAN);
		await until("Round totals once");
		await open("f-web");
		await size(1280);
		assert.deepEqual(await now(), over, "of a session that isn't on screen");
		await size(800);
		await size(1280);
		await press("Escape");
		assert.deepEqual(await now(), waiting);
	},

	/** The line between chat and document: by mouse, finger and keyboard, within its limits, remembered, and what you read stays. */
	async divider({ page, say, open }) {
		const size = async (width, touch = false) => {
			await page.setViewport({ width, height: 800, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch });
			await settled(page);
		};
		/** The chat's and the document's width. */
		const widths = () => page.evaluate(() => ["#app", "#docPane"].map((s) => document.querySelector(s)?.getBoundingClientRect().width));
		const line = () => page.evaluate(() => document.querySelector("#docDivider").getBoundingClientRect().left);
		const openIt = async () => {
			await page.evaluate(() => [...document.querySelectorAll(".tool-open")].findLast((b) => b.getAttribute("aria-label") === "Open docs/plans/rounding.md").click());
			await page.waitForSelector(".doc-body table");
			await settled(page);
		};
		const again = async () => {
			await page.reload();
			await page.waitForFunction(() => window.Pilark?.S.agents.has("f-api"));
			await open("f-api");
			await openIt();
		};
		/** From the line on, over some way there and on to `by`. */
		const drag = async (by, { via = [], drop = true } = {}) => {
			const x = (await line()) + 5;
			await page.mouse.move(x, 300);
			await page.mouse.down();
			for (const to of [...via, by]) await page.mouse.move(x + to, 320, { steps: 8 });
			if (drop) await page.mouse.up();
			await settled(page);
		};
		const press = async (key) => {
			await page.keyboard.press(key);
			await settled(page);
		};

		await size(1280);
		await again();
		assert.deepEqual(await widths(), [640, 640]);

		// By mouse. Until you let go only the line moves, no text gets selected, and the focus stays in your message.
		await page.focus("#input");
		await drag(-100, { drop: false });
		assert.deepEqual([await widths(), await line()], [[640, 640], 540], "only the line");
		await page.mouse.up();
		await settled(page);
		assert.deepEqual([await widths(), await line()], [[540, 740], 540]);
		assert.deepEqual(await page.evaluate(() => [document.activeElement.id, getSelection().toString()]), ["input", ""]);
		await page.mouse.move(900, 300, { steps: 4 });
		assert.deepEqual([await widths(), await line()], [[540, 740], 540], "it no longer follows");
		await drag(-900);
		assert.deepEqual(await widths(), [400, 880], "the chat's limit");
		await drag(1200);
		assert.deepEqual(await widths(), [860, 420], "the document's limit");
		await page.mouse.click((await line()) + 5, 300, { count: 2 });
		await settled(page);
		assert.deepEqual(await widths(), [640, 640], "a double click");
		// 12 px along the whole height, beside the chat's scroll bar and the document's text.
		const holds = (offsets, y) => page.evaluate((list, y) => list.map((x) => !!document.elementFromPoint(document.querySelector("#docPane").getBoundingClientRect().left + x, y)?.closest("#docDivider")), offsets, y);
		for (const y of [1, 25, 400, 798]) assert.deepEqual(await holds([-1, 0, 11, 13], y), [false, true, true, false], `at ${y}`);

		// By keyboard, with what a screen reader reads.
		await page.focus("#docTab");
		await page.keyboard.down("Shift");
		await press("Tab");
		await page.keyboard.up("Shift");
		const says = () => page.evaluate(() => [document.activeElement.getAttribute("role"), ...["label", "valuemin", "valuenow", "valuemax", "valuetext"].map((a) => document.activeElement.getAttribute(`aria-${a}`))]);
		assert.deepEqual(await says(), ["separator", "Divider between chat and file", "31", "50", "67", "Chat 50 %, file 50 %"]);
		for (const [key, chat] of [["ArrowLeft", 616], ["ArrowLeft", 592], ["ArrowRight", 616], ["Home", 400], ["ArrowLeft", 400], ["End", 860], ["ArrowRight", 860], ["Enter", 640]]) {
			await press(key);
			assert.deepEqual(await widths(), [chat, 1280 - chat], key);
		}
		await press("Home");
		assert.deepEqual((await says()).slice(2), ["31", "31", "67", "Chat 31 %, file 69 %"]);

		// Remembered as a share of the window, also where a smaller one leaves it less.
		await page.keyboard.press("Escape");
		await openIt();
		assert.deepEqual(await widths(), [400, 880], "opened again");
		await again();
		assert.deepEqual(await widths(), [400, 880], "loaded again");
		await size(1600);
		assert.deepEqual(await widths(), [500, 1100], "a larger window");
		await size(1000);
		assert.deepEqual(await widths(), [400, 600], "a smaller one");
		await page.focus("#docDivider");
		await press("ArrowLeft"); // it is at the limit already
		await size(1280);
		assert.deepEqual(await widths(), [400, 880], "and back");
		for (const broken of ["{", "7", '"0.7"', "-1"]) {
			await page.evaluate((v) => localStorage.setItem("pilark-document-width", v), broken);
			await again();
			assert.deepEqual(await widths(), [640, 640], broken);
		}
		await page.evaluate(() => localStorage.setItem("pilark-document-width", "0.6"));
		const blocked = await page.evaluateOnNewDocument(() => {
			const { getItem } = Storage.prototype;
			Storage.prototype.getItem = function (key) {
				if (key === "pilark-document-width") throw new DOMException("blocked", "SecurityError");
				return getItem.call(this, key);
			};
		});
		await again();
		assert.deepEqual(await widths(), [640, 640], "blocked storage");
		await page.removeScriptToEvaluateOnNewDocument(blocked.identifier);
		await page.evaluate(() => localStorage.removeItem("pilark-document-width"));

		// What you read stays, with the browser's own scroll anchoring and without it: in the middle of long paragraphs.
		say("doc more");
		await page.waitForFunction(() => [...document.querySelectorAll(".tool-open")].some((b) => b.getAttribute("aria-label").includes("offline")));
		await page.evaluate(() => [...document.querySelectorAll(".tool-open")].find((b) => b.getAttribute("aria-label") === "Open docs/archive/rounding.md").click());
		await page.waitForFunction(() => document.querySelector(".doc-body")?.textContent.includes("From docs/archive"));
		await page.evaluate(() => {
			document.querySelector("#i-a3 .md p").textContent = Array.from({ length: 2500 }, (_, i) => `word${i}`).join(" ");
			const texts = () => [[live.scroller(), document.querySelector("#i-a3 .md p").firstChild], [document.querySelector(".doc-body"), [...document.querySelectorAll(".doc-body p")].at(-1).firstChild]];
			const at = (view, text, index) => {
				const range = document.createRange();
				range.setStart(text, index);
				range.setEnd(text, index + 1);
				return range.getBoundingClientRect().top - view.getBoundingClientRect().top;
			};
			window.reading = {
				start: (anchor) => texts().forEach(([view, text], i) => ((view.style.overflowAnchor = anchor), (view.scrollTop += at(view, text, 0) + [500, 300][i]))),
				/** For each, the first character of the line at the top. */
				mark: () => (reading.marks = texts().map(([view, text]) => { let i = 0; while (at(view, text, i) < -12) i += 5; return i; })),
				where: () => texts().map(([view, text], i) => at(view, text, reading.marks[i])),
			};
		});
		for (const anchor of ["auto", "none"]) {
			await page.evaluate(() => (live.scroller().scrollTop = live.scroller().scrollHeight)); // moving up from there lets go of the end
			await settled(page);
			await page.evaluate((a) => reading.start(a), anchor);
			await settled(page);
			assert.ok((await page.evaluate(() => reading.mark())).every((i) => i > 400));
			const was = await page.evaluate(() => reading.where());
			const stays = async (within, what) => {
				const is = await page.evaluate(() => reading.where());
				assert.ok(is.every((y, i) => Math.abs(y - was[i]) <= within), `${what}, anchoring ${anchor}: from ${was} to ${is}`);
			};
			await drag(-150, { via: [200, -200, 90] });
			await stays(26, "dragged");
			await drag(150);
			await stays(2, "and back");
			await page.focus("#docDivider");
			for (let i = 0; i < 7; i++) await press("ArrowRight");
			await stays(26, "seven steps");
			for (let i = 0; i < 7; i++) await press("ArrowLeft");
			await stays(2, "and back by keyboard");
		}
		// Cite goes with its text. A popover, which is placed once, closes.
		await page.evaluate(() => {
			const text = document.querySelector("#i-a3 .md p").firstChild;
			const { startOffset } = document.caretRangeFromPoint(200, live.scroller().getBoundingClientRect().top + 250);
			getSelection().setBaseAndExtent(text, startOffset, text, startOffset + 5);
		});
		const cite = () =>
			page.evaluate(() => {
				const [pill, words] = [document.querySelector("#citeBtn"), getSelection().getRangeAt(0)].map((n) => n.getBoundingClientRect());
				return [Math.round(pill.top - words.bottom), pill.right <= document.querySelector("#app").getBoundingClientRect().right];
			});
		await page.waitForFunction(() => !document.querySelector("#citeBtn").hidden);
		await sleep(300); // it slides in
		const beside = await cite();
		await page.evaluate(() => document.querySelector(".doc-more").click());
		await page.focus("#docDivider");
		await press("Home");
		await settled(page);
		assert.deepEqual([await cite(), await page.$("#docPane [data-open]")], [beside, null]);
		await press("Enter");
		await page.evaluate(() => getSelection().removeAllRanges());
		// At its end it stays there.
		await page.evaluate(() => (live.scroller().scrollTop = live.scroller().scrollHeight));
		await settled(page);
		await drag(-200);
		assert.ok((await page.evaluate(() => live.fromEnd())) <= 1);
		await drag(200);
		assert.ok((await page.evaluate(() => live.fromEnd())) <= 1);
		// The note over the text takes two lines at one width and one at the other: the text stays also when it goes.
		await page.evaluate(() => [...document.querySelectorAll("#docPane [role=tab]")].find((t) => t.textContent.includes("plans")).click());
		say("doc delete");
		await page.waitForFunction(() => document.querySelector(".doc-note:not([hidden])")?.textContent.includes("stays here until you close it"));
		await page.focus("#docDivider");
		await press("Home");
		const noted = () => page.evaluate(() => [document.querySelector(".doc-note").offsetHeight, live.top(".doc-body table")]);
		const [high] = await noted();
		await press("End");
		await page.evaluate(() => (document.querySelector(".doc-body").scrollTop = 200));
		const [higher, table] = await noted();
		assert.ok(higher > high, `${high} and ${higher} px`);
		say("doc");
		await page.waitForSelector(".doc-fresh:not([hidden])");
		await page.click(".doc-fresh");
		await page.waitForSelector(".doc-note[hidden]");
		assert.ok(Math.abs((await noted())[1] - table) <= 1, "the text under the note");
		await page.focus("#docDivider");
		await press("Enter");

		// By finger: only at the grip, and a gesture the browser takes away ends where it was.
		await size(1280, true);
		await again();
		const grip = await page.evaluate(() => {
			const { x, y, width, height } = document.querySelector("#docDivider .grip").getBoundingClientRect();
			return { x: x + width / 2, y: y + height / 2, width, height };
		});
		assert.deepEqual([grip.width, grip.height, grip.x, grip.y], [44, 44, 640, 400]);
		assert.deepEqual([await holds([-21, 21], 400), await holds([-23, 23], 400), await holds([-8, 13], 340)], [[true, true], [false, false], [false, false]], "text beside the line is free");
		const finger = await page.createCDPSession();
		const touch = (type, ...at) => finger.send("Input.dispatchTouchEvent", { type, touchPoints: at.map(([x, y]) => ({ x, y })) });
		await touch("touchStart", [643, 200]);
		await touch("touchMove", [500, 200]);
		await touch("touchEnd");
		await settled(page);
		assert.deepEqual(await widths(), [640, 640], "beside the grip");
		await touch("touchStart", [645, 405]);
		await touch("touchMove", [600, 405]);
		await touch("touchMove", [545, 430]);
		await touch("touchEnd");
		await settled(page);
		assert.deepEqual(await widths(), [540, 740], "at the grip");
		await page.touchscreen.tap(540, 400);
		await page.touchscreen.tap(540, 400);
		await settled(page);
		assert.deepEqual(await widths(), [640, 640], "a double tap");
		await touch("touchStart", [640, 400]);
		await touch("touchMove", [540, 400]);
		await touch("touchEnd");
		await settled(page);
		await touch("touchStart", [540, 400]);
		await touch("touchMove", [580, 400]);
		await touch("touchMove", [590, 400]);
		await touch("touchCancel");
		await settled(page);
		assert.deepEqual([await widths(), await line()], [[590, 690], 590], "canceled");
		await touch("touchStart", [800, 400]);
		await touch("touchMove", [700, 400]);
		await touch("touchEnd");
		await settled(page);
		assert.deepEqual(await widths(), [590, 690]);
		// Its session goes meanwhile, and the pane with it: the line in the next one is where it was.
		await touch("touchStart", [590, 400]);
		await touch("touchMove", [500, 400]);
		await open("f-web");
		await touch("touchEnd");
		await open("f-api");
		await openIt();
		assert.deepEqual(await widths(), [590, 690]);
	},

	/** A wide window: how much of it the chat, a sheet and a document take. */
	async widths({ page, say, open }) {
		await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 });
		await page.reload();
		await page.waitForFunction(() => window.Pilark?.S.agents.has("f-api"));
		await open("f-api");
		/** How wide each is, when it is in the middle of the window. */
		const widths = (...selectors) =>
			page.evaluate(
				(all) =>
					all.map((s) => {
						const { left, right, width } = document.querySelector(s).getBoundingClientRect();
						return Math.abs(left + right - innerWidth) <= 20 ? Math.round(width) : `${s}: ${left} to ${right}`; // a scroll bar may take some
					}),
				selectors,
			);
		assert.deepEqual(await widths("#transcript", "#composer > :not([hidden])"), [1000, 1000], "the chat");
		await page.evaluate(() => document.querySelector("#sessionBtn").click());
		await page.waitForSelector(".sheet-panel .row");
		await settled(page);
		assert.deepEqual(await widths(".sheet-panel"), [880], "a sheet");
		await page.evaluate(() => document.querySelector(".sheet-close").click());

		say("doc table");
		await page.waitForFunction(() => [...document.querySelectorAll(".tool-open")].some((b) => b.getAttribute("aria-label").includes("docs/plans/rounding.md")));
		await page.evaluate(() => [...document.querySelectorAll(".tool-open")].findLast((b) => b.getAttribute("aria-label").includes("docs/plans/rounding.md")).click());
		await page.waitForFunction(() => document.querySelectorAll(".doc-body tr").length > 40);
		await page.click("#docFull");
		await page.evaluate(() => {
			const code = document.createElement("pre");
			code.textContent = "x".repeat(400);
			document.querySelector(".doc-body > .md").append(code);
		});
		await settled(page);
		assert.deepEqual(await widths(".doc-body h1", ".doc-body pre"), [1000, 1400], "the text and code");
		const [table] = await widths(".doc-body table");
		assert.ok(table > 1000 && table <= 1400, `a table wider than the text: ${table}`);
	},

	/** A document in the whole window: your places in it and in the hidden chat, which goes on, and what the bar over it says. */
	async fullWidth({ page, say, open }) {
		await page.evaluateOnNewDocument(network);
		await page.evaluateOnNewDocument(microphone);
		await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
		await page.reload();
		await page.waitForFunction(() => window.Pilark?.S.agents.has("f-api"));
		await open("f-api");
		await page.evaluate(() => {
			const last = () => [...document.querySelectorAll(".doc-body p")].at(-1).firstChild;
			const at = (text, index) => {
				const range = document.createRange();
				range.setStart(text, index);
				range.setEnd(text, index + 1);
				return range.getBoundingClientRect().top;
			};
			window.reading = {
				/** Into a long paragraph of the document, or of the chat. */
				doc: (by = 300) => (document.querySelector(".doc-body").scrollTop += at(last(), 0) - live.top(".doc-body") + by),
				chat: () => (live.scroller().scrollTop += at(document.querySelector("#i-a3 .md p").firstChild, 0) - live.top("#scroller") + 500),
				/** Marks the line at the top of a view, or says how far it is from there now. */
				line: (view, mark) => {
					const text = view === ".doc-body" ? last() : document.querySelector("#i-a3 .md p").firstChild;
					const from = live.top(view);
					if (mark) for (reading[view] = 0; at(text, reading[view]) - from < -5; ) reading[view] += 5;
					return at(text, reading[view]) - from;
				},
				/** Where the marked line is in the window. */
				where: () => at(last(), reading[".doc-body"]),
			};
		});
		const line = (view, mark = false) => page.evaluate((v, m) => reading.line(v, m), view, mark);
		const near = (is, was, what, within = 26) => assert.ok(Math.abs(is - was) <= within, `${what}: from ${was} to ${is}`);
		const now = () =>
			page.evaluate(() => {
				const wide = (s) => Math.round(document.querySelector(s)?.getBoundingClientRect().width ?? 0);
				return { chat: wide("#app"), document: wide("#docPane"), focus: document.activeElement.id };
			});
		const bar = () => page.evaluate(() => document.querySelector(".doc-waits")?.textContent.replace(/\s+/g, " ").trim() ?? null);
		const says = (words) => page.waitForFunction((w) => (document.querySelector(".doc-waits")?.textContent.replace(/\s+/g, " ").trim() ?? null) === w, { timeout: 5000 }, words);
		const toggle = async () => {
			await page.click("#docFull");
			await settled(page);
		};
		const fromStep = async (path, words) => {
			await page.evaluate((p) => { const b = [...document.querySelectorAll(".tool-open")].findLast((b) => b.getAttribute("aria-label") === `Open ${p}`); b.focus(); b.click(); }, path);
			await page.waitForFunction((w) => document.querySelector(".doc-body")?.textContent.includes(w), {}, words);
			await settled(page);
		};
		const PLAN = ["docs/plans/rounding.md", "Round totals once"];
		const LONG = ["docs/archive/rounding.md", "From docs/archive"];
		const INFRA = "infra needs you";
		const ASKS = "pi asks: Allow file change?";
		const full = { chat: 0, document: 1280, focus: "docFull" };
		const split = { chat: 616, document: 664, focus: "docFull" };

		say("keep");
		say("doc more");
		await page.waitForFunction(() => [...document.querySelectorAll(".tool-open")].some((b) => b.getAttribute("aria-label").includes("offline")));
		await page.evaluate(() => (document.querySelector("#i-a3 .md p").textContent = Array.from({ length: 2500 }, (_, i) => `word${i}`).join(" ")));
		await fromStep(...PLAN);
		await fromStep(...LONG);
		await page.focus("#docDivider");
		await page.keyboard.press("ArrowLeft");
		await settled(page);

		// Both ways: the lines at the top of both stay, with the browser's own scroll anchoring and without it (Safari).
		for (const anchor of ["auto", "none"]) {
			await page.evaluate((a) => {
				for (const view of [live.scroller(), document.querySelector(".doc-body")]) view.style.overflowAnchor = a;
				live.scroller().scrollTop = live.scroller().scrollHeight;
			}, anchor);
			await settled(page);
			await page.evaluate(() => (reading.doc(), reading.chat()));
			await sleep(200); // the document's place is noted
			const [doc, chat] = [await line(".doc-body", true), await line("#scroller", true)];
			assert.ok((await page.evaluate(() => Math.min(reading[".doc-body"], reading["#scroller"]))) > 400);
			await toggle();
			assert.deepEqual([await now(), await bar()], [full, INFRA]);
			near(await line(".doc-body"), doc, `full width, anchoring ${anchor}`);
			assert.deepEqual(await page.evaluate(() => [document.querySelector("#docFull").getAttribute("aria-label"), !!document.querySelector("#docDivider"), getComputedStyle(document.querySelector("#app")).display]), ["Show chat", false, "none"]);
			await sleep(200);
			if (anchor === "auto") await toggle();
			else await page.keyboard.press("Escape");
			await settled(page);
			assert.deepEqual([await now(), await bar()], [split, ""]);
			near(await line(".doc-body"), doc, `the document, anchoring ${anchor}`, 2);
			near(await line("#scroller"), chat, `the chat, anchoring ${anchor}`, 2);
		}
		await page.waitForFunction(() => !document.querySelector("#jumpBtn").hidden);

		// pi writes meanwhile. You weren't at the end: you are where you were. The keyboard only reaches the document.
		const chat = await line("#scroller");
		await toggle();
		say("work");
		await page.waitForSelector("#t-t9 .live");
		for (let i = 0; i < 12; i++) {
			await page.keyboard.press("Tab");
			assert.ok(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest("#docPane")), "the focus in the hidden chat");
		}
		say("done");
		await page.waitForFunction(() => document.querySelector("#t-t9 .result")?.textContent.includes("pull/918"));
		await page.evaluate(() => document.activeElement.blur()); // Escape works also when nothing has the focus
		await page.keyboard.press("Escape");
		await settled(page);
		near(await line("#scroller"), chat, "the chat after new items", 2);
		// At the end: at its end, also in the middle of what pi writes, and after its transcript loaded again.
		await page.evaluate(() => (live.scroller().scrollTop = live.scroller().scrollHeight));
		await settled(page);
		await toggle();
		say("write");
		await page.waitForFunction(() => live.last().textContent.includes("Part 2"));
		await toggle();
		assert.ok((await page.evaluate(() => live.fromEnd())) <= 1, "at the end while pi writes");
		await toggle();
		await page.waitForFunction(() => live.last().textContent.includes("Part 6"));
		await page.waitForFunction(() => window.Pilark.S.agents.get("f-api").status === "idle");
		await toggle();
		assert.ok((await page.evaluate(() => live.fromEnd())) <= 1, "at the end");
		await page.waitForFunction(() => document.querySelector("#jumpBtn").hidden);
		// The connection drops meanwhile: the transcript loads again, and you are where you were reading.
		const drop = () =>
			page.evaluate(() => {
				streams.offline = true;
				for (const c of streams.open) c.abort();
			});
		const back = async () => {
			await page.evaluate(() => (streams.offline = false));
			await page.waitForFunction(() => window.Pilark.S.online && !window.Pilark.S.view.loading, { timeout: 20000 });
			await settled(page);
		};
		await page.evaluate(() => (live.scroller().scrollTop -= 700));
		await settled(page);
		const top = () => page.evaluate(() => Math.round(live.last().getBoundingClientRect().top));
		const was = await top();
		await toggle();
		await drop();
		await says("Reconnecting…");
		const loaded = await page.evaluateHandle(() => window.Pilark.S.view);
		await back();
		await says(INFRA);
		assert.ok(await page.evaluate((v) => v !== window.Pilark.S.view, loaded), "loaded again");
		await toggle();
		near(await top(), was, "the chat after a reconnect", 2);

		// The bar comes and goes: the lines you read stay where they are, also at the document's very end. First without any.
		await page.evaluate(() => window.Pilark.openAgent("f-infra")); // it has no messages
		await page.waitForFunction(() => !window.Pilark.S.view.loading && document.querySelector("#prompts .prompt"));
		await page.evaluate(() => document.querySelector("#prompts .prompt .pact button").click());
		await page.waitForFunction(() => !document.querySelector("#prompts .prompt"));
		await open("f-api");
		assert.equal((await now()).document, 0);
		await fromStep(...PLAN);
		await fromStep(...LONG);
		assert.deepEqual({ ...(await now()), focus: "" }, { ...split, focus: "" }, "opened again: beside the chat");
		await toggle();
		assert.equal(await bar(), "");
		for (const [what, by] of [["in the middle", 300], ["at the end", 9999]]) {
			await page.evaluate((by) => reading.doc(by), by);
			await sleep(200);
			await line(".doc-body", true);
			const y = await page.evaluate(() => reading.where());
			const stays = async (when) => {
				await settled(page);
				near(await page.evaluate(() => reading.where()), y, `${what}, ${when}`, 1);
			};
			const asked = Date.now();
			say("ask");
			await says(ASKS);
			assert.ok(Date.now() - asked < 1000);
			assert.deepEqual(await page.evaluate(() => [document.querySelector(".doc-waits").getAttribute("aria-live"), document.querySelector(".doc-waits button").getAttribute("aria-label")]), ["assertive", "pi asks: Allow file change? Show the question"]);
			await stays("asked");
			await drop();
			await page.waitForFunction(() => !window.Pilark.S.online);
			await settled(page);
			assert.equal(await bar(), ASKS, "the question comes first");
			await back();
			await page.focus(".doc-waits button");
			say("answer");
			await says("");
			await stays("answered elsewhere");
			assert.equal((await now()).focus, "docTab", "from the bar that went");
			await drop();
			await says("Reconnecting…");
			await stays("reconnecting");
			assert.equal(await page.$(".doc-waits button"), null);
			await back();
			await says("");
			await stays("reconnected");
		}

		// To the question.
		say("ask");
		await says(ASKS);
		await page.click(".doc-waits button");
		await settled(page);
		assert.deepEqual([(await now()).chat, await page.evaluate(() => document.activeElement.getAttribute("aria-label"))], [split.chat, "pi asks: Allow file change?"]);
		say("answer");
		await page.waitForFunction(() => !document.querySelector("#prompts .prompt"));

		// Another tab, and closing one, stay in full width. A sheet, and the list from it, too. After the last one the chat is back.
		await toggle();
		await page.focus("#docTab");
		await page.keyboard.press("ArrowLeft");
		await page.waitForSelector(".doc-body table");
		assert.deepEqual(await now(), { ...full, focus: "docTab" });
		await page.click(".doc-more");
		await page.keyboard.press("Escape");
		await settled(page);
		assert.equal((await now()).chat, 0, "Escape closes the popover first");
		await page.click(".doc-more");
		await page.evaluate(() => [...document.querySelectorAll("#docActions .row")].find((r) => r.textContent.includes("All files")).click());
		await page.waitForFunction(() => live.inSheet("CHANGELOG.md"));
		await page.evaluate(() => document.activeElement.blur());
		await page.keyboard.press("Escape");
		await settled(page);
		assert.deepEqual([(await now()).chat, await page.$eval("#sheet", (n) => n.hidden)], [0, true], "Escape closes only the sheet");
		await page.click(".doc-more");
		await page.evaluate(() => [...document.querySelectorAll("#docActions .row")].find((r) => r.textContent.includes("All files")).click());
		await page.waitForFunction(() => live.inSheet("CHANGELOG.md"));
		await page.evaluate(() => live.inSheet("CHANGELOG.md").click());
		await page.waitForFunction(() => document.querySelector(".doc-body").textContent.includes("Totals add instead"));
		assert.deepEqual(await now(), { ...full, focus: "docTab" });
		for (const left of [2, 1]) {
			await page.keyboard.press("Delete");
			await settled(page);
			assert.deepEqual([(await now()).chat, await page.$$eval("[role=tab]", (l) => l.length)], [0, left]);
		}
		await page.keyboard.press("Delete");
		await settled(page);
		assert.deepEqual(await now(), { chat: 1280, document: 0, focus: "sessionBtn" }, "closed; the step that opened it was drawn again");
		await fromStep(...PLAN);
		assert.deepEqual(await now(), { ...split, focus: "docTab" });

		// Cite: the chat is back, with the quote and the cursor after it.
		await toggle();
		await page.evaluate(() => getSelection().selectAllChildren([...document.querySelectorAll(".doc-body .md > p strong")].at(0)));
		await page.waitForSelector(".doc-read .cite-btn:not([hidden])");
		await sleep(250);
		await page.click(".doc-read .cite-btn");
		assert.deepEqual([await now(), await page.evaluate(() => { const i = document.querySelector("#input"); return [i.value, i.selectionStart === i.value.length, i.offsetHeight > 60]; })], [{ ...split, focus: "input" }, ["From docs/plans/rounding.md:\n\n> each line\n\n", true, true]]);
		await page.evaluate(() => live.write(""));

		// Not while the microphone records. It comes on after all if the browser still asked as you chose it: then the chat is back.
		const { down, up, until, click } = dictation(page);
		const lock = () => page.$eval("#docFull", (b) => [b.disabled, b.title]);
		assert.deepEqual(await lock(), [false, "Full width"]);
		await down();
		await up();
		await until("rec");
		assert.deepEqual(await lock(), [true, "Finish your dictation first"]);
		await click("#dictBar .rec-x");
		await until(null);
		assert.deepEqual(await lock(), [false, "Full width"]);
		await page.evaluate(() => (mic.asking = true));
		await down();
		await up();
		await toggle();
		assert.equal((await now()).chat, 0);
		await page.evaluate(() => ((mic.asking = false), mic.allow()));
		await until("rec");
		await settled(page);
		assert.equal((await now()).chat, split.chat, "it records");
		await click("#dictBar .rec-x");
		await until(null);

		// Narrow: in the sheet. Wide again: beside the chat. The session starts anew meanwhile: the document stays.
		const size = async (width) => {
			await page.setViewport({ width, height: 800, deviceScaleFactor: 1 });
			await settled(page);
		};
		await toggle();
		await size(800);
		assert.deepEqual([(await now()).chat, await page.evaluate(() => live.title()), await page.$eval("#sheet", (n) => n.hidden)], [800, "rounding.md", false]);
		await size(1280);
		assert.deepEqual({ ...(await now()), focus: "" }, { ...split, focus: "" }, "wide again");
		await toggle();
		say("renew");
		await page.waitForFunction(() => window.Pilark.S.view && !window.Pilark.S.view.loading && !document.querySelector("#transcript > *"));
		await settled(page);
		assert.equal((await now()).chat, 0);
		say("work");
		await page.waitForSelector("#t-t9 .live");
		await toggle();
		assert.ok((await page.evaluate(() => live.fromEnd())) <= 1);

		// Another session needs you: a tap opens it, at its end, and the documents close.
		await toggle();
		await page.evaluate(() => {
			const web = window.Pilark.S.agents.get("f-web");
			window.Pilark.S.agents.set("f-web", { ...web, status: "waiting" });
		});
		await says("web needs you");
		await page.click(".doc-waits button");
		await page.waitForFunction(() => window.Pilark.S.view?.agent === "f-web" && !window.Pilark.S.view.loading);
		await settled(page);
		assert.deepEqual(await now(), { chat: 1280, document: 0, focus: "sessionBtn" });
		assert.ok((await page.evaluate(() => live.fromEnd())) <= 1);
	},

	/** Dragging the divider beside a chat of 500 items: no frame may take longer than 50 ms. */
	async dividerSpeed({ page, say }) {
		await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
		await page.waitForFunction(() => window.Pilark?.S.view && !window.Pilark.S.view.loading);
		say("resume");
		await page.waitForSelector("#olderBtn:not([hidden])");
		for (let count = 0; await page.$("#olderBtn:not([hidden])"); ) {
			count = await page.$$eval("#transcript > *", (l) => l.length);
			await page.click("#olderBtn");
			await page.waitForFunction((n) => document.querySelectorAll("#transcript > *").length > n, {}, count);
			await settled(page);
		}
		assert.ok(await page.evaluate(() => document.querySelector("#transcript").textContent.includes("Part 1:")), "all of it");
		say("doc");
		await page.waitForSelector('[aria-label="Open docs/plans/rounding.md"]:not([hidden])');
		await page.click('[aria-label="Open docs/plans/rounding.md"]');
		await page.waitForSelector(".doc-body table");
		await page.evaluate(() => (live.scroller().scrollTop = live.scroller().scrollHeight / 2));
		await sleep(500);
		// Other programs on this computer can hold up a frame, but not one in each of the drags.
		const longest = [];
		for (const by of [-150, 250, -100]) {
			const x = (await page.evaluate(() => document.querySelector("#docDivider").getBoundingClientRect().left)) + 5;
			await page.mouse.move(x, 300);
			await page.mouse.down();
			await page.evaluate(() => {
				window.frames = [];
				let last = 0;
				const next = (now) => {
					if (last) frames.push(now - last);
					last = now;
					window.nextFrame = requestAnimationFrame(next);
				};
				requestAnimationFrame(next);
			});
			await page.mouse.move(x + by, 300, { steps: 40 });
			longest.push(await page.evaluate(() => (cancelAnimationFrame(nextFrame), Math.max(...frames))));
			await page.mouse.up();
			await settled(page);
			assert.equal(await page.evaluate(() => document.querySelector("#docDivider").getBoundingClientRect().left), x - 5 + by);
		}
		const typical = longest.toSorted((a, b) => a - b)[longest.length >> 1]; // one may meet a busy computer
		assert.ok(typical <= 50, `the longest frame of each drag: ${longest.map(Math.round)} ms`);
	},

	/** Long files, source plain and coloured, and Markdown with thousands of paragraphs: they scroll without a long task on a slow phone, and your place stays. */
	async longFiles({ page, say }) {
		const FILES = [["src/ledger.ts", 490_000], ["src/numbers.json", 450_000], ["src/long.ts", 149_000], ["docs/plans/rounding.md", 400_000]];
		say("doc languages");
		say("doc source");
		say("doc long");
		await page.waitForFunction((paths) => paths.every((p) => [...document.querySelectorAll(".tool-open")].some((b) => b.getAttribute("aria-label") === `Open ${p}`)), {}, FILES.map(([path]) => path));
		const open = async ([path, length]) => {
			await page.evaluate((p) => [...document.querySelectorAll(".tool-open")].findLast((b) => b.getAttribute("aria-label") === `Open ${p}`).click(), path);
			await page.waitForFunction((l) => document.querySelector(".doc-text")?.textContent.length >= l, {}, length);
			if (path === "src/long.ts") await page.waitForSelector(".doc-text .hljs-keyword");
			await settled(page);
		};
		const scrollTo = (part) => page.evaluate((f) => {
			const body = document.querySelector(".doc-body");
			body.scrollTop = (body.scrollHeight - body.clientHeight) * f;
		}, part);

		// Finding your place, up to every 100 ms while you scroll, takes at most 50 ms with the processor slowed down 4 times: then
		// there is no long task at all, which begins there. One may come from elsewhere, but not each time you scroll on.
		const cdp = await page.createCDPSession();
		await page.evaluate(() => {
			window.tasks = [];
			new PerformanceObserver((list) => tasks.push(...list.getEntries().map((e) => Math.round(e.duration)))).observe({ entryTypes: ["longtask"] });
		});
		for (const file of FILES) {
			await open(file);
			await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
			for (const part of [0, 0.5, 0.98]) {
				await scrollTo(part);
				await sleep(300);
				const longest = await page.evaluate(async () => {
					const each = [];
					for (let i = 0; i < 5; i++) {
						tasks.length = 0;
						document.querySelector(".doc-body").scrollTop += 70;
						await new Promise((r) => setTimeout(r, 150));
						each.push(Math.max(0, ...tasks));
					}
					return each;
				});
				assert.equal(longest.toSorted((a, b) => a - b)[2], 0, `${file[0]}, at ${part}: tasks of ${longest} ms`);
			}
			await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
			await page.click(".sheet-close");
			await page.waitForFunction(() => !document.querySelector(".doc-body"));
		}

		// Beside the chat: each keeps the line you read, when you go to its tab, move the divider, and turn to the sheet and back.
		const size = async (width) => {
			await page.setViewport({ ...page.viewport(), width, height: 800, deviceScaleFactor: 1 });
			await settled(page);
		};
		await size(1280);
		await page.evaluate(() => {
			/** The start of the line at the top of the view, or the paragraph there; and how far one is from the top. */
			window.line = {
				mark: () => {
					const [top, text] = [live.top(".doc-body"), document.querySelector(".doc-text")];
					if (!text.matches(".source")) return [...text.querySelectorAll(":scope > p")].findIndex((p) => p.getBoundingClientRect().bottom > top + 1);
					const [pre, lines] = [text.querySelector("pre"), text.textContent.split("\n")];
					let n = Math.floor((top - pre.getBoundingClientRect().top) / parseFloat(getComputedStyle(pre).lineHeight));
					while (!lines[n].trim()) n++;
					return lines.slice(0, n).join("\n").length + 1 + lines[n].search(/\S/);
				},
				y: (at) => {
					const text = document.querySelector(".doc-text");
					const what = text.matches(".source") ? live.characters(text, at, at + 1) : text.querySelectorAll(":scope > p")[at];
					return what.getBoundingClientRect().top - live.top(".doc-body");
				},
			};
		});
		const read = [];
		for (const [i, file] of FILES.entries()) {
			await open(file);
			await scrollTo(0.4 + i * 0.2);
			await sleep(200); // it is noted
			const at = await page.evaluate(() => line.mark());
			assert.ok(at > 5000, `${at}`);
			read.push({ name: file[0].split("/").at(-1), length: file[1], at, was: await page.evaluate((at) => line.y(at), at) });
		}
		for (const [i, { name, length, at, was }] of read.entries()) {
			const same = async (what) => {
				const is = await page.evaluate((at) => line.y(at), at);
				assert.ok(Math.abs(is - was) <= 2, `${name}, ${what}: from ${was} to ${is}`);
			};
			await page.evaluate((n) => [...document.querySelectorAll("#docPane [role=tab]")].find((t) => t.textContent.includes(n)).click(), name);
			await page.waitForFunction((n, l) => document.querySelector("#docTab")?.textContent.includes(n) && document.querySelector(".doc-text")?.textContent.length >= l, {}, name, length);
			await settled(page);
			await same("in its tab");
			const x = (await page.evaluate(() => document.querySelector("#docDivider").getBoundingClientRect().left)) + 5;
			await page.mouse.move(x, 300);
			await page.mouse.down();
			await page.mouse.move(x + (i % 2 ? -120 : 120), 300, { steps: 4 });
			await page.mouse.up();
			await settled(page);
			assert.notEqual((await page.evaluate(() => document.querySelector("#docDivider").getBoundingClientRect().left)) + 5, x);
			await same("the divider moved");
			await size(390);
			await page.waitForFunction((n) => live.title() === n && document.querySelector(".doc-text"), {}, name);
			await settled(page);
			await same("in the sheet");
			await size(1280);
			await page.waitForSelector("#docPane .doc-text");
			await settled(page);
			await same("beside the chat again");
		}
	},

	/** A document that can't be read: Try again goes away with the focus on it, which goes to the document's title or tab. */
	async documentAgain({ page, say }) {
		for (const [width, title] of [[390, "sheetTitle"], [1280, "docTab"]]) {
			await page.setViewport({ ...page.viewport(), width, height: 800 });
			await settled(page);
			say("doc broken");
			await sleep(300);
			await page.evaluate(() => document.querySelector(".tool-open").click());
			await page.waitForSelector(".doc-actions > .pill:nth-of-type(2):not([hidden])");
			say("doc");
			await sleep(300);
			await page.evaluate(() => {
				const again = [...document.querySelectorAll(".doc-actions > .pill")].find((b) => b.textContent === "Try again" && !b.hidden);
				again?.focus();
				again?.click();
			});
			assert.equal(await page.evaluate(() => document.activeElement.id), title);
			await page.waitForSelector(".doc-body table");
			await page.keyboard.press("Escape");
		}
	},

	/** Cite follows the selected text, and gives way to a sheet. */
	async citing({ page, say }) {
		const select = (selector) =>
			page.evaluate((s) => {
				const p = document.querySelector(s);
				p.scrollIntoView({ block: "center" });
				getSelection().selectAllChildren(p);
			}, selector);
		/** How far the pill is below the selection's end; null while it is hidden. */
		const below = async () => {
			await settled(page);
			await settled(page);
			return page.evaluate(() => {
				const pill = document.querySelector("#citeBtn");
				return pill.hidden ? null : Math.round(pill.getBoundingClientRect().top - [...getSelection().getRangeAt(0).getClientRects()].at(-1).bottom);
			});
		};
		assert.equal(await below(), null);
		await select("#i-a3 .md p");
		const gap = await below();
		assert.ok(gap >= 28 && gap <= 32, `${gap} px`);
		await page.evaluate(() => (live.scroller().scrollTop -= 60));
		// The pill sits on whole pixels, the text may not.
		assert.ok(Math.abs((await below()) - gap) <= 1, "scrolled a little");
		await page.evaluate(() => getSelection().setBaseAndExtent(document.querySelector("#i-a3 .md strong").firstChild, 0, document.querySelector("#i-a3 .md strong").firstChild, 6));
		assert.notEqual(await below(), null, "another selection");
		// Clicks: where the browser takes the selection away on a tap, there is nothing to come back for.
		await page.evaluate(() => document.querySelector("#menuBtn").click());
		assert.equal(await below(), null, "under a sheet");
		await page.keyboard.press("Escape");
		assert.notEqual(await below(), null, "back");
		const at = await page.evaluate(() => (window.was = live.scroller().scrollTop));
		await page.evaluate(() => (live.scroller().scrollTop = 0));
		assert.equal(await below(), null, "scrolled away");
		await page.evaluate((t) => (live.scroller().scrollTop = t), at);
		assert.notEqual(await below(), null, "scrolled back");
		await page.evaluate(() => live.write("Look:"));
		await page.tap("#citeBtn");
		assert.deepEqual(await page.evaluate(() => [document.querySelector("#input").value, document.activeElement.id, document.querySelector("#input").selectionStart, document.querySelector("#citeBtn").hidden, live.lastButton()]), ["Look:\n\n> What I\n\n", "input", 17, true, "sendBtn"]);
		await select("#i-a3 .md p");
		assert.notEqual(await below(), null);
		say("compact"); // the transcript loads again
		await page.waitForFunction(() => document.querySelector("#citeBtn").hidden);
		assert.equal(await below(), null);
		// Three clicks on the last paragraph select up to the start of what comes after the transcript; words there don't count as its.
		const upTo = (selector, offset) => page.evaluate((s, n) => getSelection().setBaseAndExtent(live.last(), 0, document.querySelector(s).firstChild, n), selector, offset);
		await page.evaluate(() => (live.scroller().scrollTop = live.scroller().scrollHeight));
		await upTo(".compose-box", 0);
		assert.notEqual(await below(), null, "up to the message box");
		say("ask");
		await page.waitForSelector("#prompts .prompt");
		await settled(page); // the question takes room from the transcript, which goes back to its end a frame later
		// The words themselves: its first child is an icon, which has none.
		await page.evaluate(() => getSelection().setBaseAndExtent(live.last(), 0, document.querySelector("#prompts .prompt .eyebrow").lastChild, 2));
		assert.match(await page.evaluate(() => getSelection().focusNode.data), /^pi asks/);
		assert.ok((await page.evaluate(() => live.fromEnd())) <= 1, "the selected text is in view");
		assert.equal(await below(), null, "into pi's question");
	},

	/** Cite in an open document, beside the chat and in the sheet: the quote names the file, and only goes where its session is. */
	async citingDocuments({ page, say, open }) {
		await page.evaluateOnNewDocument(() => {
			/** Selects what is in an element of the document: the words in it, or some of them. */
			window.pick = (selector, block = "center", from = 0, to) => {
				const node = [...document.querySelectorAll(`.doc-body ${selector}`)].at(-1);
				if (block) node.scrollIntoView({ block });
				if (to === undefined) getSelection().selectAllChildren(node);
				else getSelection().setBaseAndExtent(node.firstChild, from, node.firstChild, to);
			};
			window.field = () => { const i = document.querySelector("#input"); return [i.value, document.activeElement === i, i.selectionStart === i.value.length]; };
		});
		/** Where the button is once it is at rest: how far below the selection (negative: above it), and what is wrong. Null while none shows. */
		const button = async () => {
			await settled(page);
			await settled(page);
			return page.evaluate(async () => {
				const all = [...document.querySelectorAll(".cite-btn:not([hidden])")];
				if (!all.length) return null;
				await Promise.all(all[0].getAnimations().map((a) => a.finished));
				const box = (n) => n?.getBoundingClientRect();
				const [b, view, offer] = [all[0], document.querySelector(".doc-body"), document.querySelector(".doc-fresh:not([hidden])")].map(box);
				const [body, range] = [document.querySelector(".doc-body"), getSelection().getRangeAt(0).cloneRange()];
				if (!body.contains(range.endContainer)) range.setEnd(body, body.childNodes.length); // three clicks reach into what comes next
				const words = [...range.getClientRects()].filter((r) => r.width);
				const over = (r) => !!r && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top;
				const wrong = [all.length > 1 && "two buttons", !document.querySelector(".doc-read").contains(all[0]) && "not the document's", over(offer) && "over the offer", words.some(over) && "over the selection"];
				if (b.left < view.left || b.right > view.right || b.top < view.top || b.bottom > view.bottom) wrong.push("not in the frame");
				const [top, bottom] = [Math.min(...words.map((r) => r.top)), Math.max(...words.map((r) => r.bottom))];
				return { by: Math.round(b.top >= bottom ? b.top - bottom : b.bottom - top), wrong: wrong.filter(Boolean).join() };
			});
		};
		const near = async (by, what) => {
			const at = await button();
			assert.ok(at && !at.wrong && Math.abs(at.by - by) <= 1, `${what}: ${JSON.stringify(at)}, not ${by}`);
		};
		const PLAN = "docs/plans/rounding.md";
		const fromStep = (path) => page.evaluate((p) => [...document.querySelectorAll(".tool-open")].findLast((b) => b.getAttribute("aria-label") === `Open ${p}`).click(), path);
		const openIt = async () => {
			await fromStep(PLAN);
			await page.waitForSelector(".doc-body table");
		};
		const isOpen = () => page.evaluate(() => [!!document.querySelector("#docPane"), !document.querySelector("#sheet").hidden]);
		const write = (text) => page.evaluate((t) => live.write(t), text);

		for (const [width, touch, frames] of [[390, true, [false, true]], [1280, false, [true, false]]]) {
			const gap = touch ? 28 : 14;
			await page.setViewport({ width, height: 560, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch });
			await page.reload(); // setViewport may do it by itself, later
			await page.waitForFunction(() => window.Pilark?.S.agents.has("f-api"));
			await open("f-api");
			say("doc");
			await sleep(300);
			await write("");
			await openIt();
			// While the sheet still slides in.
			await page.evaluate(() => pick(".md > p strong"));
			await page.evaluate(() => Promise.all(document.querySelector(".sheet-panel").getAnimations().map((a) => a.finished)));
			await near(gap, `selected at ${width} px`);

			// It goes with the text, also in a small scroll, and hides once that is out of view.
			await page.evaluate(() => (document.querySelector(".doc-body").scrollTop += 20));
			await near(gap, "scrolled a little");
			const at = await page.$eval(".doc-body", (b) => b.scrollTop);
			await page.evaluate(() => (document.querySelector(".doc-body").scrollTop = 9999));
			assert.equal(await button(), null, "scrolled away");
			await page.evaluate((t) => (document.querySelector(".doc-body").scrollTop = t), at);
			await near(gap, "scrolled back");

			// With a draft, nothing but a toast.
			await page.evaluate(() => ((window.wasOpen = window.PiDraft.open), (window.PiDraft.open = () => true)));
			await page.evaluate(() => document.querySelector(".doc-read .cite-btn").click());
			assert.deepEqual([await page.evaluate(() => [live.toasts().includes("Send the draft or keep it as text first, then cite"), field()[0]]), await isOpen()], [[true, ""], frames], "with a draft");
			await page.evaluate(() => (window.PiDraft.open = wasOpen));

			// Quoted with its file, after what was there; the sheet closes, the pane stays.
			const cite = async () => {
				assert.equal((await button())?.wrong, "");
				if (touch) await page.tap(".doc-read .cite-btn");
				else await page.click(".doc-read .cite-btn");
			};
			await page.evaluate(() => pick(".md > p strong"));
			await cite();
			const quote = `From ${PLAN}:\n\n> each line\n\n`;
			assert.deepEqual([await page.evaluate(() => field()), await isOpen()], [[quote, true, true], touch ? [false, false] : frames], `cited at ${width} px`);
			assert.equal(await button(), null);
			await write("Why this?");
			if (touch) await openIt();
			await page.evaluate(() => pick(".md > p strong"));
			await cite();
			assert.deepEqual(await page.evaluate(() => field()), [`Why this?\n\n${quote}`, true, true]);

			// At the bottom: above it. At the right edge. Under the offer of a newer text, which comes while the button shows.
			if (touch) await openIt();
			await page.evaluate(() => pick("td:last-child", "end"));
			assert.equal((await button())?.wrong, "", "at the right edge");
			await page.evaluate(() => pick(".md > p", ""));
			await page.evaluate(() => (document.querySelector(".doc-body").scrollTop = 9999));
			await near(-gap, "at the bottom");
			await page.evaluate(() => {
				pick("h1", "");
				document.querySelector(".doc-body").scrollTop = 0;
			});
			await near(gap, "at the top");
			say("doc table");
			await page.waitForSelector(".doc-fresh:not([hidden])");
			const under = await button();
			assert.ok(under && !under.wrong, `under the offer: ${JSON.stringify(under)}`);

			// The latest text takes it away.
			await page.evaluate(() => document.querySelector(".doc-fresh").click());
			await page.waitForFunction(() => document.querySelectorAll(".doc-body tr").length > 40);
			assert.equal(await button(), null, "the latest");
			await page.evaluate(() => pick("td"));
			assert.equal((await button())?.wrong, "");
			// Your own three clicks on a paragraph, also on the last one.
			say("doc");
			await page.waitForSelector(".doc-fresh:not([hidden])");
			await page.evaluate(() => document.querySelector(".doc-fresh").click());
			await page.evaluate(() => (document.querySelector(".doc-body").scrollTop = 9999));
			const last = await page.evaluate(() => { const { x, y } = [...document.querySelectorAll(".doc-body p")].at(-1).getBoundingClientRect(); return [x + 20, y + 8]; });
			await page.mouse.click(...last, { count: 3 });
			assert.equal((await button())?.wrong, "", "the last paragraph");
			if (touch) await page.keyboard.press("Escape");
		}

		// The divider, by keyboard: beside the selection again. A menu over the document takes the button away for as long.
		await page.evaluate(() => pick(".md > p strong"));
		await near(14, "before");
		await page.focus("#docDivider");
		for (const key of ["End", "Home", "ArrowRight", "Enter"]) {
			await page.keyboard.press(key);
			await near(14, key);
		}
		await page.evaluate(() => document.querySelector("#menuBtn").click());
		assert.equal(await button(), null, "under the menu");
		await page.keyboard.press("Escape");
		await near(14, "without it");

		// From the chat into the document, or on past its end: neither has a button.
		for (const [from, to] of [["#i-a3 .md p", ".doc-body h1"], [".doc-body h1", "#docPanel .subtitle"], ["#i-a3 .md p", "#docPanel .subtitle"]]) {
			await page.evaluate((from, to) => { const [a, b] = [from, to].map((s) => document.querySelector(s).firstChild); getSelection().setBaseAndExtent(a, 0, b, 3); }, from, to);
			assert.equal(await button(), null, `from ${from} to ${to}`);
		}

		// Another tab, and closing it. A file in the session's own folder has no other name than its own.
		await page.evaluate(() => pick(".md > p strong"));
		assert.ok(await button());
		await page.evaluate(() => live.menu("Files"));
		await page.waitForFunction(() => live.inSheet("CHANGELOG.md"));
		await page.evaluate(() => live.inSheet("CHANGELOG.md").click());
		await page.waitForFunction(() => document.querySelector(".doc-body").textContent.includes("Totals add instead"));
		assert.equal(await button(), null, "another tab");
		await write("");
		await page.evaluate(() => pick("li"));
		assert.equal((await button())?.wrong, "");
		await page.evaluate(() => document.querySelector(".doc-read .cite-btn").click());
		assert.deepEqual(await page.evaluate(() => field()), ["From CHANGELOG.md:\n\n> Totals add instead of subtract.\n\n", true, true]);
		await page.evaluate(() => (pick("li"), document.querySelector(".doc-head .icon-btn:last-child").click()));
		assert.equal(await button(), null, "closed");
		await page.evaluate(() => pick(".md > p strong"));
		assert.ok(await button());

		// Only while your message goes to the document's session. In the sheet the text stays when that isn't on screen, or has left.
		await page.focus(".doc-body"); // not the message box, or the document would wait
		await page.setViewport({ width: 390, height: 560, deviceScaleFactor: 1 });
		await settled(page);
		assert.deepEqual(await isOpen(), [false, true]);
		await page.evaluate(() => pick(".md > p strong"));
		await near(14, "in the sheet");
		await open("f-web");
		assert.equal(await button(), null, "another session on screen");
		await open("f-api");
		await near(14, "back on screen");
		say("quit");
		await page.waitForFunction(() => window.Pilark.S.view.agent !== "f-api");
		assert.deepEqual([await button(), await isOpen(), await page.evaluate(() => String(getSelection()))], [null, [false, true], "each line"], "it left");
	},

	/** A computer offered by another one: the sheet says what you agree to, also when the offer ends while it is open. */
	async offering({ page, say, box }) {
		const offered = () => page.waitForFunction(() => live.title() === "Add hetzner-box?");
		const machines = () => page.evaluate(() => JSON.parse(localStorage.getItem("pilark-machines")).map((m) => m.name));
		say("box");
		await offered();
		assert.deepEqual(await page.evaluate(() => [live.subtitle(), document.querySelector("#sheetBody .linkbox").textContent, document.querySelector("#sheetBody .note").textContent, document.activeElement.id, live.gone()]), [
			"From MacBook Pro",
			box,
			"Its pi sessions join your list, next to the others. You asked for this on MacBook Pro.",
			"sheetTitle",
			null,
		]);
		say("box remove");
		await page.waitForFunction(() => live.gone());
		assert.deepEqual(await page.evaluate(() => [live.gone(), live.inSheet("Add").disabled]), ["hetzner-box was removed meanwhile, so it can't be added.", true]);
		await page.evaluate(() => live.inSheet("Close").click());
		assert.deepEqual(await machines(), ["MacBook Pro"]);

		// Closed without an answer, then "Add" on the notification (Android): no second tap.
		say("box again");
		await offered();
		await page.keyboard.press("Escape");
		const accept = () =>
			page.evaluate(() => {
				const offer = `fx2${window.Pilark.S.device.d}`;
				navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "accept", offer } }));
			});
		await accept();
		await page.waitForFunction(() => live.toasts().includes("hetzner-box added") && window.Pilark.S.agents.has("f-deploy"));
		assert.deepEqual(await machines(), ["MacBook Pro", "hetzner-box"]);
		assert.equal(await page.evaluate(() => document.querySelector("#sheet").hidden), true);
	},

	/** A computer's sheet follows it: its sessions by recent activity, away, back, removed on another computer. Then one is removed that doesn't answer. */
	async computers({ page, say, errors }) {
		const { version } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
		await page.evaluate(() => document.querySelector("#menuBtn").click());
		assert.equal(await page.evaluate(() => document.querySelector("#sheetBody > .note:last-child").textContent.trim()), `End-to-end encrypted · Pilark ${version}`);
		await page.keyboard.press("Escape");
		const add = async (cmd) => {
			say(cmd);
			await page.waitForFunction(() => live.title() === "Add hetzner-box?");
			await page.evaluate(() => live.inSheet("Add").click());
			await page.waitForFunction(() => window.Pilark.S.agents.has("f-deploy"));
		};
		const sheet = () => page.evaluate(() => [live.title(), live.subtitle(), [...document.querySelectorAll("#sheetBody .row .title")].map((t) => t.textContent), live.gone(), live.inSheet("Remove")?.disabled]);
		await add("box");
		await page.evaluate(() => live.menu("MacBook Pro"));
		assert.deepEqual((await sheet())[2], ["web", "api", "infra"], "the most recently active first");
		say("work");
		await page.waitForFunction(() => document.querySelector("#sheetBody .row .title").textContent === "api");
		assert.deepEqual((await sheet())[2], ["api", "web", "infra"], "one that starts to work moves up");
		await page.keyboard.press("Escape");
		await page.evaluate(() => live.menu("hetzner-box"));
		const online = ["hetzner-box", "Online", ["deploy"], null, false];
		assert.deepEqual(await sheet(), online);
		say("box off");
		await page.waitForFunction(() => live.subtitle().startsWith("Offline since"));
		assert.deepEqual((await sheet()).slice(2), [[], null, false], "no sessions that won't answer");
		say("box on");
		await page.waitForFunction(() => live.subtitle() === "Online" && live.inSheet("deploy"));
		assert.deepEqual(await sheet(), online);
		say("box remove");
		await page.waitForFunction(() => live.gone());
		assert.deepEqual(await sheet(), ["hetzner-box", null, [], "This computer is no longer on this phone.", true]);
		assert.deepEqual(await page.evaluate(() => live.toasts().filter((t) => t.startsWith("hetzner-box removed"))), ["hetzner-box removed"]);
		await page.keyboard.press("Escape");

		await add("box again");
		await page.evaluate(() => live.menu("hetzner-box"));
		say("box off");
		await page.waitForFunction(() => live.subtitle().startsWith("Offline since"));
		page.on("dialog", (d) => d.accept());
		await page.evaluate(() => live.inSheet("Remove").click());
		await page.waitForFunction(() => live.toasts().some((t) => t === "hetzner-box removed on this phone only. To revoke its access, run /remote devices there"));
		assert.deepEqual(await page.evaluate(() => [JSON.parse(localStorage.getItem("pilark-machines")).length, window.Pilark.S.device.host, window.Pilark.S.agents.has("f-deploy")]), [1, "MacBook Pro", false]);
		assert.deepEqual(errors.splice(0).filter((e) => !LOST.test(e) && !e.includes("401")), []);
	},

	/** A computer that answers 401 stays paired, with what is on screen, until you try again or unpair. */
	async refusing({ page, say, heard, open, errors }) {
		const card = () => page.$eval(".refused", (c) => c.innerText).catch(() => null);
		const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("pilark-machines")).map((m) => [m.name, m.k]));
		const click = (selector) => page.evaluate((s) => document.querySelector(s).click(), selector);
		const before = await stored();
		await page.evaluate(() => live.write("Half a thought"));
		say("refuse");
		await page.waitForSelector(".refused");
		assert.match(await card(), /^MacBook Pro refused this phone\n/);
		assert.deepEqual(await stored(), before);
		const kept = () => page.evaluate(() => [!!document.querySelector("#i-a3"), document.querySelector("#input").value, document.querySelector("#banner").hidden, document.querySelector("#sendBtn").disabled]);
		assert.deepEqual(await kept(), [true, "Half a thought", true, true]);

		await click(".refused .primary");
		await page.waitForFunction(() => live.toasts().includes("MacBook Pro still refuses this phone"));
		await page.waitForSelector(".refused");
		assert.deepEqual(await stored(), before);

		// Opened again: it asks once more by itself, and nothing spins for ever.
		await page.reload();
		await page.waitForSelector(".refused");
		assert.equal(await page.$eval("#empty", (e) => e.hidden), true);
		assert.deepEqual(await stored(), before);

		say("accept");
		await sleep(300); // the fixture reads it
		await click(".refused .primary");
		await page.waitForFunction(() => window.Pilark.S.view?.agent === "f-api" && !window.Pilark.S.view.loading);
		assert.equal(await card(), null);
		assert.ok(await page.$("#i-a3"));

		// It removed the phone, and a session ended meanwhile: a fresh code pairs again, without that session.
		say("refuse");
		await page.waitForSelector(".refused");
		say("quit");
		const from = heard().length;
		say("pair");
		while (!/#p=\S+\n/.test(heard().slice(from))) await sleep(20);
		await page.evaluate((l) => {
			live.menu("Add a computer");
			document.querySelector('#sheetBody input[type="url"]').value = l;
			live.inSheet("Add computer").click();
		}, /https?:\S+#p=\S+/.exec(heard().slice(from))[0]);
		await page.waitForFunction(() => live.toasts().includes("MacBook Pro added"));
		await page.waitForFunction(() => window.Pilark.S.view?.agent !== "f-api" && !window.Pilark.S.view?.loading);
		assert.deepEqual(await page.evaluate(() => [window.Pilark.S.agents.has("f-api"), window.Pilark.S.agents.has("f-web")]), [false, true]);
		assert.equal(await card(), null);
		assert.equal((await stored()).length, 1);
		say("back");
		await page.waitForFunction(() => window.Pilark.S.agents.has("f-api"));
		await open("f-api");

		// A document in the whole window: its bar leads to the card.
		await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
		say("doc");
		await page.waitForSelector(".tool-open");
		await page.evaluate(() => document.querySelector(".tool-open").click());
		await page.waitForSelector("#docFull");
		await page.click("#docFull");
		say("refuse");
		await page.waitForFunction(() => document.querySelector(".doc-waits .attention")?.textContent.trim() === "MacBook Pro refused this phone");
		await click(".doc-waits .attention");
		await settled(page);
		assert.deepEqual(await page.evaluate(() => [document.activeElement.textContent, document.querySelector("#app").hidden]), ["Try again", false]);
		await click('.doc-head .icon-btn[aria-label^="Close"]');
		await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
		say("accept");
		await sleep(300);
		await click(".refused .primary");
		await page.waitForFunction(() => !document.querySelector(".refused") && window.Pilark.S.agents.has("f-api") && !window.Pilark.S.view.loading);

		// With a second computer, only the one that refuses is unpaired, and it can be paired again.
		say("box");
		await page.waitForFunction(() => live.title() === "Add hetzner-box?");
		await page.evaluate(() => live.inSheet("Add").click());
		await page.waitForFunction(() => window.Pilark.S.agents.has("f-deploy"));
		say("refuse");
		await page.waitForSelector(".refused");
		let answer = false;
		page.on("dialog", (d) => (answer ? d.accept() : d.dismiss()));
		await click(".refused .danger");
		assert.equal((await stored()).length, 2, "you said no");
		// The other one is away: it says that beside the card.
		await open("f-deploy");
		say("box off");
		await page.waitForFunction(() => document.querySelector("#banner").innerText.includes("Reconnecting to hetzner-box…"));
		assert.match(await card(), /^MacBook Pro refused/);
		say("box on");
		await page.waitForFunction(() => document.querySelector("#banner").hidden);
		// It takes its time to answer: the card says what happens.
		await page.evaluate(() => {
			const { fetch } = window;
			window.fetch = async (...a) => (String(a[0]).startsWith(location.origin) && (await new Promise((r) => (window.goOn = r))), fetch(...a));
		});
		answer = true;
		await click(".refused .danger");
		assert.deepEqual(await page.$$eval(".refused button", (l) => l.map((b) => [b.textContent, b.disabled])), [["Unpairing…", true], ["Try again", true]]);
		await page.evaluate(() => goOn());
		await page.waitForFunction(() => !document.querySelector(".refused") && window.Pilark.S.view?.agent === "f-deploy");
		assert.deepEqual((await stored()).map(([name]) => name), ["hetzner-box"]);
		await page.evaluate(() => document.querySelector("#menuBtn").click());
		assert.deepEqual(await page.evaluate(() => ["Pair another device", "Manage devices", "Unpair this device"].map((w) => !!live.inSheet(w))), [false, false, true]);
		assert.deepEqual(errors.splice(0).filter((e) => !LOST.test(e) && !e.includes("401")), []);
	},

	/** A picture of the code, such as a screenshot of a terminal, whose lines have gaps between them. */
	async picturing({ page, say, heard, errors }) {
		page.on("dialog", (d) => d.accept());
		await page.evaluate(() => live.menu("Unpair this device"));
		await page.waitForFunction(() => !window.Pilark.S.device);
		await page.evaluate(() => document.querySelector("#empty .btn").click());
		const from = heard().length;
		say("pair");
		while (!/#p=\S+\n/.test(heard().slice(from))) await sleep(20);
		const link = /https?:\S+#p=\S+/.exec(heard().slice(from))[0];
		/** Chooses a picture of a phone's screen with `text` as a code, or without one. */
		const choose = (text) => {
			const { size = 0, data = [] } = text ? QRCode.create(text, { errorCorrectionLevel: "L" }).modules : {};
			return page.evaluate(
				async (size, dark) => {
					const canvas = Object.assign(document.createElement("canvas"), { width: 1179, height: 2556 });
					const ctx = canvas.getContext("2d");
					const fill = (colour, ...box) => ((ctx.fillStyle = colour), ctx.fillRect(...box));
					fill("#1e1e1e", 0, 0, 1179, 2556);
					ctx.font = "36px monospace";
					ctx.fillStyle = "#ddd";
					for (let i = 0; i < 12; i++) ctx.fillText(`$ ssh laptop, line ${i}`, 20, 200 + i * 50);
					const side = 18;
					for (let y = 0; size && y < size + 4; y++)
						for (let x = 0; x < size + 4; x++) fill(dark[(y - 2) * size + x - 2] && x > 1 && x < size + 2 ? "#000" : "#fff", 40 + x * side, 900 + y * side + (y >> 1) * 3, side, side);
					const file = new File([await new Promise((r) => canvas.toBlob(r))], "Screenshot.png", { type: "image/png" });
					const files = new DataTransfer();
					files.items.add(file);
					const input = document.querySelector('#sheetBody input[type="file"]');
					input.files = files.files;
					input.dispatchEvent(new Event("change", { bubbles: true }));
				},
				size,
				[...data],
			);
		};
		const says = (words) => page.waitForFunction((w) => live.toasts().some((t) => t.startsWith(w)), {}, words);
		// The decoder doesn't load at first (Chrome here has none of its own): the picture isn't to blame.
		await page.evaluate(() => (document.head.appendChild = (script) => ((script.src = "missing.js"), document.head.append(script))));
		await choose("");
		await says("Couldn't load what reads the code");
		await page.evaluate(() => delete document.head.appendChild);
		assert.ok(errors.splice(0).every((e) => /404|missing\.js/.test(e)));
		await choose("");
		await says("No QR code found in that picture");
		await choose("https://example.com/");
		await says("That code isn't from pi");
		await page.evaluate(() => {
			const files = new DataTransfer();
			files.items.add(new File(["no picture"], "x.png", { type: "image/png" }));
			const input = document.querySelector('#sheetBody input[type="file"]');
			input.files = files.files;
			input.dispatchEvent(new Event("change", { bubbles: true }));
		});
		await says("Couldn't read that picture");
		assert.equal(await page.evaluate(() => [live.title(), !!window.Pilark.S.device].join()), "Connect to pi,false");
		await choose(link);
		await page.waitForFunction(() => window.Pilark.S.agents.has("f-api"));
		assert.equal(await page.evaluate(() => live.toasts().includes("Paired with MacBook Pro")), true);
	},

	/** The camera is on only while the scan is open, however late it starts, and it is asked for inside the tap. */
	async scanning({ page }) {
		await page.evaluate(() => {
			window.cameras = [];
			navigator.mediaDevices.getUserMedia = () =>
				new Promise((start) => {
					const canvas = document.createElement("canvas");
					canvas.getContext("2d").fillRect(0, 0, 9, 9);
					const stream = canvas.captureStream(10);
					window.cameras.push({ start: () => start(stream), on: () => stream.getTracks().some((t) => t.readyState === "live") });
				});
			window.scan = () => {
				live.menu("Add a computer");
				const asked = window.cameras.length;
				live.inSheet("Scan QR code").click();
				return window.cameras.length - asked;
			};
			window.background = (state) => {
				Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
				document.dispatchEvent(new Event("visibilitychange"));
			};
		});
		const leave = {
			closed: () => document.querySelector(".sheet-close").click(),
			cancelled: () => live.inSheet("Cancel").click(),
			"replaced by another sheet": () => document.querySelector("#sessionBtn").click(),
			"in the background": () => window.background("hidden"),
			pasting: () => live.inSheet("Paste link instead").click(),
		};
		for (const [how, go] of Object.entries(leave))
			for (const late of [true, false]) {
				assert.equal(await page.evaluate(() => window.scan()), 1, "the camera is asked for before the tap ends");
				assert.equal(await page.$eval(".scan-view", (v) => v.dataset.state), "starting");
				if (!late) {
					await page.evaluate(() => window.cameras.at(-1).start());
					await page.waitForFunction(() => document.querySelector(".scan-view").dataset.state === "live");
					assert.equal(await page.evaluate(() => window.cameras.at(-1).on()), true);
				}
				await page.evaluate(go);
				if (how === "pasting") assert.equal(await page.evaluate(() => document.activeElement.type), "url", "the field has the focus");
				if (late) await page.evaluate(() => window.cameras.at(-1).start());
				await settled(page);
				assert.equal(await page.evaluate(() => window.cameras.at(-1).on()), false, `${how}${late ? " while it started" : ""}`);
				assert.equal(await page.$(".scan-view"), null);
				await page.evaluate(() => (window.background("visible"), document.querySelector(".sheet-close")?.click()));
			}
	},

	/** Every computer notifies this phone; removing one gives the others a new key, which the removed one doesn't have. */
	async notifying({ page, say }) {
		// Headless Chrome has no push service, so the subscription is made up.
		await page.evaluate(() => {
			window.push = { sub: null, made: 0, asked: 0 };
			const manager = {
				getSubscription: async () => push.sub,
				subscribe: async ({ applicationServerKey: key }) =>
					(push.sub = {
						options: { applicationServerKey: new Uint8Array(key).buffer },
						toJSON: () => ({ endpoint: `https://push.invalid/${push.made}`, keys: { p256dh: "x", auth: "y" } }),
						unsubscribe: async () => ((push.sub = null), true),
						key: btoa(String.fromCharCode(...new Uint8Array(key))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
						n: ++push.made,
					}),
			};
			Object.defineProperty(ServiceWorkerRegistration.prototype, "pushManager", { get: () => manager });
			Notification.requestPermission = async () => (push.asked++, "granted");
		});
		say("box");
		await page.waitForFunction(() => live.title() === "Add hetzner-box?");
		await page.evaluate(() => live.inSheet("Add").click());
		await page.waitForFunction(() => window.Pilark.S.agents.has("f-deploy"));
		const lines = () =>
			page.evaluate(() => {
				document.querySelector("#menuBtn").click();
				const said = [...document.querySelectorAll(".notify-line")].map((l) => l.textContent.trim());
				document.querySelector(".sheet-close").click();
				return said;
			});
		const mac = () => page.evaluate(async () => (({ pushOn, pushKey }) => ({ pushOn, same: pushKey === push.sub?.key }))(await window.Pilark.rpc("hub")));
		assert.equal(await page.evaluate(() => (live.menu("Turn on notifications"), push.asked)), 1, "permission is asked before the tap ends");
		await page.waitForFunction(() => live.toasts().includes("Notifications on"));
		assert.deepEqual(await lines(), ["MacBook Pro notifies this phone.", "hetzner-box notifies this phone."]);
		assert.deepEqual(await mac(), { pushOn: true, same: true });

		const old = await page.evaluate(() => push.sub.key);
		page.on("dialog", (d) => d.accept());
		await page.evaluate(() => (live.menu("hetzner-box"), live.inSheet("Remove").click()));
		await page.waitForFunction((k) => push.sub && push.sub.key !== k, {}, old);
		await page.waitForFunction(async () => (await window.Pilark.rpc("hub")).pushKey === push.sub.key);
		assert.deepEqual(await mac(), { pushOn: true, same: true });
		assert.deepEqual(await lines(), ["MacBook Pro notifies this phone."]);

		await page.evaluate(() => live.menu("Turn off notifications"));
		await page.waitForFunction(() => live.toasts().includes("Notifications off"));
		assert.deepEqual(await lines(), ["MacBook Pro won't notify this phone: notifications are off."]);
		assert.equal((await mac()).pushOn, false);
	},

	/** A used link while paired: it says so, and the pairing stays. The code is out of the address before anything runs. */
	async pairing({ page, link, errors }) {
		const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("pilark-machines")).map(({ lastSeen, ...m }) => m));
		const before = await stored();
		await page.evaluateOnNewDocument(() => {
			const put = history.replaceState.bind(history);
			window.addresses = [];
			history.replaceState = (...a) => (put(...a), window.addresses.push([location.href, !!window.Pilark]));
		});
		await page.goto("about:blank");
		await page.goto(link.replace("/#", "/?agent=f-web#"));
		await page.waitForFunction(() => window.live.toasts().some((t) => /^Pairing failed: .*already used/.test(t)));
		await page.waitForFunction(() => window.Pilark.S.view?.agent === "f-web" && !window.Pilark.S.view.loading);
		assert.deepEqual(await stored(), before);
		const at = await page.evaluate(() => window.addresses.find(([href]) => !href.includes("p=")));
		assert.deepEqual(at, [new URL("/", link).href, false], "before anything connects");
		assert.ok(errors.splice(0).every((e) => e.includes("410")));
	},

	/** Hold or tap the mic. Your words land in the text field, with a way back. */
	async dictating({ page, heard }) {
		await page.evaluate(microphone);
		const { down, up, now, until, click } = dictation(page);
		const asked = () => heard().match(/^transcribe /gm)?.length ?? 0;
		await page.evaluate(() => live.write("My words"));

		await down();
		await until("rec");
		assert.deepEqual(await page.evaluate(() => mic.log), ["microphone in pointerdown", "recorder", "sound"], "the microphone inside the tap, before anything else");
		assert.equal(await page.evaluate(() => mic.hint()), "Release to finish");
		assert.deepEqual(await now(), { strip: "rec", mic: true, on: 1, text: "My words" });
		await sleep(TALK_MS);
		await up();
		await until("done");
		assert.deepEqual(await now(), { strip: "done", mic: false, on: 0, text: DISTILLED });
		assert.equal(asked(), 1);
		assert.equal(await page.evaluate(() => document.activeElement.id), "input");
		const chip = (words) => page.evaluate((w) => [...document.querySelectorAll("#dictBar .chip")].find((b) => b.textContent === w).click(), words);
		await chip("raw");
		assert.match((await now()).text, /^um so in the report/);
		assert.equal(await page.evaluate(() => mic.words()), "What you said, word for word.");
		await chip("distilled");
		assert.equal((await now()).text, DISTILLED);
		await chip("undo");
		assert.deepEqual(await now(), { strip: null, mic: false, on: 0, text: "My words" });

		// A tap goes on until the next one.
		await page.tap("#micBtn");
		await until("rec");
		await sleep(TALK_MS);
		assert.equal(await page.evaluate(() => mic.hint()), "Tap ✓ or the mic when done");
		assert.match(await page.$eval("#dictBar .rec-time", (t) => t.textContent), /^0:0\d$/);
		await page.tap("#micBtn");
		await until("done");
		assert.equal(asked(), 2);
		await chip("undo");

		// The keyboard's way, and too short to hold words.
		await page.focus("#micBtn");
		await page.keyboard.press("Enter");
		await until("rec");
		assert.equal(await page.evaluate(() => mic.log.at(-2)), "microphone in click");
		await page.keyboard.press("Enter");
		await until("info");
		assert.match(await page.evaluate(() => mic.words()), /^Too short\./);

		// ✕ throws it away.
		await page.tap("#micBtn");
		await until("rec");
		await sleep(TALK_MS);
		await click("#dictBar .rec-x");
		await until(null);
		assert.deepEqual(await now(), { strip: null, mic: false, on: 0, text: "My words" });

		// Another app takes the microphone: what was said until then is kept.
		await page.tap("#micBtn");
		await until("rec");
		await sleep(TALK_MS);
		await page.evaluate(() => mic.take());
		await sleep(300);
		await click("#dictBar .rec-done");
		await until("done");
		assert.deepEqual([asked(), (await now()).text], [3, DISTILLED]);
	},

	/** What happens while the phone still asks about the microphone. */
	async asking({ page }) {
		await page.evaluate(microphone);
		const { down, up, now, until, click } = dictation(page);
		await page.evaluate(() => (mic.asking = true));
		await down();
		await sleep(500);
		await up();
		await page.tap("#micBtn");
		assert.equal(await page.evaluate(() => mic.log.length), 1, "a second tap asks for no second microphone");
		assert.deepEqual(await now(), { strip: null, mic: false, on: 0, text: "" });
		await page.evaluate(() => mic.allow());
		await until("rec");
		assert.equal(await page.evaluate(() => mic.hint()), "Tap ✓ when done", "it goes on without the finger");
		await click("#dictBar .rec-x");
		await until(null);

		// You send what you typed first: the microphone goes off as soon as it comes.
		await page.type("#input", "Typed instead");
		await page.tap("#micBtn");
		await page.tap("#sendBtn");
		await page.waitForFunction(() => document.querySelector("#input").value === "");
		await page.evaluate(() => mic.allow());
		await page.waitForFunction(() => mic.streams.length === 2 && !mic.on());
		assert.deepEqual(await now(), { strip: null, mic: false, on: 0, text: "" });

		await page.tap("#micBtn");
		await page.evaluate(() => mic.refuse());
		await until("error");
		assert.match(await page.evaluate(() => mic.words()), /^Microphone access is blocked/);
	},

	/** Sending turns the mic off. Another session, or voice mode, loses nothing you said. */
	async interrupting({ page, say, open, heard }) {
		await page.evaluate(microphone);
		const { now, until, click } = dictation(page);
		const record = async () => {
			await page.tap("#micBtn");
			await until("rec");
			await sleep(TALK_MS);
		};
		await page.type("#input", "Only this");
		await record();
		await page.tap("#sendBtn");
		await page.waitForFunction(() => document.querySelector("#input").value === "" && !document.querySelector("#sendBtn").classList.contains("sending"));
		await sleep(500);
		assert.deepEqual(await now(), { strip: null, mic: false, on: 0, text: "" });
		assert.doesNotMatch(heard(), /^transcribe /m);
		assert.equal(await page.evaluate(() => [...document.querySelectorAll("#transcript .msg.user")].at(-1).textContent), "Only this");

		await record();
		await open("f-web");
		await open("f-api");
		say("renew"); // pi starts a new session under it
		await page.waitForFunction(() => window.Pilark.S.leaving.has("f-api"));
		await page.waitForFunction(() => !window.Pilark.S.leaving.size && !window.Pilark.S.view.loading);
		assert.deepEqual(await now(), { strip: "rec", mic: true, on: 1, text: "" });
		await click("#dictBar .rec-done");
		await until("done");
		assert.equal((await now()).text, DISTILLED);

		// You type on, or send, while the computer finds out what you meant: nothing typed is lost, nothing sent comes back.
		const RAW = "um so in the report make the totals use add not subtract no wait also round to cents";
		await page.evaluate(() => live.write(""));
		await page.type("#input", "First");
		await record();
		await click("#dictBar .rec-done");
		await until("busy");
		await page.type("#input", " and more");
		await until("done");
		assert.equal((await now()).text, `First and more ${RAW}`);
		await page.evaluate(() => live.write("Goes now"));
		await record();
		await click("#dictBar .rec-done");
		await until("busy");
		await click("#sendBtn");
		await page.waitForFunction(() => document.querySelector("#input").value === "");
		await until("done");
		assert.equal((await now()).text, RAW);

		await page.evaluate(() => live.write(""));
		await record();
		await page.evaluate(() => live.menu("Voice mode"));
		await page.waitForFunction(() => window.PiVoice.active && !document.querySelector("#voice").hidden);
		await until("done");
		assert.deepEqual(await now(), { strip: "done", mic: false, on: 1, text: DISTILLED }, "only voice mode's microphone is on");
		await click("#vEnd");
		assert.equal(await page.evaluate(() => mic.on()), 0);
	},

	/** A long dictation: a draft that changes in place, and is never lost. */
	async drafting({ page, say, open }) {
		await page.evaluate(microphone);
		await page.setViewport({ width: 390, height: 560, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
		await page.evaluate(() => {
			window.PiDraftDebug = { minMs: 1500, maxMs: 2000 };
			const $$ = (s) => [...document.querySelectorAll(s)];
			window.draft = {
				body: () => document.querySelector("#draftBody"),
				blocks: () => $$("#draftBody .draft-block"),
				state: () => (document.querySelector("#draftSheet").hidden ? null : document.querySelector("#draftSheet").dataset.ui),
				note: () => document.querySelector("#draftNote").textContent,
			};
		});
		const { now, until, click } = dictation(page);
		const is = (state) => page.waitForFunction((s) => draft.state() === s, {}, state);
		await page.evaluate(() => live.write("Before"));

		await page.tap("#micBtn");
		await is("forming");
		assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#input")).display), "none", "the draft is the composer");
		await page.waitForFunction(() => draft.blocks().some((b) => b.classList.contains("glow") || b.classList.contains("fade")));
		await page.evaluate(() => (window.first = draft.blocks()[0]));
		// You scroll up to read: a change that comes leaves you there.
		await page.waitForFunction(() => draft.body().scrollHeight > draft.body().clientHeight + 20);
		const count = await page.evaluate(() => {
			draft.body().dispatchEvent(new WheelEvent("wheel"));
			draft.body().scrollTo({ top: 0, behavior: "instant" });
			// Until the assertion below: not again after four seconds.
			window.reading = setInterval(() => draft.body().dispatchEvent(new WheelEvent("wheel")), 500);
			return draft.blocks().length;
		});
		await page.waitForFunction((n) => draft.blocks().length > n, {}, count);
		await sleep(600);
		assert.equal(await page.evaluate(() => draft.body().scrollTop), 0);
		assert.equal(await page.evaluate(() => clearInterval(window.reading) ?? (window.first === draft.blocks()[0] && window.first.isConnected)), true, "blocks keep their element");

		// Another session: the draft stays, and goes on.
		await open("f-web");
		assert.equal(await page.evaluate(() => draft.state()), "forming");
		await open("f-api");

		await page.evaluate(() => (window.PiDraftDebug.elapsedMs = 541_000));
		await page.waitForFunction(() => document.querySelector("#draftNote.warn") && document.querySelector("#dictBar .rec-time.warn"));
		assert.match(await page.evaluate(() => draft.note()), /^Stops at 10:00, \d+ s left\. Tap ✓ to finish\.$/);
		assert.match(await page.$eval("#dictBar .rec-time", (t) => t.textContent), /^9:\d\d \/ 10:00$/);
		await page.evaluate(() => (window.PiDraftDebug.elapsedMs = 0));

		await click("#dictBar .rec-done");
		await is("checking");
		await is("ready");
		assert.equal((await now()).on, 0);

		await page.evaluate(() => {
			const words = document.querySelector("#i-a3 .md").firstElementChild;
			words.scrollIntoView({ block: "center", behavior: "instant" });
			getSelection().selectAllChildren(words);
		});
		await page.waitForSelector("#citeBtn:not([hidden])");
		await click("#citeBtn");
		await page.waitForFunction(() => live.toasts().includes("Send the draft or keep it as text first, then cite"));
		// A change by voice: what it drops stays struck through for three seconds.
		await page.tap("#micBtn");
		await until("rec");
		assert.equal(await page.$eval("#sendBtn", (b) => b.classList.contains("ready")), false, "Send waits for the change");
		await sleep(TALK_MS);
		await click("#dictBar .rec-done");
		await is("changing");
		const struck = await page.evaluate(
			() =>
				new Promise((done) => {
					let from = 0;
					const look = () => {
						const on = document.querySelector("#draftBody .draft-block.removed");
						if (on && !from) from = performance.now();
						if (!on && from) done(performance.now() - from);
						else requestAnimationFrame(look);
					};
					look();
				}),
		);
		assert.ok(struck > 2700 && struck < 4000, `struck through for ${struck} ms`);
		await is("ready");

		await page.tap("#draftEdit");
		assert.deepEqual(await page.evaluate(() => [document.activeElement.id, draft.state()]), ["draftText", "text"], "focused inside the tap");
		await page.keyboard.type("Typed. ");
		await page.tap("#draftKeep");
		await is(null);
		const { text } = await now();
		assert.match(text, /^Before\n\n/);
		assert.match(text, /Typed\. /);
		assert.ok(await page.evaluate(() => document.querySelector("#input").offsetHeight > 60), "the text field has its height");
		assert.match(await page.evaluate(() => mic.words()), /^The draft is in the message box\./);

		// Kept as text while you dictate a change to it: the change is a dictation then.
		await page.evaluate(() => live.write(""));
		await page.tap("#micBtn");
		await is("forming");
		await click("#dictBar .rec-done");
		await is("ready");
		await page.tap("#micBtn");
		await until("rec");
		await sleep(TALK_MS);
		assert.equal(await page.evaluate(() => mic.hint()), "Tap ✓ or the mic when done");
		await page.tap("#draftKeep");
		await is(null);
		assert.deepEqual(await page.evaluate(() => [mic.now().strip, mic.now().mic, mic.now().text.includes("## Goal"), document.querySelector(".rec-done").ariaLabel]), ["rec", true, true, "Finish dictation"]);
		await click("#dictBar .rec-done");
		await until("done");
		assert.equal((await now()).text, DISTILLED);

		// ✕ while it forms: it is kept as text, and the strip says where.
		await page.evaluate(() => live.write(""));
		await page.tap("#micBtn");
		await is("forming");
		await click("#dictBar .rec-x");
		await is(null);
		await settled(page);
		assert.match((await now()).text, /## Goal/);
		assert.match(await page.evaluate(() => mic.words()), /^The draft is in the message box\./);

		// pi loses the next one while you talk: all of it becomes a dictation.
		await page.evaluate(() => live.write(""));
		await page.tap("#micBtn");
		await is("forming");
		say("lose");
		await page.waitForFunction(() => /lost this draft/.test(draft.note()));
		assert.deepEqual(await page.evaluate(() => [draft.state(), mic.now().mic, document.querySelector("#draftHint").textContent]), ["forming", true, "Still recording"]);
		await click("#dictBar .rec-done");
		await until("done");
		assert.equal((await now()).text, DISTILLED);
		assert.match(await page.evaluate(() => mic.words()), /^The computer lost the draft/);
		assert.equal(await page.evaluate(() => draft.state()), null);
	},

	/** Without motion, or in forced colours, a mark in the margin stands for the glow, until you touch the draft. */
	async marking({ page }) {
		await page.evaluate(microphone);
		await page.evaluate(() => (window.PiDraftDebug = { minMs: 1500, maxMs: 2000 }));
		const look = () => page.$$eval("#draftBody .draft-block", (l) => ({ marked: l.some((b) => b.classList.contains("marked")), tinted: l.some((b) => /glow|fade/.test(b.className)) }));
		const cdp = await page.createCDPSession();
		for (const features of [[{ name: "prefers-reduced-motion", value: "reduce" }], [{ name: "forced-colors", value: "active" }]]) {
			await cdp.send("Emulation.setEmulatedMedia", { features });
			await page.tap("#micBtn");
			await page.waitForSelector("#draftBody .draft-block.marked");
			assert.deepEqual(await look(), { marked: true, tinted: false }, features[0].name);
			await page.evaluate(() => document.querySelector("#draftBody").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
			await settled(page);
			await page.$eval("#dictBar .rec-x", (b) => b.click());
			await page.waitForFunction(() => document.querySelector("#draftSheet").hidden);
		}
	},
	/** A realtime call: starting inside the tap, talking over pi, its questions, Mute, the circle, Escape. */
	async talking({ page, say, heard }) {
		const { is, has, start, talk, card, tool, click } = await voice(page);
		const until = (f, ...a) => page.waitForFunction(f, {}, ...a);
		say("call on");
		say("done");
		await until(() => window.Pilark.S.agents.get("f-api").status === "idle");
		await start();
		assert.deepEqual(
			await page.evaluate(() => mic.log),
			["sound", "speech in click", "microphone in click", "wake lock", "audio element"],
			"sound, speech and the microphone inside the tap, in this order; then the rest",
		);
		assert.deepEqual(await has(), EVERYTHING);
		assert.equal(await page.evaluate(() => phone.told("Voice mode started. The developer is following the session \"api\".")), 1);
		await logs(heard, /^voiceState f-api true$/m);

		// Your turn, then pi's. The words come as they are said.
		await page.evaluate(() => phone.hear({ type: "input_audio_buffer.speech_started" }, { type: "conversation.item.input_audio_transcription.delta", delta: "Is it" }));
		await is("hearing");
		assert.deepEqual(await page.evaluate(() => [phone.text("vHeard"), document.querySelector("#vHeard").className]), ["Is it", "v-cap you live"]);
		await sleep(1400);
		await page.evaluate(() => (phone.hear({ type: "input_audio_buffer.speech_stopped" }), phone.words("Is it done?")));
		await is("thinking");
		assert.deepEqual(await page.evaluate(() => [phone.text("vHeard"), document.querySelector("#vHeard").className, phone.count("response.create")]), ["Is it done?", "v-cap you", 1]);
		await page.evaluate(() => phone.speak("Yes. The totals are"));
		await is("speaking");
		assert.equal(await page.evaluate(() => phone.text("vSaid")), "Yes. The totals are");
		assert.equal(await page.evaluate(() => phone.sent.at(-1).session.audio.input.turn_detection), null, "while pi speaks the phone finds your turns");

		// "Mm-hmm": pi's voice goes down at once, and up again.
		await talk(300);
		await until(() => phone.count("input_audio_buffer.commit") === 1);
		assert.deepEqual(await page.evaluate(() => phone.volumes.map(([v]) => v)), [0.2]);
		await page.evaluate(() => phone.words("Mm-hmm."));
		await settled(page);
		assert.deepEqual(await page.evaluate(() => [phone.volumes.map(([v]) => v), phone.state(), phone.count("output_audio_buffer.clear")]), [[0.2, 1], "speaking", 0]);

		// You talk over it: quiet at once, and it stops after 800 ms of your voice.
		const from = await page.evaluate(() => (mic.talk(true), performance.now()));
		await until(() => phone.count("output_audio_buffer.clear") === 1);
		const { low, cut, cancelled } = await page.evaluate(() => ({ low: phone.volumes[2][1], cut: phone.sent.find((e) => e.type === "output_audio_buffer.clear").at, cancelled: phone.count("response.cancel") }));
		console.log(`     quiet after ${Math.round(low - from)} ms, stopped ${Math.round(cut - low)} ms later`);
		assert.ok(low - from < 450, `quiet after ${low - from} ms`);
		assert.ok(cut - low >= 770 && cut - low < 1300, `stopped after ${cut - low} ms`);
		assert.equal(cancelled, 1);
		await is("hearing");
		await sleep(300);
		await page.evaluate(() => mic.talk(false));
		await is("thinking");
		assert.deepEqual(await page.evaluate(() => [phone.count("input_audio_buffer.commit"), phone.sent.at(-1).session.audio.input.turn_detection, phone.volumes.at(-1)[0]]), [2, { type: "semantic_vad", eagerness: "low" }, 1]);
		await page.evaluate(() => (phone.words("Wait, round the totals too."), phone.hear({ type: "response.done", response: { status: "cancelled" } }, { type: "output_audio_buffer.cleared" })));

		// "Stop", over pi: the voice stops and says nothing.
		await page.evaluate(() => phone.speak("One more thing"));
		await talk(300);
		await until(() => phone.count("input_audio_buffer.commit") === 3);
		const asked = await page.evaluate(() => phone.count("response.create"));
		await page.evaluate(() => (phone.words("Stop."), phone.hear({ type: "output_audio_buffer.cleared" }, { type: "response.done", response: { status: "cancelled" } })));
		await is("listening");
		assert.deepEqual(await page.evaluate(() => [phone.count("output_audio_buffer.clear"), phone.count("response.create")]), [2, asked]);
		assert.doesNotMatch(heard(), /^abort/m, "pi goes on working");

		// A question, answered by voice, then on the card.
		say("ask");
		await is("asking");
		await card("Allow file change?");
		assert.deepEqual(await page.evaluate(() => [phone.card(), phone.told("[PI] QUESTION (id pa"), phone.text("vState"), phone.text("vHint")]), [
			["pi asks", "Allow file change?", "edit wants to modify src/report.py (+12 −4)", "Yes", "No"],
			1,
			"pi needs you",
			"Answer out loud, or tap below",
		]);
		await tool("answer_question", { answer: "yes" });
		await card(null);
		assert.match(heard(), /^answer f-api true$/m);
		await until(() => phone.sent.some((e) => e.item?.type === "function_call_output" && e.item.output === '{"answered":true}'));
		await page.evaluate(() => phone.hear({ type: "response.done", response: {} }));
		await is("working"); // the fixture's pi goes on with it
		assert.match(await page.evaluate(() => phone.text("vHint")), /^\d+s · ask “what's it doing\?” any time$/);
		say("ask");
		await is("asking");
		await page.evaluate(() => phone.press("No"));
		await card(null);
		assert.match(heard(), /^answer f-api false$/m);
		assert.equal(await page.evaluate(() => phone.told("answered on screen: No.")), 1);

		// Asked for by name: it goes ahead after a while, unless you say stop.
		await page.evaluate(() => (phone.hear({ type: "response.done", response: {} }), phone.words("Push my commits to main.")));
		say("push");
		await card("Going ahead in 4 s, as you asked.");
		assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("#vAsk button")].map((b) => b.textContent)), ["Cancel", "Do it now"]);
		await page.evaluate(() => phone.words("Stop."));
		await card(null);
		assert.equal(heard().match(/^answer f-api false$/gm).length, 2);
		say("push");
		await card("Going ahead in 2 s");
		await card(null);
		assert.equal(heard().match(/^answer f-api true$/gm).length, 2);

		// Mute, with the button and from the headset. The circle with the keyboard.
		say("done");
		await until(() => phone.told("[PI] pi finished.\nSPOKEN BRIEF: Done. The totals now add instead of subtract."));
		await is("listening");
		const muted = () => page.evaluate(() => ({ on: phone.calls.at(-1).track.enabled, state: phone.text("vState"), hint: phone.text("vHint"), button: phone.text("vMuteLabel"), pressed: document.querySelector("#vMute").ariaPressed, circle: document.querySelector("#vOrb").ariaLabel }));
		await click("#vMute");
		await settled(page);
		assert.deepEqual(await muted(), { on: false, state: "Mic off", hint: "Tap to unmute", button: "Unmute", pressed: "true", circle: "Unmute" });
		await page.evaluate(() => phone.buttons.togglemicrophone());
		await settled(page);
		assert.deepEqual(await muted(), { on: true, state: "Listening", hint: "Just talk — say “stop” any time", button: "Mute", pressed: "false", circle: "Listening" });
		await page.evaluate(() => phone.speak("Something long"));
		await is("speaking");
		assert.equal((await muted()).circle, "Interrupt");
		const clears = await page.evaluate(() => phone.count("output_audio_buffer.clear"));
		await page.focus("#vOrb");
		await page.keyboard.press("Enter");
		await is("listening");
		assert.equal(await page.evaluate(() => phone.count("output_audio_buffer.clear")), clears + 1);

		// Escape: first the sheet over it.
		await click("#vSettings");
		assert.equal(await page.evaluate(() => live.title()), "Voice settings");
		await page.keyboard.press("Escape");
		assert.deepEqual(await page.evaluate(() => [document.querySelector("#sheet").hidden, window.PiVoice.active]), [true, true]);
		await page.keyboard.press("Escape");
		await settled(page);
		assert.deepEqual(await has(), NOTHING);
		await logs(heard, /^voiceState f-api false$/m);
	},

	/** Basic voice: requests, a question by voice and by touch, talking over it, push to talk. */
	async basic({ page, say, heard }) {
		const { is, has, start, talk, card, click } = await voice(page);
		const until = (f, ...a) => page.waitForFunction(f, {}, ...a);
		const said = (words) => until((w) => phone.spoken.some((s) => s.includes(w)), words);
		say("done");
		await until(() => window.Pilark.S.agents.get("f-api").status === "idle");
		await start();
		assert.deepEqual(await has(), { ...EVERYTHING, calls: 0 });
		assert.equal(await page.evaluate(() => phone.text("vNote")), "Using basic voice. Details in voice settings.");

		say("hear round the totals to cents");
		await talk(700);
		await until(() => phone.text("vHeard") === "round the totals to cents");
		await is("listening");
		assert.match(heard(), /^send f-api round the totals to cents$/m);

		say("ask");
		await is("asking");
		await said("Yes or no?");
		await is("asking");
		await until(() => !speechSynthesis.speaking);
		say("hear yes");
		await talk(700);
		await said("Okay.");
		await card(null);
		assert.match(heard(), /^answer f-api true$/m);
		await until(() => !speechSynthesis.speaking);
		say("ask");
		await card("Allow file change?");
		await page.evaluate(() => phone.press("No"));
		await card(null);
		assert.match(heard(), /^answer f-api false$/m);
		say("done");
		await said("Done.");
		await is("listening");

		// Over a long answer: quiet at once, and it stops after 800 ms of your voice.
		say("hear help");
		await talk(700);
		await said("Just talk to pi like a colleague.");
		await page.evaluate(() => {
			window.times = {};
			const { pause, cancel } = speechSynthesis;
			speechSynthesis.pause = () => ((times.low ??= performance.now()), pause());
			speechSynthesis.cancel = () => ((times.cut ??= times.low && performance.now()), cancel());
			times.from = performance.now();
			mic.talk(true);
		});
		await until(() => times.cut);
		const { from, low, cut } = await page.evaluate(() => times);
		console.log(`     basic voice: quiet after ${Math.round(low - from)} ms, stopped ${Math.round(cut - low)} ms later`);
		assert.ok(low - from < 600, `quiet after ${low - from} ms`);
		assert.ok(cut - low >= 740 && cut - low < 1300, `stopped after ${cut - low} ms`);
		await is("hearing");
		say("hear stop");
		await page.evaluate(() => mic.talk(false));
		await is("listening");
		assert.doesNotMatch(heard(), /^abort/m);

		// Push to talk: hold, and tap.
		await click("#vSettings");
		await page.evaluate(() => [...document.querySelectorAll("#sheet .seg button")].find((b) => b.textContent === "Push to talk").click());
		await click(".sheet-close");
		await is("paused");
		const label = () => page.evaluate(() => [phone.text("vState"), phone.text("vHint"), document.querySelector("#vOrb").ariaLabel]);
		assert.deepEqual(await label(), ["Push to talk", "Hold while you talk, or tap to start and stop", "Talk"]);
		say("hear the first");
		const b = await (await page.$("#vOrb")).boundingBox();
		await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
		await page.mouse.down();
		await is("hearing");
		assert.deepEqual(await label(), ["Listening…", "Let go when you're done", "Done talking"]);
		await sleep(700);
		await page.mouse.up();
		await until(() => phone.text("vHeard") === "the first");
		assert.match(heard(), /^transcribe f-api as "the first"$/m);
		await page.waitForFunction(() => phone.state() === "paused");
		say("hear the second");
		await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
		await is("hearing");
		assert.deepEqual(await label(), ["Listening…", "Tap when you're done", "Done talking"]);
		await sleep(600);
		await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
		await until(() => phone.text("vHeard") === "the second");

		// Open mic during your turn: the turn ends, and it listens again.
		await is("paused");
		say("hear the third");
		await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
		await is("hearing");
		await sleep(600);
		await click("#vSettings");
		await page.evaluate(() => [...document.querySelectorAll("#sheet .seg button")].find((b) => b.textContent === "Open mic").click());
		await click(".sheet-close");
		await until(() => phone.text("vHeard") === "the third");
		say("done");
		await is("listening");
		await until(() => !speechSynthesis.speaking);

		// The session changes before you finish the thought: it isn't for the other one.
		say("hear check the totals and");
		await talk(700);
		await until(() => phone.text("vHeard") === "check the totals and");
		await page.evaluate(() => window.Pilark.openAgent("f-web"));
		await said("The session changed, so I didn't pass that on.");
		assert.doesNotMatch(heard(), /^send \S+ check the totals/m);

		await click("#vEnd");
		await settled(page);
		assert.deepEqual(await has(), NOTHING);
	},

	/** However voice mode ends, nothing of the phone stays taken. */
	async ending({ page, say, heard }) {
		const { is, has, start, talk, click } = await voice(page);
		say("call on");
		await start();
		await click("#vEnd");
		await settled(page);
		assert.deepEqual(await has(), NOTHING, "End");

		// The call drops: basic voice goes on.
		await start();
		await page.evaluate(() => phone.drop());
		await page.waitForFunction(() => phone.text("vNote") === "Realtime voice dropped; continuing with basic voice.");
		await is("listening");
		assert.deepEqual(await has(), { ...EVERYTHING, calls: 0 });
		// "Goodbye" ends it.
		say("hear goodbye");
		await talk(700);
		await page.waitForFunction(() => document.querySelector("#voice").hidden);
		assert.deepEqual(await has(), NOTHING, "said");

		// The session goes: voice mode goes on with the one on screen.
		await start();
		say("quit");
		await page.waitForFunction(() => phone.text("vSessionName") !== "api" && phone.told("Now following the session"));
		assert.equal(await page.evaluate(() => phone.told("The session the developer was following stopped.")), 1);
		assert.deepEqual(await has(), EVERYTHING);
		await page.keyboard.press("Escape");
		await settled(page);
		assert.deepEqual(await has(), NOTHING, "Escape");
		assert.equal(await page.evaluate(() => mic.streams.length), 3);

		// No microphone: the circle asks for it again.
		await page.evaluate(() => (mic.asking = true));
		await page.tap("#voiceBtn");
		await page.evaluate(() => mic.refuse());
		await is("paused");
		assert.match(await page.evaluate(() => phone.text("vNote")), /^Microphone access is blocked.*Tap the circle to try again\.$/);
		await page.evaluate(() => (mic.asking = false));
		await page.tap("#vOrb"); // that session has a question
		await is("asking");
		assert.equal(await page.evaluate(() => mic.log.filter((l) => l.startsWith("microphone")).at(-1)), "microphone in click");
		assert.deepEqual(await has(), EVERYTHING);
		await click("#vEnd");
		await settled(page);
		assert.deepEqual(await has(), NOTHING);
		assert.doesNotMatch(heard(), /^send/m);
	},

	/** The computer you talk with goes away and comes back: said once each. */
	async away({ page, say, errors, open }) {
		const { start, click } = await voice(page);
		say("call on");
		say("box");
		await page.waitForFunction(() => live.title() === "Add hetzner-box?");
		await page.evaluate(() => live.inSheet("Add").click());
		await page.waitForFunction(() => window.Pilark.S.agents.has("f-deploy"));
		await open("f-deploy");
		await start();
		const told = () => page.evaluate(() => ["went offline; ", "is reachable again"].map((w) => phone.told(`The computer "hetzner-box" ${w}`)));
		say("box off");
		await page.waitForFunction(() => phone.told("went offline"));
		await sleep(4000); // it tries again and again
		assert.deepEqual(await told(), [1, 0]);
		say("box on");
		await page.waitForFunction(() => phone.told("is reachable again"));
		await sleep(1000);
		assert.deepEqual(await told(), [1, 1]);
		await click("#vEnd");
		errors.splice(0); // the browser's own, about the computer that is away
	},

	/** It ends while something is still on its way: that is let go of when it comes. */
	async late({ page, say, heard }) {
		const { is, has, start, click } = await voice(page);
		const gone = async (why) => {
			await sleep(700);
			assert.deepEqual(await has(), NOTHING, why);
		};
		const uses = () => page.evaluate(() => localStorage.getItem("pilark-voice-uses"));
		say("call slow");
		// The phone still asks about the microphone.
		await page.evaluate(() => (mic.asking = true));
		await page.tap("#voiceBtn");
		await page.waitForFunction(() => window.PiVoice.active);
		await click("#vEnd");
		await page.evaluate(() => ((mic.asking = false), mic.allow()));
		await page.waitForFunction(() => mic.streams.length === 1);
		await gone("a late microphone");

		// The computer still makes the call.
		const calling = async (n) => {
			await page.tap("#voiceBtn");
			while ((heard().match(/^voiceSession/gm)?.length ?? 0) < n) await sleep(50);
		};
		await calling(1);
		assert.equal((await has()).calls, 1);
		await page.keyboard.press("Escape");
		await settled(page);
		assert.deepEqual(await has(), NOTHING, "while it connects");
		const spoken = await page.evaluate(() => phone.spoken.length);
		say("call answer");
		await gone("a late answer");
		assert.equal(await page.evaluate(() => phone.spoken.length), spoken, "and it says nothing");
		assert.equal(await uses(), null);

		// The wake lock.
		await page.evaluate(() => (phone.slowLock = true));
		await calling(2);
		await click("#vEnd");
		await page.evaluate(() => ((phone.slowLock = false), phone.lock()));
		say("call answer");
		await gone("a late wake lock");

		// A question comes while it connects, and you tap the circle: it starts anew, once.
		await calling(3);
		say("ask");
		await is("asking");
		await page.tap("#vOrb");
		while (heard().match(/^voiceSession/gm).length < 4) await sleep(50);
		assert.deepEqual([await has(), await page.evaluate(() => mic.streams.length)], [EVERYTHING, 5]);
		say("call answer");
		await is("asking");
		// The button behind it, from the keyboard, starts no second one; nor does the mic a dictation.
		await page.evaluate(() => (document.querySelector("#voiceBtn").click(), document.querySelector("#micBtn").click()));
		await sleep(300);
		assert.deepEqual(await has(), EVERYTHING);
		// Another session on screen: what this one asked goes with it.
		await page.evaluate(() => window.Pilark.openAgent("f-web"));
		await page.waitForFunction(() => phone.text("vSessionName") === "web" && !phone.card() && phone.state() !== "asking");

		// A dictation that still asks for the microphone gives way.
		await click("#vEnd");
		await page.evaluate(() => (mic.asking = true));
		await page.tap("#micBtn");
		await page.evaluate(() => (window.first = mic.allow));
		await page.evaluate(() => ((mic.asking = false), document.querySelector("#voiceBtn").click()));
		await page.evaluate(() => first());
		await page.waitForFunction(() => mic.streams.length === 7);
		await settled(page);
		assert.equal(await page.evaluate(() => mic.on()), 1);
		say("call answer");
		await click("#vEnd");
		await gone();

		// The computer refuses this phone: voice mode ends once you unpair, when nobody is left to talk with.
		say("call on");
		await start();
		await page.evaluate(() => {
			const { fetch } = window;
			window.fetch = async (...a) => (String(a[0]).includes("/api") || String(a[0]).includes("/v1") ? new Response("{}", { status: 401 }) : fetch(...a));
		});
		await page.evaluate(() => window.Pilark.rpc("hub").catch(() => {}));
		await page.waitForSelector(".refused");
		assert.equal(await page.evaluate(() => !!window.Pilark.S.device), true, "still paired");
		assert.equal(await page.evaluate(() => phone.told('The computer "MacBook Pro" refused this phone; ')), 1);
		page.on("dialog", (d) => d.accept());
		await click(".refused .danger");
		await page.waitForFunction(() => !window.Pilark.S.device);
		await gone("unpaired");
	},

	/** The voice sheets stay true, and a sample ends with its sheet. After you talked over it, basic voice speaks again. */
	async voices({ page, say, heard }) {
		const { is, start, talk, click } = await voice(page);
		const row = (words) => page.evaluate((w) => live.inSheet(w).click(), words);
		say("speech on");
		await page.evaluate(() => live.menu("Choose a voice"));
		await page.waitForFunction(() => live.title() === "Voice");
		await row("Coral");
		await page.waitForFunction(() => phone.audios.length === 1 && !phone.audios[0].paused);
		assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("#sheetBody .row[aria-pressed=true] .title")].map((t) => t.textContent)), ["Coral"]);
		await click(".sheet-close");
		assert.equal(await page.evaluate(() => phone.audios[0].paused), true, "with the sheet");
		await page.evaluate(() => document.querySelector("#menuBtn").click());
		assert.equal(await page.evaluate(() => !!live.inSheet("Coral")), true, "the menu knows it");
		await click(".sheet-close");
		say("speech off");

		say("call on");
		await start();
		assert.match(heard(), /^voiceSession f-api coral$/m);
		await click("#vSettings");
		const note = () => page.evaluate(() => document.querySelector("#sheetBody .note").textContent);
		assert.match(await note(), /^Realtime voice\. You can also say/);
		await page.evaluate(() => phone.drop());
		await is("listening");
		assert.match(await note(), /^Basic voice: recognition on your computer and a spoken brief\. You can also say/);
		// Said while the sheet is open: it follows.
		say("hear push to talk");
		await talk(700);
		await page.waitForFunction(() => document.querySelector("#sheet .seg button[aria-pressed=true]:last-child")?.textContent === "Push to talk");
		await page.evaluate(() => [...document.querySelectorAll("#sheet .seg button")].find((b) => b.textContent === "Open mic").click());
		// Another session, then one whose pi quits: the sheet stays, and works.
		await page.evaluate(() => window.Pilark.openAgent("f-web"));
		await page.evaluate(() => window.Pilark.openAgent("f-api"));
		say("quit");
		await page.waitForFunction(() => phone.text("vSessionName") !== "api");
		await row("Coral");
		await page.waitForFunction(() => live.title() === "Voice");
		await row("Ash");
		await page.waitForFunction(() => phone.spoken.some((s) => s.startsWith("This is Ash.")));
		await click(".sheet-close");
		assert.equal(await page.evaluate(() => speechSynthesis.speaking), true, "voice mode's own words go on");
		await is("asking");

		say("hear help");
		await talk(700);
		await page.waitForFunction(() => phone.spoken.some((s) => s.startsWith("Just talk to pi")));
		await page.evaluate(() => mic.talk(true));
		await page.waitForFunction(() => speechSynthesis.paused);
		await page.waitForFunction(() => !speechSynthesis.paused && !speechSynthesis.speaking && !speechSynthesis.pending);
		say("hear stop pi");
		await page.evaluate(() => mic.talk(false));
		await page.waitForFunction(() => phone.spoken.includes("Stopped pi."));
		await is("asking");
		await click("#vEnd");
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
