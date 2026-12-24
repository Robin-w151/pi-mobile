// Lock-screen notifications, and a copy of the app so it opens while the computer that serves it
// sleeps (your other computers still answer). Payloads arrive encrypted to this browser (RFC 8291).
"use strict";

/** @typedef {{ url: string, revision: string | null }[]} Files */

const worker = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self));
/** Every file the app needs to start, as the build found them (`buildSW` in vite.config.js): `./` is the page. */
const FILES = /** @type {{ __WB_MANIFEST: Files }} */ (/** @type {unknown} */ (self)).__WB_MANIFEST;
// One copy per build, named after its files, so activating a new worker removes the older ones.
const SHELL = `pi-shell-${hash(JSON.stringify(FILES))}`;

/**
 * FNV-1a: short, and only has to tell one build from another.
 * @param {string} text
 */
function hash(text) {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
	return (h >>> 0).toString(16).padStart(8, "0");
}

worker.addEventListener("install", (e) => {
	e.waitUntil(
		caches
			.open(SHELL)
			.then((c) => c.addAll(FILES.map((f) => f.url)))
			.catch((err) => {
				// A file got lost on the way. With a worker already there, give up: it keeps its complete copy,
				// which taking over would delete, and the browser tries again. A first worker still brings notifications.
				if (worker.registration.active) throw err;
			})
			.then(() => worker.skipWaiting()),
	);
});
worker.addEventListener("activate", (e) =>
	e.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((k) => k.startsWith("pi-shell-") && k !== SHELL).map((k) => caches.delete(k))))
			.then(() => worker.clients.claim()),
	),
);

/**
 * Keeps an answer in the copy. A page only once the script and stylesheet it names are there too: a new
 * build's page without them would be blank when opened offline, and its own worker brings a full copy anyway.
 * @param {Cache} cache
 * @param {RequestInfo} key
 * @param {Response} res
 */
async function keep(cache, key, res) {
	if (key === "./") {
		const named = [...(await res.clone().text()).matchAll(/"\.\/(_app\/[^"]+)"/g)].map((m) => m[1]);
		const here = await Promise.all(named.map((file) => cache.match(file)));
		if (!named.length || !here.every(Boolean)) return;
	}
	await cache.put(key, res);
}

// The app's own files: the network when it answers quickly, else the copy (refreshed whenever the
// network does answer). The API always goes to the network; it is sealed and never cached.
worker.addEventListener("fetch", (event) => {
	const req = event.request;
	const url = new URL(req.url);
	if (req.method !== "GET" || url.origin !== worker.location.origin || url.pathname.includes("/api/")) return;
	event.respondWith(
		(async () => {
			const cache = await caches.open(SHELL);
			const key = req.mode === "navigate" ? "./" : req;
			const cached = await cache.match(key, { ignoreSearch: req.mode === "navigate" });
			const network = fetch(req)
				.then((res) => {
					if (res.ok) keep(cache, key, res.clone()).catch(() => {});
					return res;
				})
				.catch(() => undefined);
			if (!cached) return (await network) || Response.error();
			// A sleeping computer over Tailscale can take long to fail; don't wait for it.
			const quick = await Promise.race([network, new Promise((r) => setTimeout(r, 2500))]);
			// So does a reverse proxy in front of a hub that is gone. Not 503: the hub's own "the app isn't built".
			return quick && ![502, 504].includes(quick.status) ? quick : cached;
		})(),
	);
});

worker.addEventListener("push", (event) => {
	/** @type {Partial<Record<"kind" | "title" | "body" | "machine" | "agent" | "offer", string>>} */
	let data = {};
	try {
		data = event.data ? event.data.json() : {};
	} catch {}
	const offer = data.kind === "add" ? data.offer : undefined;
	/** @type {NotificationOptions & { renotify: boolean, actions: { action: string, title: string }[] }} */
	const options = {
		body: data.body || "",
		// One notification per session (per computer): a newer one replaces the older.
		tag: `pi-${data.machine || "hub"}-${data.agent || (data.offer ? `offer-${data.offer}` : "hub")}`,
		renotify: true,
		icon: "icon-192.png",
		// Android shows the button; iPhone shows none and a tap opens the app's Add sheet.
		actions: offer ? [{ action: "add", title: "Add" }] : [],
		data: { agent: data.agent, offer },
	};
	event.waitUntil(worker.registration.showNotification(data.title || "pi", options));
});

worker.addEventListener("notificationclick", (event) => {
	event.notification.close();
	const { agent, offer } = event.notification.data || {};
	// "Add" can't add here: the machine list lives in the page's storage. The page adds it, no second tap.
	const accept = event.action === "add" && offer ? offer : undefined;
	const query = accept ? `?accept=${encodeURIComponent(accept)}` : agent ? `?agent=${encodeURIComponent(agent)}` : "";
	const url = new URL(`./${query}`, worker.registration.scope).href;
	event.waitUntil(
		(async () => {
			const wins = await worker.clients.matchAll({ type: "window", includeUncontrolled: true });
			for (const w of wins) {
				if (accept) w.postMessage({ type: "accept", offer: accept });
				else if (agent) w.postMessage({ type: "open", agent });
				return w.focus();
			}
			return worker.clients.openWindow(url);
		})(),
	);
});
