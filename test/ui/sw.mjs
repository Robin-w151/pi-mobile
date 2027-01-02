// The service worker (web/src/sw.js) in a real browser, against a real hub: install, offline, a slow hub,
// a proxy in front of a stopped hub, an update, one that loses a file, the change from the worker before
// SvelteKit, and notifications.
//
//   npm run test:sw                            builds the app first
//   npm run test:sw -- --only offline,update   some of the scenarios
//
// It serves web/build and a second build of the same source with a marker in it, made in a temporary folder.
// The old app and worker come out of git (OLD_COMMIT), so the repository needs that commit.
// Real push subscriptions don't work in headless Chrome: messages are delivered through its developer
// protocol, and clicks are events made inside the worker, with focus() and openWindow() recorded instead
// of run, because the browser allows those only after a real tap.
// Needs Chrome or Chromium: CHROME=/path/to/chrome when it isn't in the usual place. Exits 1 on any failure.

import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";
import puppeteer from "puppeteer-core";
import { Hub, snapshotWeb } from "../../src/hub.ts";
import { DeviceStore, OfferStore, PushStore } from "../../src/store.ts";
import { freePort } from "../phone.ts";

const { values: opt } = parseArgs({ options: { only: { type: "string" } } });
const CHROME =
	process.env.CHROME ||
	["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
if (!CHROME) throw new Error("no Chrome found: set CHROME=/path/to/chrome");

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
/** The last commit before the native apps went: what the phones run whose cache is `pi-shell-v6`. */
const OLD_COMMIT = "3031b96ac5eb5dcc77bbf4ede59252d12f505b87";
/** How long the worker waits for the network before it answers with its copy. */
const PATIENCE = 2500;
const PARALLEL = 3;
const TIMEOUT = 30_000;
const dir = mkdtempSync(join(tmpdir(), "pilark-sw-"));

// ── the three apps ─────────────────────────────────────────────────────────────

function oldApp() {
	const out = join(dir, "old");
	mkdirSync(out);
	let tar;
	try {
		tar = execFileSync("git", ["archive", OLD_COMMIT, "web"], { cwd: ROOT, maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "ignore"] });
	} catch {
		throw new Error(`the old app isn't in this clone. Run: git fetch --depth 1 origin ${OLD_COMMIT}`);
	}
	execFileSync("tar", ["-x", "-C", out], { input: tar });
	// Its hub served the crypto library from the package.
	const nacl = createRequire(import.meta.url).resolve("tweetnacl/nacl-fast.min.js");
	return new Map([...snapshotWeb(join(out, "web")), ["/nacl.js", readFileSync(nacl)]]);
}

/** The same source with one more line: a new release. Never touches web/build, which other tests may be reading. */
async function newerBuild() {
	const out = join(dir, "newer");
	for (const f of ["package.json", "web/src", "web/static", "web/vite.config.js", "web/tsconfig.json"]) cpSync(join(ROOT, f), join(out, f), { recursive: true });
	symlinkSync(join(ROOT, "node_modules"), join(out, "node_modules"));
	appendFileSync(join(out, "web/src/lib/app/start.ts"), '\nwindow.PiNewerBuild = "yes";\n');
	await promisify(execFile)(process.execPath, [join(ROOT, "node_modules/vite/bin/vite.js"), "build"], { cwd: join(out, "web") });
	return snapshotWeb(join(out, "web/build"));
}

/** An app with some files replaced: path → text. */
const changed = (app, files) => new Map([...app, ...Object.entries(files).map(([path, text]) => [path, Buffer.from(text)])]);

// ── a hub that can be stopped, slowed down and updated, and a phone ────────────────

const until = async (what, check, timeout = TIMEOUT) => {
	const end = Date.now() + timeout;
	for (;;) {
		const value = await check();
		if (value) return value;
		if (Date.now() > end) throw new Error(`timed out waiting until ${typeof what === "function" ? what() : what}`);
		await new Promise((r) => setTimeout(r, 50));
	}
};

