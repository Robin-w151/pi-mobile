// pi mobile — phone client. Every API payload is sealed with NaCl secretbox under a per-device key
// that arrived in the pairing QR's URL fragment (never sent to any server in clear).
import { awayLine } from "../lib/connection/away.ts";
import { b64u, open, seal, unb64u } from "../lib/connection/crypto.ts";
import { pushSupported } from "../lib/notifications/notifications.svelte.ts";
import { openSessions } from "../lib/sessions/list/open.ts";
import { dotState, statusLine as statusOf } from "../lib/sessions/status.ts";
import { chat } from "../lib/shared/markdown/md.ts";
import { scrollable } from "../lib/shared/markdown/scrollable.ts";
import { store } from "../lib/shared/storage.ts";
import OldSheet from "./OldSheet.svelte";
import { S, stores } from "./state.svelte.ts";

(() => {
	const $ = (id) => document.getElementById(id);
	const DEVICE_KEY = "pi-mobile-device";

	// ── state ──────────────────────────────────────────────────────────────────────
	// Shared with Svelte: the stores hold it. `S` reads them under the names used here (state.svelte.ts).
	const { sheets, connection, sessions, transcript, notifications, composer } = stores;
	const toast = stores.toasts.show;
	const { call, rpc, speechCall, machineName, reachable } = connection;
	const { loadCurrent, openAgent } = transcript;
	const several = () => connection.several;

	// ── pairing ────────────────────────────────────────────────────────────────────
	function deviceName() {
		const ua = navigator.userAgent;
		const kind = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Browser";
		const browser = /CriOS|Chrome/.test(ua) ? "Chrome" : /FxiOS|Firefox/.test(ua) ? "Firefox" : /Safari/.test(ua) ? "Safari" : "";
		return browser ? `${kind} · ${browser}` : kind;
	}

	async function pairFromHash() {
		const m = /[#&]p=([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)/.exec(location.hash);
		if (!m) return false;
		history.replaceState(null, "", location.pathname + location.search);
		transcript.setEmpty({ kind: "pairing" });
		const key = unb64u(m[2]);
		try {
			const res = await fetch("api/pair", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ p: m[1], b: seal(key, { t: Date.now(), name: deviceName() }) }),
			});
			const body = await res.json();
			if (!res.ok || !body.b) throw new Error(body.error || `HTTP ${res.status}`);
			const out = open(key, body.b);
			const old = connection.primary();
			if (old) connection.remove(old.id);
			connection.add({ d: out.d, k: out.k, machine: out.machine?.id, name: out.host, primary: true });
			toast(`Paired with ${out.host}`);
			return true;
		} catch (e) {
			if (S.device) {
				toast(`Pairing failed: ${e.message}`, "error");
				return true;
			}
			// A used or expired code (often one Safari already took): offer to pair here with a fresh one.
			unpaired(`Pairing failed: ${e.message}`);
			return "failed";
		}
	}

	function unpaired(reason) {
		connection.stop();
		for (const m of connection.machines) connection.remove(m.id);
		// The app can pair again without a reload (Connect to pi): nothing of this pairing may linger.
		transcript.clear();
		store.set(DEVICE_KEY, null);
		transcript.setEmpty({ kind: "unpaired", reason });
	}

	/** Starts the connections to this phone's computers (at launch, and right after the first pairing). */
	function connect() {
		transcript.setEmpty({ kind: "connecting" });
		sessions.restore();
		connection.start();
	}

	// ── machines and their events ──────────────────────────────────────────────────
	// Mobile browsers silently freeze sockets in the background; the hubs ping every 15 s.
	setInterval(() => connection.watch(), 5000);
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "visible") connection.watch(true);
	});

	connection.listen({
		event: (id, ev) => {
			if (ev.type === "machine_offer") offerMachine(id, ev.offer);
			else if (ev.type === "machine_removed") machineRemovedElsewhere(id, ev.offer);
		},
		state: machineStateChanged,
		revoked: machineRevoked,
	});
	transcript.listen({
		event: (ev) => window.PiVoice?.onEvent(ev),
		synced: (id, hub) => {
			// Every machine notifies on its own: give one that doesn't know this phone's subscription.
			const { push } = notifications;
			if (push.on && (!hub.pushOn || hub.pushKey !== push.key)) shareSubscription(id);
		},
	});

	const wasOffline = new Set();
	function machineStateChanged(id) {
		// Voice mode says it once when the computer it's following goes away, and when it's back.
		const st = connection.state(id);
		const name = connection.get(id)?.name || "The computer";
		if (st === "offline" && !wasOffline.has(id)) {
			wasOffline.add(id);
			window.PiVoice?.onMachine?.(id, name, false);
		} else if (st === "online" && wasOffline.delete(id)) window.PiVoice?.onMachine?.(id, name, true);
	}

	function machineRevoked(id, reason) {
		const m = connection.get(id);
		if (!m) return;
		for (const a of connection.remove(id)) sessions.remove(a);
		if (!connection.machines.length) return unpaired(reason);
		toast(`${m.name || "A computer"} removed this phone`, "warning");
		transcript.leaveMissing();
	}

	composer.setHooks({
		draft: () => ({ open: !!window.PiDraft?.open(), ready: !!window.PiDraft?.canSend() }),
		sendDraft: () => window.PiDraft.send(),
		stopDictation: () => window.PiVoice?.stopDictation?.(),
		sending(on) {
			$("micBtn").disabled = on;
			window.PiDraft?.sending?.(on);
		},
	});

	// ── rendering ──────────────────────────────────────────────────────────────────
	function el(tag, cls, text) {
		const e = document.createElement(tag);
		if (cls) e.className = cls;
		if (text !== undefined) e.textContent = text;
		return e;
	}
	/** An icon from the sprite in index.html. */
	function icon(name, cls = "") {
		const NS = "http://www.w3.org/2000/svg";
		const s = document.createElementNS(NS, "svg");
		s.setAttribute("class", `i ${cls}`.trim());
		s.setAttribute("aria-hidden", "true");
		const u = document.createElementNS(NS, "use");
		u.setAttribute("href", `#i-${name}`);
		s.appendChild(u);
		return s;
	}
	// Markdown is rendered by lib/shared/markdown/md.ts, which escapes everything first.
	/** A chat message's Markdown as an element, for old code (Markdown.svelte is the same). */
	function mdNode(text) {
		const div = el("div", "md");
		div.innerHTML = scrollable(chat(String(text || "")));
		return div;
	}

	// ── sessions, in words ──────────────────────────────────────────────────
	/** A session's name, with its computer when there are several ("api on hetzner-box"). */
	function sessionLabel(agent) {
		const name = agentName(agent);
		return several() && machineName(agent) ? `${name} on ${machineName(agent)}` : name;
	}

	function agentName(agent) {
		return S.agents.get(agent)?.name || "pi";
	}

	/** A session's status line, as everywhere (lib/sessions/status.ts). */
	const statusLine = (info) => statusOf(info, S.prompts.get(info.agent)?.values().next().value);

	/** Whether voice mode can talk with this session: its computer's voice config may turn it off. */
	function voiceMode(agent) {
		return !S.voiceOff.has(connection.machineOf(agent));
	}

	// ── sheets ─────────────────────────────────────────────────────────────────────
	// Drawn by lib/shared/sheet/Sheet.svelte. The sheets below build their content by hand in an element of it.
	const closeSheet = sheets.close;
	/**
	 * Opens a sheet that `build` fills (`SheetOptions` in sheet.svelte.ts). After an `await`, close the one this
	 * returns and not whichever is open by then.
	 */
	const openSheet = (build, options) => sheets.open(OldSheet, { build }, options);

	function group(parent) {
		const g = el("div", "group");
		parent.appendChild(g);
		return g;
	}
	function section(parent, text, count) {
		const s = el("div", "section", text);
		if (count) s.appendChild(el("span", "count", `· ${count}`));
		parent.appendChild(s);
	}
	/** A list row: leading icon, title, optional subtitle, trailing element. */
	function row(g, { lead, title, sub, extra, trail, cls = "", onclick, label }) {
		const r = el("button", `row ${cls}`.trim());
		if (lead) r.appendChild(typeof lead === "string" ? icon(lead) : lead);
		const t = el("span", "grow");
		t.appendChild(el("span", "title", title));
		if (sub) t.appendChild(el("span", "sub", sub));
		if (extra) t.appendChild(extra);
		r.appendChild(t);
		if (trail) r.appendChild(trail);
		if (label) r.setAttribute("aria-label", label);
		r.onclick = onclick;
		g.appendChild(r);
		return r;
	}

	// ── lock-screen notifications ─────────────────────────────────────────────────
	async function setPush(on) {
		closeSheet();
		try {
			const reg = await navigator.serviceWorker.register("sw.js");
			await navigator.serviceWorker.ready;
			let sub = await reg.pushManager.getSubscription();
			if (on) {
				if ((await Notification.requestPermission()) !== "granted") throw new Error("notifications are blocked for this site");
				sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(notifications.push.key) });
				notifications.setPush({ key: b64u(new Uint8Array(sub.options.applicationServerKey)), fromSub: true });
				const ok = await Promise.all(connection.machines.map((m) => shareSubscription(m.id, sub)));
				// Never "on" with nothing registered: say which computer refused and why.
				if (!ok.some(Boolean)) {
					await sub.unsubscribe().catch(() => {});
					notifications.setPush({ on: false });
					const why = connection.machines.map((m) => `${m.name || "your computer"}: ${m.state !== "online" ? "not reachable" : notifications.notifyWhy.get(m.id) || "no answer"}`);
					throw new Error(`no computer accepted this phone (${why.join("; ")}). Try again when it is online.`);
				}
				notifications.setPush({ on: true });
				const missed = ok.filter((x) => !x).length;
				toast(missed ? `Notifications on (${missed} computer${missed === 1 ? "" : "s"} not yet: see the menu)` : "Notifications on");
			} else {
				await Promise.all(connection.machines.map((m) => connection.rpcOn(m.id, "push", { subscription: null }).catch(() => {})));
				await sub?.unsubscribe();
				notifications.setPush({ on: false });
				for (const m of connection.machines) notifications.setNotifies(m.id, false);
				toast("Notifications off");
			}
		} catch (e) {
			toast(`Notifications: ${e.message}`, "error");
		}
	}

	/**
	 * Every machine sends its own notifications to this phone's one subscription, signing with the
	 * same key. A machine with a different key gets it from one that has the right one.
	 */
	async function shareSubscription(id, sub) {
		try {
			sub ||= await (await navigator.serviceWorker.ready).pushManager.getSubscription();
			if (!sub) return false;
			const hub = await connection.rpcOn(id, "push", { subscription: sub.toJSON() });
			if (hub?.pushKey && notifications.push.key && hub.pushKey !== notifications.push.key) {
				const source = connection.machines.find((m) => m.id !== id && m.state === "online" && notifications.pushKeys.get(m.id) === notifications.push.key);
				if (!source) {
					notifications.setNotifies(id, false, "it signs notifications with another key; turn notifications off and on again");
					return false;
				}
				const vapid = await connection.rpcOn(source.id, "vapid", {});
				await connection.rpcOn(id, "push", { subscription: sub.toJSON(), vapid });
			}
			notifications.setKey(id, notifications.push.key);
			notifications.setNotifies(id, true);
			return true;
		} catch (e) {
			notifications.setNotifies(id, false, e.message || "it refused the subscription");
			return false;
		}
	}

	/** Moves every machine to a new signing key, so a removed one can no longer notify this phone. */
	async function rotatePushKey() {
		if (!pushSupported() || !notifications.push.on) return;
		try {
			const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
			const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
			const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
			const vapid = { publicKey: b64u(raw), privateKey: jwk.d };
			const reg = await navigator.serviceWorker.ready;
			await (await reg.pushManager.getSubscription())?.unsubscribe();
			const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
			notifications.setPush({ key: vapid.publicKey, fromSub: true });
			await Promise.all(
				connection.machines.map((m) =>
					connection.rpcOn(m.id, "push", { subscription: sub.toJSON(), vapid })
						.then(() => notifications.setKey(m.id, vapid.publicKey))
						.catch(() => {}),
				),
			);
		} catch {}
	}

	// ── computers ──────────────────────────────────────────────────────────────────
	function forgetMachine(id) {
		for (const a of connection.remove(id)) sessions.remove(a);
		if (!connection.machines.length) return unpaired("You removed every computer");
		transcript.leaveMissing();
		void rotatePushKey();
	}

	/** One computer: where it is, how it's doing, and Remove. */
	function machineSheet(id) {
		const m = connection.machines.find((x) => x.id === id);
		if (!m) return;
		const sessions = connection.agentsOf(id).map((a) => S.agents.get(a)).filter(Boolean);
		openSheet(
			(body) => {
				if (sessions.length) {
					section(body, "Sessions", sessions.length);
					const g = group(body);
					for (const a of sessions)
						row(g, {
							lead: el("span", `lead dot ${dotState(a)}`),
							title: a.name,
							sub: statusLine(a).text,
							trail: icon("chev-right", "trail"),
							onclick: () => {
								closeSheet();
								openAgent(a.agent);
							},
						});
				}
				body.appendChild(el("div", "linkbox", m.primary ? location.origin : m.origin));
				if (m.primary) body.appendChild(el("p", "note", "This computer serves the app on this phone. To stop using it, unpair this device from the menu."));
				else {
					const b = el("button", "btn");
					b.append(icon("logout"), "Remove from this phone");
					b.style.color = "var(--err)";
					b.onclick = async () => {
						if (!confirm(`Remove ${m.name}? Its sessions leave your list and it can't reach this phone any more.`)) return;
						closeSheet();
						await connection.rpcOn(id, "revoke", { ids: [m.d] }).catch(() => {});
						forgetMachine(id);
						toast(`${m.name} removed`);
					};
					body.appendChild(b);
				}
			},
			{ title: m.name || "Computer", subtitle: m.state === "online" ? "Online" : awayLine(m) },
		);
	}

	/** A computer offered by another of yours (`/remote add`): the phone decides. */
	function offerMachine(fromId, offer) {
		if (!offer?.id || S.offers.some((o) => o.offer.id === offer.id)) return;
		S.offers.push({ fromId, offer });
		if (S.offers.length === 1) showOffer();
	}
	/** "Add" on the offer's notification (Android): that tap was the consent, so add without asking again. */
	function acceptOffer(id) {
		S.accepted = id;
		if (S.offers[0]?.offer.id === id) showOffer(); // its sheet is open: finish it; otherwise it adds on its turn
	}
	/** The sheet of the offer shown now. */
	let offerSheet = null;
	function showOffer() {
		const next = S.offers[0];
		if (!next) return;
		const { fromId, offer } = next;
		const done = () => {
			connection.rpcOn(fromId, "offerDone", { id: offer.id }).catch(() => {});
			S.offers.shift();
			offerSheet?.close();
			if (S.offers.length) setTimeout(showOffer, 300);
		};
		const add = () => {
			connection.add({ machine: offer.machine.id, name: offer.machine.name, origin: offer.origin, d: offer.d, k: offer.k });
			toast(`${offer.machine.name} added`);
			done();
		};
		if (S.accepted === offer.id) {
			S.accepted = undefined;
			return add();
		}
		let host = offer.origin;
		try {
			host = new URL(offer.origin).host;
		} catch {}
		offerSheet = openSheet(
			(body) => {
				body.appendChild(el("p", "note", `Its pi sessions join your list, next to the others. ${offer.from ? `You asked for this on ${offer.from}.` : ""}`.trim()));
				body.appendChild(el("div", "linkbox", host));
				const yes = el("button", "btn primary", "Add");
				yes.onclick = add;
				const no = el("button", "btn", "Not now");
				no.onclick = async () => {
					// Leave nothing behind there: this phone's key on that computer is revoked.
					await connection.rpcTo({ origin: offer.origin, d: offer.d, k: offer.k }, "revoke", { ids: [offer.d] }).catch(() => {});
					done();
				};
				body.append(yes, no);
			},
			{ title: `Add ${offer.machine.name}?`, subtitle: offer.from ? `From ${offer.from}` : undefined, unprompted: true },
		);
	}

	/** Another of your computers says this one was removed (`/remote remove`). */
	async function machineRemovedElsewhere(fromId, offer) {
		const m = connection.byMachine(offer?.machine?.id);
		if (m && !m.primary) {
			await connection.rpcOn(m.id, "revoke", { ids: [m.d] }).catch(() => {});
			forgetMachine(m.id);
			toast(`${m.name} removed`);
		}
		connection.rpcOn(fromId, "offerDone", { id: offer.id }).catch(() => {});
	}

	/**
	 * Pairs this app with the computer that serves it (while unpaired), or adds another computer, by a
	 * pairing link from `/remote pair` there. `link` comes from a scan: it is filled in and used at once,
	 * exactly as if pasted.
	 */
	function addComputerSheet(link) {
		const first = !S.device;
		const sheet = openSheet(
			(body) => {
				body.appendChild(
					el(
						"p",
						"note",
						first
							? "Run /remote pair in pi on your computer, then scan its QR code here or paste its link. Safari and the Home Screen app pair separately, so use a fresh code."
							: "Easiest: in pi on a computer this phone already uses, run /remote add <host>. Otherwise run /remote pair on the new computer and scan its code or paste its link here.",
					),
				);
				if (canScan()) {
					const scan = el("button", "btn");
					scan.append(icon("qr"), "Scan QR code");
					scan.onclick = scanSheet;
					body.appendChild(scan);
				}
				const input = el("input");
				input.type = "url";
				input.placeholder = "https://….ts.net/#p=…";
				input.autocomplete = "off";
				input.autocapitalize = "none";
				input.spellcheck = false;
				const f = el("label", "field");
				f.append(el("span", "", "Pairing link"), input);
				const go = el("button", "btn primary", first ? "Connect" : "Add computer");
				go.onclick = async () => {
					go.disabled = true;
					try {
						const name = await pairLink(input.value.trim());
						sheet.close();
						if (first) connect();
						toast(first ? `Paired with ${name}` : `${name} added`);
					} catch (e) {
						toast(e.message, "error");
					} finally {
						go.disabled = false;
					}
				};
				body.append(f, go);
				if (navigator.clipboard?.readText) {
					const paste = el("button", "btn");
					paste.append(icon("copy"), "Paste");
					paste.onclick = async () => {
						try {
							input.value = (await navigator.clipboard.readText()).trim();
						} catch {}
					};
					body.insertBefore(paste, go);
				}
				if (typeof link === "string") {
					input.value = link;
					go.click();
				}
			},
			{ title: first ? "Connect to pi" : "Add a computer" },
		);
	}

	// ── scanning a pairing QR ──────────────────────────────────────────────────────
	// The camera, read with BarcodeDetector where it exists, else the vendored decoder `qr.js` (jsQR),
	// loaded on first use.
	const canScan = () => !!navigator.mediaDevices?.getUserMedia;

	const SCAN_STATES = {
		starting: { title: "Starting the camera…", spinner: true },
		denied: { icon: "lock", title: "Camera access is off", text: "Allow the camera for this site in your browser's settings, or paste the link instead." },
		none: { icon: "alert", title: "No camera found", text: "Paste the link that /remote pair shows instead." },
		failed: { icon: "alert", title: "The camera didn't start", text: "Another app may be using it. Try again, or paste the link instead." },
	};
	const scanHint = () => `Point the camera at the QR code that /remote pair shows on ${S.device ? "the new computer" : "your computer"}.`;

	function scanSheet() {
		let stream = null;
		let alive = true;
		let timer = 0;
		const sheet = openSheet(
			(body) => {
				const view = el("div", "scan-view");
				const video = el("video");
				video.muted = true;
				video.playsInline = true;
				video.setAttribute("playsinline", "");
				video.setAttribute("aria-hidden", "true");
				const frame = el("div", "scan-frame");
				frame.setAttribute("aria-hidden", "true");
				const over = el("div", "scan-state");
				view.append(video, frame, over);
				const hint = el("p", "scan-hint", scanHint());
				hint.setAttribute("role", "status");
				const paste = el("button", "btn");
				paste.append(icon("copy"), "Paste link instead");
				paste.onclick = () => {
					addComputerSheet();
					$("sheetBody").querySelector("input")?.focus();
				};
				const cancel = el("button", "btn", "Cancel");
				cancel.onclick = () => addComputerSheet();
				body.append(view, hint, paste, cancel);

				const show = (state) => {
					view.dataset.state = state;
					const s = SCAN_STATES[state];
					over.replaceChildren();
					hint.hidden = !!s && !s.spinner;
					// With no camera, pasting is the one thing left to do.
					paste.classList.toggle("primary", !!s && !s.spinner);
					if (!s) return;
					if (s.spinner) over.appendChild(el("span", "spinner"));
					else over.appendChild(icon(s.icon));
					over.appendChild(el("strong", "", s.title));
					if (s.text) over.appendChild(el("span", "", s.text));
					over.setAttribute("role", s.spinner ? "status" : "alert");
				};
				show("starting");

				(async () => {
					try {
						stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
					} catch (e) {
						if (alive) show(e?.name === "NotAllowedError" || e?.name === "SecurityError" ? "denied" : e?.name === "NotFoundError" || e?.name === "OverconstrainedError" ? "none" : "failed");
						return;
					}
					// Cancelled, closed or backgrounded while the camera was starting: turn it straight off.
					if (!alive) return stopStream(stream);
					// The camera can't help after all: turn it off and say so.
					const fail = () => {
						clearTimeout(timer);
						stopStream(stream);
						video.srcObject = null;
						if (alive) show("failed");
					};
					video.srcObject = stream;
					try {
						await video.play();
					} catch {
						return fail();
					}
					const read = await qrReader().catch(() => null);
					if (!alive) return;
					if (!read) return fail();
					show("live");
					let last = "";
					let errors = 0;
					const tick = async () => {
						if (!alive) return;
						let text = null;
						if (video.readyState >= 2)
							try {
								text = await read(video);
								errors = 0;
							} catch {
								// A decoder that keeps failing (about 5 s) won't recover.
								if (++errors >= 25) return fail();
							}
						if (!alive) return;
						if (text && PiFleet.pairingLink(text)) {
							return addComputerSheet(text.trim());
						}
						if (text && text !== last) {
							last = text;
							hint.textContent = "That code isn't from pi. Scan the one /remote pair shows.";
							view.dataset.wrong = "";
						}
						timer = setTimeout(tick, 200);
					};
					tick();
				})();
			},
			{ title: "Scan the code" },
		);
		// Leaving the app ends the scan: the camera never runs in the background.
		const hidden = () => document.visibilityState === "hidden" && addComputerSheet();
		document.addEventListener("visibilitychange", hidden);
		sheet.onGone(() => {
			alive = false;
			clearTimeout(timer);
			stopStream(stream);
			document.removeEventListener("visibilitychange", hidden);
		});
	}
	function stopStream(s) {
		for (const t of s?.getTracks?.() ?? []) t.stop();
	}

	/** A function reading the QR text in a video frame (or null): BarcodeDetector, else jsQR. */
	async function qrReader() {
		if ("BarcodeDetector" in window) {
			try {
				if ((await BarcodeDetector.getSupportedFormats()).includes("qr_code")) {
					const d = new BarcodeDetector({ formats: ["qr_code"] });
					return async (video) => (await d.detect(video))[0]?.rawValue || null;
				}
			} catch {}
		}
		if (!window.jsQR)
			await new Promise((resolve, reject) => {
				const s = el("script");
				s.src = "qr.js";
				s.onload = resolve;
				s.onerror = reject;
				document.head.appendChild(s);
			});
		const canvas = el("canvas");
		const ctx = canvas.getContext("2d", { willReadFrequently: true });
		return async (video) => {
			const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
			const w = Math.round(video.videoWidth * scale);
			const h = Math.round(video.videoHeight * scale);
			if (!w || !h) return null;
			canvas.width = w;
			canvas.height = h;
			ctx.drawImage(video, 0, 0, w, h);
			return window.jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" })?.data || null;
		};
	}

	async function pairLink(text) {
		let url;
		try {
			url = new URL(text);
		} catch {
			throw new Error("That isn't a pairing link");
		}
		const m = /[#&]p=([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)/.exec(url.hash);
		if (!m) throw new Error("That link has no pairing code; run /remote pair on the computer");
		// While unpaired, the link must come from the computer that serves this app: it becomes the primary.
		const primary = url.origin === location.origin;
		if (primary && S.device) throw new Error("That's the computer this app runs on");
		if (!primary && !S.device) throw new Error(`That link is for ${url.host}. Run /remote pair on the computer this app opens (${location.host})`);
		if (!primary && url.protocol !== "https:") throw new Error("Only HTTPS addresses work here (for example its Tailscale address)");
		const key = unb64u(m[2]);
		let res;
		try {
			res = await fetch(`${url.origin}/api/pair`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ p: m[1], b: seal(key, { t: Date.now(), name: deviceName() }) }),
			});
		} catch {
			throw new Error(`Couldn't reach ${url.host}. Is it on your tailnet, with pi running?`);
		}
		const body = await res.json();
		if (!res.ok || !body.b) throw new Error(body.error || `HTTP ${res.status}`);
		const out = open(key, body.b);
		if (primary) connection.add({ machine: out.machine?.id, name: out.host, d: out.d, k: out.k, primary: true });
		else connection.add({ machine: out.machine?.id, name: out.host, origin: url.origin, d: out.d, k: out.k });
		return out.host;
	}

	// ── start ─────────────────────────────────────────────────────────────────────
	async function main() {
		// Opened from a notification: jump to that session.
		const query = new URLSearchParams(location.search);
		const fromPush = query.get("agent");
		if (fromPush) sessions.remember(fromPush);
		// "Add" on an offer's notification: accepted as soon as the offer arrives on the stream.
		if (query.get("accept")) S.accepted = query.get("accept");
		if (location.search) history.replaceState(null, "", location.pathname + location.hash);
		// The service worker keeps a copy of the app (it opens while this computer sleeps) and shows notifications.
		if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
		if (pushSupported()) {
			// The key this phone's subscription was made with is the one every machine must sign with.
			navigator.serviceWorker.ready
				.then((reg) => reg.pushManager.getSubscription())
				.then((sub) => {
					const k = sub?.options?.applicationServerKey;
					if (!k) return;
					notifications.setPush({ key: b64u(new Uint8Array(k)), fromSub: true, on: true });
				})
				.catch(() => {});
			navigator.serviceWorker.addEventListener("message", (e) => {
				if (e.data?.type === "open") openAgent(e.data.agent);
				else if (e.data?.type === "accept") acceptOffer(e.data.offer);
			});
		}
		const paired = await pairFromHash();
		if (paired === "failed") return;
		if (!S.device) return unpaired();
		connect();
	}

	// What voice.js, draft.js and the page's components need from here.
	window.PiMobile = {
		S,
		row,
		group,
		closeSheet,
		rpc,
		call,
		toast,
		agentName,
		sessionLabel,
		speechCall,
		machineLabel: (agent) => (several() ? machineName(agent) : ""),
		machineOf: connection.machineOf,
		voiceMode,
		reachable,
		openAgent,
		// The composer, for draft.js and voice.js (until stories 12 and 13, docs/plans/0002-svelte-ui).
		autosize: composer.autosize,
		updateSend: composer.refresh,
		sendText: composer.sendText,
		images: () => composer.attachments.images,
		files: () => composer.attachments.files,
		clearAttachments: composer.attachments.remove,
		attachmentsRead: composer.attachmentsRead,
		mdNode,
		openSheet,
		sheetNow: () => sheets.current,
		sessionsSheet: () => openSessions(stores),
		machineSheet,
		addComputerSheet: () => addComputerSheet(),
		unpaired,
		startVoiceMode: () => $("voiceBtn").click(),
		voiceSheet: () => window.PiVoice.sheet(),
		setPush,
		loadCurrent,
		statusLine,
		icon,
		input: () => $("input"),
	};

	main();
})();