class Computer {
	static async start(app) {
		const c = new Computer();
		c.port = await freePort();
		c.origin = `http://127.0.0.1:${c.port}`;
		c.dir = mkdtempSync(join(dir, "hub-"));
		await c.serve(app);
		return c;
	}

	/** Starts pi's hub with this app, on the same address and with the same phones, as after `pi update` and a restart. */
	async serve(app) {
		this.stop();
		/** Paths asked for since the start. */
		this.asked = [];
		this.held = [];
		this.holds = () => false;
		/** A status with which a reverse proxy answers for a hub that is gone. */
		this.down = 0;
		this.hub = new Hub({
			config: { port: this.port, enabled: true },
			secret: "s".repeat(43),
			devices: new DeviceStore(this.dir),
			push: new PushStore(this.dir),
			offers: new OfferStore(this.dir),
			machine: { id: "sw-laptop", name: "Laptop" },
			web: app,
		});
		const [answer] = this.hub.server.listeners("request");
		this.hub.server.removeAllListeners("request");
		this.hub.server.on("request", (req, res) => {
			const { pathname } = new URL(req.url, this.origin);
			this.asked.push(pathname);
			if (this.down) res.writeHead(this.down, { "content-type": "text/html" }).end(`<h1>${this.down} from the proxy</h1>`);
			else if (this.holds(pathname)) this.held.push(() => answer(req, res));
			else answer(req, res);
		});
		await this.hub.listen();
	}

	/** Requests for these paths get no answer until `release()`. */
	hold(paths) {
		this.holds = paths;
	}
	release() {
		this.holds = () => false;
		for (const answer of this.held.splice(0)) answer();
	}

	stop() {
		this.hub?.close();
		this.hub = undefined;
	}

	pairingPath() {
		return new URL(this.hub.createPairing().links[0].url).hash;
	}
}

class Handset {
	static async start() {
		const p = new Handset();
		p.browser = await puppeteer.launch({
			executablePath: CHROME,
			headless: true,
			// Chrome refuses to start as root (containers, CI) unless its sandbox is off.
			args: ["--mute-audio", ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])],
		});
		p.page = (await p.browser.pages())[0];
		p.page.setDefaultTimeout(TIMEOUT);
		p.errors = [];
		p.page.on("pageerror", (e) => p.errors.push(e.message));
		p.page.on("console", (m) => m.type() === "error" && p.errors.push(m.text()));
		p.cdp = await p.page.createCDPSession();
		p.workers = new Set();
		p.registrations = new Map();
		p.cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
			for (const r of registrations) p.registrations.set(r.registrationId, r);
		});
		await p.cdp.send("ServiceWorker.enable");
		return p;
	}

	/** Opens the app and waits until its scripts have drawn the page. Builds of pi-mobile call their hooks `PiMobile`. */
	async open(url) {
		await this.page.goto("about:blank");
		await this.page.goto(url, { waitUntil: "domcontentloaded" });
		await this.page.waitForFunction(() => (window.Pilark ?? window.PiMobile) && window.PiVoice);
	}

	/** Until one worker runs the page, with nothing left to install. */
	async settled() {
		await this.page.waitForFunction(async () => {
			const reg = await navigator.serviceWorker.getRegistration();
			return reg?.active?.state === "activated" && !reg.installing && !reg.waiting && navigator.serviceWorker.controller === reg.active;
		});
	}

	paired() {
		return this.page.waitForFunction(() => (window.Pilark ?? window.PiMobile).S.device?.d && !location.hash);
	}

	/** The names of the worker's caches. */
	copies() {
		return this.page.evaluate(() => caches.keys());
	}

	/** The paths in a cache. Only for one that stays: opening a cache the worker has just deleted creates it again. */
	pathsIn(name) {
		return this.page.evaluate(async (name) => (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname).sort(), name);
	}

	cached(path) {
		return this.page.evaluate(async (path) => (await caches.match(path))?.text(), path);
	}

	isNewer() {
		return this.page.evaluate(() => window.PiNewerBuild === "yes");
	}

	text() {
		return this.page.evaluate(() => document.body.innerText);
	}

	/** The running worker, but never one returned before: a replaced worker lingers at the same address and no longer answers. */
	async worker() {
		const target = await this.browser.waitForTarget((t) => t.type() === "service_worker" && t.url().endsWith("/sw.js") && !this.workers.has(t), { timeout: TIMEOUT });
		this.workers.add(target);
		return target.worker();
	}
}

/** What the page names, and what it loads later in any case: what the copy has to hold. */
function neededBy(app) {
	const html = app.get("/index.html").toString();
	const named = [...html.matchAll(/(?:href|src)="(?!https?:)([^"#]+)"|import\("([^"]+)"\)/g)].map((m) => new URL(m[1] ?? m[2], "http://hub/").pathname);
	return [...new Set(["/", ...named])].sort();
}
/** The build's own files, without those the app starts without. */
const shellOf = (app) => [...app.keys()].filter((f) => !["/index.html", "/sw.js", "/qr.js", "/qr.LICENSE", "/highlight.LICENSE", "/mermaid.LICENSE", "/_app/version.json"].includes(f) && !/\/workers\/(chunks\/|mermaid-worker-)/.test(f)).concat("/").sort();

async function oneCopy(phone, app, not = []) {
	let copies = [];
	await until(() => `only this build's copy is left, not ${copies}`, async () => {
		copies = await phone.copies();
		return copies.length === 1 && !not.includes(copies[0]);
	});
	const [name] = copies;
	assert.match(name, /^pi-shell-[0-9a-f]{8}$/);
	assert.deepEqual((await phone.pathsIn(name)).filter((p) => p !== "/_app/version.json"), shellOf(app));
	return name;
}

/** Some code as the highlighter colours it. The page has just loaded, so this starts its worker. */
const coloured = (phone) => phone.page.evaluate(async () => (await window.Pilark.highlight("const a = 1;", "typescript")) ?? "plain");

/** Whether a diagram is drawn. Mermaid isn't in the copy from the start: the worker keeps what was used of it. */
const draws = (phone, code) => phone.page.evaluate(async (c) => !!(await window.Pilark.draw(c)), code);

/** Pilark doesn't read what pi-mobile stored: it starts unpaired, and works after pairing once more. */
async function pairAgain(phone, computer) {
	const keys = () => phone.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("pilark-")));
	assert.ok(await phone.page.evaluate(() => localStorage.getItem("pi-mobile-machines")), "the old pairing is still stored");
	await phone.page.waitForFunction(() => document.querySelector("#empty h2")?.textContent === "Connect to pi" && !window.Pilark.S.device);
	assert.ok(!(await keys()).includes("pilark-machines"));
	await phone.open(`${computer.origin}/${computer.pairingPath()}`);
	await phone.paired();
	await phone.page.waitForFunction(() => window.Pilark.S.online);
	assert.ok((await keys()).includes("pilark-machines"));
}

// ── scenarios: each has its own computer and its own browser profile ──────────────

const scenarios = {
	/** Install, then a stopped computer. The API never goes through the worker. */
	async offline({ build }, computer, phone) {
		await computer.serve(build);
		await phone.open(`${computer.origin}/${computer.pairingPath()}`);
		await phone.paired();
		await phone.settled();
		await oneCopy(phone, build);
		assert.match(await coloured(phone), /hljs-keyword/, "the highlighter's worker runs under the hub's content security policy");
		for (const f of neededBy(build)) assert.ok(shellOf(build).includes(f), `${f}, which the page names, is in the copy`);

		// A second visit goes through the worker: every file, and no call to the API.
		const through = new Map();
		const seen = (r) => through.set(new URL(r.url()).pathname, r.fromServiceWorker());
		phone.page.on("response", seen);
		await phone.open(`${computer.origin}/`);
		await until("the app has called the API", () => through.has("/api/stream") && through.has("/api/rpc"));
		phone.page.off("response", seen);
		assert.equal(through.get("/"), true);
		for (const [path, worker] of through) if (path !== "/sw.js") assert.equal(worker, !path.startsWith("/api/"), `${path} ${worker ? "came" : "didn't come"} from the worker`);
		await oneCopy(phone, build); // nothing from the API is in it
		assert.ok(await draws(phone, "graph LR\n  A --> B"), "the diagrams' worker runs under the hub's content security policy");
		assert.deepEqual(await phone.page.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith("pilark-"))), [], "what the app stores has its name");
		assert.deepEqual(phone.errors, []);

		computer.stop();
		await phone.open(`${computer.origin}/?agent=whatever`);
		await phone.page.waitForFunction(() => !document.querySelector("#banner").hidden && /Reconnecting/.test(document.querySelector("#banner").innerText));
		assert.deepEqual(phone.errors.filter((e) => !/ERR_CONNECTION_REFUSED/.test(e)), []);
		assert.match(await coloured(phone), /hljs-keyword/, "the highlighter's worker starts offline");
		assert.deepEqual([await draws(phone, "graph LR\n  A --> C"), await draws(phone, "pie\n  \"a\" : 1")], [true, false], "offline, the types of diagrams that were used");
		// Even an address under /api/ that would answer with a file isn't in the copy.
		assert.equal(await phone.page.evaluate(() => fetch("/api/stream").then(() => "answered", () => "failed")), "failed");

		// And it comes back by itself.
		await computer.serve(build);
		await phone.page.waitForFunction(() => window.Pilark.S.online && document.querySelector("#banner").hidden);
		assert.ok(await draws(phone, "pie\n  \"a\" : 1"), "a diagram whose type didn't load is drawn then");
	},

	/** A computer that is there but doesn't answer in time, and a copy that follows the network. */
	async slow({ build, newer }, computer, phone) {
		await computer.serve(build);
		await phone.open(`${computer.origin}/${computer.pairingPath()}`);
		await phone.paired();
		await phone.settled();
		const name = await oneCopy(phone, build);

		// Every request hangs, so whatever shows is the copy.
		computer.hold(() => true);
		const start = Date.now();
		await phone.page.goto("about:blank");
		await phone.page.goto(`${computer.origin}/?accept=x`, { waitUntil: "domcontentloaded" });
		const waited = Date.now() - start;
		await phone.page.waitForFunction(() => window.Pilark && window.PiVoice);
		assert.ok(computer.held.length > 0, "the hub was asked");
		assert.ok(waited >= PATIENCE - 50, `the network gets ${PATIENCE} ms first (the copy came after ${waited} ms)`);
		computer.release();

		// Page requests share one copy, whatever their query, and an answer refreshes it.
		const page = build.get("/index.html").toString().replace("</head>", "<!-- refreshed --></head>");
		await computer.serve(changed(build, { "/index.html": page, "/icon.svg": "<svg/>" }));
		await phone.open(`${computer.origin}/?agent=y`);
		await phone.page.evaluate(() => fetch("icon.svg"));
		await until("the copies are refreshed", async () => (await phone.cached("/")).includes("<!-- refreshed -->") && (await phone.cached("/icon.svg")) === "<svg/>");
		assert.equal(await oneCopy(phone, build), name);

		// A new build's page that arrives after the copy was shown, from a computer that is then gone:
		// the copy must not keep a page whose script it doesn't have.
		await computer.serve(newer);
		computer.hold((path) => !path.startsWith("/api/"));
		await phone.open(`${computer.origin}/`);
		assert.equal(await phone.isNewer(), false);
		computer.hold((path) => path === "/sw.js");
		const late = phone.page.waitForFunction(() => fetch("manifest.json").then(() => true)); // a round trip through worker and hub
		for (const answer of computer.held.splice(0)) answer();
		await late;
		computer.stop();
		await phone.open(`${computer.origin}/`);
		assert.equal(await phone.isNewer(), false);
	},

	/** A new build on a computer that answers. */
	async update({ build, newer }, computer, phone) {
		await computer.serve(build);
		await phone.open(`${computer.origin}/${computer.pairingPath()}`);
		await phone.paired();
		await phone.settled();
		const before = await oneCopy(phone, build);

		await computer.serve(newer);
		await phone.open(`${computer.origin}/`);
		assert.equal(await phone.isNewer(), true, "the first opening shows the new version");
		await oneCopy(phone, newer, [before]);
		await phone.settled();
		assert.deepEqual(phone.errors, []);

		computer.stop();
		await phone.open(`${computer.origin}/`);
		assert.equal(await phone.isNewer(), true, "so does the next one, offline");
	},

	/** An update that loses one file on the way: the copy that works stays until a later try brings all of them. */
	async lossy({ build, newer }, computer, phone) {
		await computer.serve(build);
		await phone.open(`${computer.origin}/${computer.pairingPath()}`);
		await phone.paired();
		await phone.settled();
		const before = await oneCopy(phone, build);

		const lossy = new Map(newer);
		lossy.delete("/icon-512.png");
		await computer.serve(lossy);
		await phone.open(`${computer.origin}/`);
		await until("the new worker has asked for the lost file", () => computer.asked.includes("/icon-512.png"));
		await phone.settled();
		computer.stop();
		await phone.open(`${computer.origin}/`);
		assert.ok((await phone.copies()).includes(before), "the old copy is still there");

		await computer.serve(newer);
		await phone.open(`${computer.origin}/`);
		await oneCopy(phone, newer, [before]);
		await phone.settled();
		computer.stop();
		await phone.open(`${computer.origin}/`);
		assert.equal(await phone.isNewer(), true, "the next try brought the whole new version");
	},

	/** A reverse proxy that answers while the hub behind it is gone. */
	async proxy({ build }, computer, phone) {
		await computer.serve(build);
		await phone.open(`${computer.origin}/${computer.pairingPath()}`);
		await phone.paired();
		await phone.settled();
		await oneCopy(phone, build);
		for (const status of [502, 504]) {
			computer.down = status;
			await phone.open(`${computer.origin}/`);
			await phone.page.waitForFunction(() => !document.querySelector("#banner").hidden && /Reconnecting/.test(document.querySelector("#banner").innerText));
		}
		computer.down = 0;
		await phone.page.waitForFunction(() => window.Pilark.S.online && document.querySelector("#banner").hidden);

		// The hub itself answers 503 when its app isn't built, and says how to build it.
		await computer.serve(new Map());
		await phone.page.goto(`${computer.origin}/`, { waitUntil: "domcontentloaded" });
		assert.match(await phone.text(), /npm run build/);
	},

	/** A phone that still has the app and the worker from before SvelteKit, when it was pi-mobile. */
	async old({ old, build }, computer, phone) {
		await computer.serve(old);
		await phone.open(`${computer.origin}/${computer.pairingPath()}`);
		await phone.paired();
		await phone.settled();
		assert.deepEqual(await phone.copies(), ["pi-shell-v6"]);
		const registration = () =>
			phone.page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((r) => ({ scope: r.scope, script: r.active?.scriptURL })));
		const before = await registration();
		const ids = [...phone.registrations.keys()];
		assert.equal(ids.length, 1);

		await computer.serve(build);
		await phone.open(`${computer.origin}/`);
		assert.ok(await phone.page.$("link[rel=modulepreload]"), "the first opening shows the new app");
		await oneCopy(phone, build, ["pi-shell-v6"]);
		await phone.settled();
		assert.deepEqual(await registration(), before);
		assert.deepEqual(before, [{ scope: `${computer.origin}/`, script: `${computer.origin}/sw.js` }]);
		assert.deepEqual([...phone.registrations.keys()], ids, "the browser kept the registration, which holds the push subscription");
		await pairAgain(phone, computer);
		assert.deepEqual(phone.errors, []);

		computer.stop();
		await phone.open(`${computer.origin}/`);
		assert.ok(await phone.page.$("link[rel=modulepreload]"));
	},

	/** Notifications and their clicks, compared with what the old worker does. */
	async push({ old, build }, computer, phone) {
		await phone.browser.defaultBrowserContext().overridePermissions(computer.origin, ["notifications"]);
		await computer.serve(old);
		await phone.open(`${computer.origin}/${computer.pairingPath()}`);
		await phone.settled();
		const before = await notifications(phone, computer);
		await computer.serve(build);
		await phone.open(`${computer.origin}/`);
		await oneCopy(phone, build, ["pi-shell-v6"]);
		await phone.settled();
		await pairAgain(phone, computer);
		const after = await notifications(phone, computer);
		assert.deepEqual(after, before);

		// The old worker's answers, spelled out.
		assert.deepEqual(after.shown.map((n) => [n.title, n.body, n.tag, n.actions.map((a) => a.action)]), [
			["api", "Done again", "pi-m1-a1", []],
			["api", "Done", "pi-m2-a1", []],
			["Box", "wants to be added", "pi-m1-offer-o1", ["add"]],
			["pi", "", "pi-hub-hub", []],
		]);
		assert.deepEqual(after.clicks, {
			session: { posted: [{ type: "open", agent: "a1" }], did: ["focus"], left: 3 },
			add: { posted: [{ type: "accept", offer: "o1" }], did: ["focus"], left: 2 },
			plain: { posted: [], did: ["focus"], left: 1 },
			"session, no window": { did: ["open /?agent=a1"] },
			"add, no window": { did: ["open /?accept=o1"] },
			"offer itself, no window": { did: ["open /"] },
		});
	},
};

/** Delivers push messages, then clicks them with a window open and without. */
async function notifications(phone, computer) {
	const { page, cdp } = phone;
	const [registrationId] = phone.registrations.keys();
	const worker = await phone.worker();
	// Asking Chrome which notifications show while it is showing another can lose that one, so the worker says when it's done.
	await worker.evaluate(() => {
		self.shown = 0;
		const show = ServiceWorkerRegistration.prototype.showNotification;
		ServiceWorkerRegistration.prototype.showNotification = async function (...args) {
			await show.apply(this, args);
			self.shown++;
		};
	});
	let sent = 0;
	const deliver = async (data) => {
		await cdp.send("ServiceWorker.deliverPushMessage", { origin: computer.origin, registrationId, data });
		sent++;
		await until("the worker has shown the notification", async () => (await worker.evaluate(() => self.shown)) === sent);
	};
	const count = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).length);
	const session = { title: "api", body: "Done", machine: "m1", agent: "a1" };
	const offer = { kind: "add", title: "Box", body: "wants to be added", machine: "m1", offer: "o1" };
	await deliver(JSON.stringify(session));
	// The same session on another computer is another notification; the same one again replaces the first.
	await deliver(JSON.stringify({ ...session, machine: "m2" }));
	await deliver(JSON.stringify({ ...session, body: "Done again" }));
	await deliver(JSON.stringify(offer));
	await deliver("not JSON");
	const shown = await page.evaluate(async () =>
		(await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({
			title: n.title,
			body: n.body,
			tag: n.tag,
			renotify: n.renotify,
			icon: new URL(n.icon).pathname,
			actions: n.actions.map(({ action, title }) => ({ action, title })),
			data: n.data,
		})),
	);
	const order = ["pi-m1-a1", "pi-m2-a1", "pi-m1-offer-o1", "pi-hub-hub"];
	shown.sort((a, b) => order.indexOf(a.tag) - order.indexOf(b.tag));

	await page.evaluate(() => {
		window.posted = [];
		navigator.serviceWorker.addEventListener("message", (e) => window.posted.push(e.data));
	});
	const click = (tag, action, windows = true) =>
		worker.evaluate(
			async (tag, action, windows) => {
				const did = [];
				WindowClient.prototype.focus = async function () {
					did.push("focus");
					return this;
				};
				self.clients.openWindow = async (url) => void did.push(`open ${url.replace(self.location.origin, "")}`);
				if (windows) delete self.clients.matchAll;
				else self.clients.matchAll = async () => [];
				const [notification] = await self.registration.getNotifications({ tag });
				let done;
				const event = new NotificationEvent("notificationclick", { notification, action });
				event.waitUntil = (p) => (done = p);
				self.dispatchEvent(event);
				await done;
				return did;
			},
			tag,
			action,
			windows,
		);
	const clicks = {};
	const inWindow = async (name, tag, action, posts, left) => {
		await page.evaluate(() => void (window.posted.length = 0));
		const did = await click(tag, action);
		await until("the page has the message and the notification is gone", async () => (await count()) === left && (await page.evaluate(() => window.posted.length)) >= posts);
		clicks[name] = { posted: await page.evaluate(() => window.posted), did, left };
	};
	const closed = async (name, message, tag, action) => {
		await deliver(JSON.stringify(message));
		clicks[name] = { did: await click(tag, action, false) };
		await until("the notification is gone", async () => (await count()) === 1);
	};
	await inWindow("session", "pi-m1-a1", "", 1, 3);
	await inWindow("add", "pi-m1-offer-o1", "add", 1, 2);
	await inWindow("plain", "pi-hub-hub", "", 0, 1);
	await closed("session, no window", session, "pi-m1-a1", "");
	await closed("add, no window", offer, "pi-m1-offer-o1", "add");
	await closed("offer itself, no window", offer, "pi-m1-offer-o1", "");
	await page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).forEach((n) => n.close()));
	await until("no notification is left", async () => (await count()) === 0);
	return { shown, clicks };
}

// ── run ──────────────────────────────────────────────────────────────────────────

const names = opt.only?.split(",") ?? Object.keys(scenarios);
for (const n of names) if (!scenarios[n]) throw new Error(`no scenario ${n}: ${Object.keys(scenarios).join(", ")}`);
const started = Date.now();
let failed = 0;
try {
	const build = snapshotWeb();
	if (!build.has("/index.html")) throw new Error("no built app: run `npm run build`");
	const apps = { build, old: oldApp(), newer: await newerBuild() };
	assert.notDeepEqual(neededBy(apps.newer), neededBy(build), "the two builds name different files");
	const queue = [...names];
	const lane = async () => {
		for (let name; (name = queue.shift()); ) {
			const from = Date.now();
			const computer = await Computer.start(apps.build);
			let phone;
			try {
				phone = await Handset.start();
				let timer;
				const late = new Promise((_, reject) => (timer = setTimeout(() => reject(new Error("took more than 90 s")), 90_000)));
				await Promise.race([scenarios[name](apps, computer, phone), late]).finally(() => clearTimeout(timer));
				console.log(`ok   ${name} (${((Date.now() - from) / 1000).toFixed(1)} s)`);
			} catch (e) {
				failed++;
				console.log(`FAIL ${name}: ${e.stack}\n  page errors: ${JSON.stringify(phone?.errors ?? [])}\n  on screen: ${JSON.stringify(await phone?.text().catch(() => ""))}`);
			} finally {
				await phone?.browser.close();
				computer.stop();
			}
		}
	};
	await Promise.all(Array.from({ length: PARALLEL }, lane));
} finally {
	rmSync(dir, { recursive: true, force: true });
}
console.log(`${names.length - failed} of ${names.length} passed in ${((Date.now() - started) / 1000).toFixed(1)} s`);
process.exit(failed ? 1 : 0);
