// pi mobile — phone client. Every API payload is sealed with NaCl secretbox under a per-device key
// that arrived in the pairing QR's URL fragment (never sent to any server in clear).
"use strict";

(() => {
	const nacl = window.nacl;
	const $ = (id) => document.getElementById(id);
	const DEVICE_KEY = "pi-mobile-device";
	const AGENT_KEY = "pi-mobile-agent";
	const MODE_KEY = "pi-mobile-mode";
	const SORT_KEY = "pi-mobile-session-sort";

	// ── storage ────────────────────────────────────────────────────────────────────
	const store = {
		get(k) {
			try {
				return JSON.parse(localStorage.getItem(k) || "null");
			} catch {
				return null;
			}
		},
		set(k, v) {
			try {
				if (v === null || v === undefined) localStorage.removeItem(k);
				else localStorage.setItem(k, JSON.stringify(v));
			} catch {}
		},
	};

	// ── crypto ─────────────────────────────────────────────────────────────────────
	function b64u(bytes) {
		let s = "";
		for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
		return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
	}
	function unb64u(text) {
		const s = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4));
		const out = new Uint8Array(s.length);
		for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
		return out;
	}
	const enc = new TextEncoder();
	const dec = new TextDecoder();
	function seal(key, value) {
		const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
		const box = nacl.secretbox(enc.encode(JSON.stringify(value)), nonce, key);
		const out = new Uint8Array(nonce.length + box.length);
		out.set(nonce);
		out.set(box, nonce.length);
		return b64u(out);
	}
	function open(key, sealed) {
		const raw = unb64u(sealed);
		const n = nacl.secretbox.nonceLength;
		const plain = nacl.secretbox.open(raw.subarray(n), raw.subarray(0, n), key);
		if (!plain) throw new Error("could not decrypt (wrong key?)");
		return JSON.parse(dec.decode(plain));
	}

	// ── state ──────────────────────────────────────────────────────────────────────
	const S = {
		agents: new Map(), // agent -> info, from every machine
		prompts: new Map(), // agent -> Map(id -> prompt)
		current: null,
		view: null, // transcript state of the current agent
		mode: store.get(MODE_KEY) || "steer",
		commands: null,
		attachments: [],
		sending: false, // while a message from the composer is on its way (sending())
		models: null,
		push: { key: null, on: false },
		offers: [], // machines offered by another of your computers, waiting for "Add"
		accepted: undefined, // an offer already accepted from its notification
		leaving: new Map(), // agent -> timer, while its pi may come back (a new session)
		closing: new Set(), // agents this phone closed (`/close`), so their leaving isn't reported as a surprise
		pushKeys: new Map(), // machine -> the push key it signs with
		notifyOn: new Map(), // machine -> it holds this browser's push subscription (hub `pushOn`)
		notifyWhy: new Map(), // machine -> why sharing the subscription with it failed
		features: new Map(), // machine -> Set of what its hub can do (hub `features`)
		voiceOff: new Set(), // machines whose voice config turns voice mode off (hub `voiceMode: false`)
		compacted: null, // { agent, id, tokensBefore, reason }: a compaction that just finished, shown once the transcript reloads
	};
	const Unauthorized = window.PiFleet.Unauthorized;
	const PROTOCOL = 1; // src/protocol.ts

	// Every machine this phone uses, each with its own key and connection (web/fleet.js).
	const fleet = window.PiFleet.createFleet({
		seal,
		open,
		unb64u,
		fetch: (...a) => fetch(...a),
		origin: location.origin,
		// The native app keeps the machines in its Keychain (native/ios/BRIDGE.md, `machines`).
		storage: {
			get: (k) => store.get(k),
			set(k, v) {
				store.set(k, v);
				if (k === "pi-mobile-machines") toNative({ type: "machines", machines: v || [] });
			},
		},
		onHello: (id) => resync(id),
		onEvent: (id, ev) => onMachineEvent(id, ev),
		onState: (id) => machineStateChanged(id),
		onRevoked: (id, reason) => machineRevoked(id, reason),
	});
	/** The computer that serves this app (the first one paired), as the single-machine code knew it. */
	Object.defineProperty(S, "device", {
		get() {
			const m = fleet.primary() || fleet.machines[0];
			return m ? { d: m.d, k: m.k, role: "control", host: m.name, id: m.id } : null;
		},
	});
	/** Whether the machine of the session on screen is reachable (any machine, without a session). */
	Object.defineProperty(S, "online", {
		get() {
			const id = S.current && fleet.machineOf(S.current);
			return id ? fleet.state(id) === "online" : fleet.anyOnline();
		},
	});
	const several = () => fleet.machines.length > 1;
	const machineName = (agent) => fleet.get(fleet.machineOf(agent))?.name || "";

	/** Calls the computer that serves this app (devices, pairing, unpairing). */
	async function rpc(m, p) {
		const primary = fleet.primary();
		if (!primary) throw new Unauthorized("not paired");
		return fleet.rpc(primary.id, m, p);
	}
	const call = (m, p, agent = S.current) => fleet.call(agent, m, p || {});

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
		showEmpty("<h2>Pairing…</h2>");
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
			const old = fleet.primary();
			if (old) fleet.remove(old.id);
			fleet.add({ d: out.d, k: out.k, machine: out.machine?.id, name: out.host, primary: true });
			toast(`Paired with ${out.host}`);
			return true;
		} catch (e) {
			if (S.device) {
				toast(`Pairing failed: ${e.message}`, "error");
				return true;
			}
			// A used or expired code (often one Safari already took): offer to pair here with a fresh one.
			unpaired(`Pairing failed: ${e.message}`, true);
			return "failed";
		}
	}

	/** Tells the native app (only inside it) about a change; the reply does not matter. */
	function toNative(msg) {
		if (!window.PiNative) return;
		try {
			Promise.resolve(window.webkit?.messageHandlers?.piNative?.postMessage(msg)).catch(() => {});
		} catch {}
	}

	/** A native call whose reply matters (inside the app only); rejects with the app's sentence. */
	function callNative(msg) {
		return Promise.resolve(window.webkit?.messageHandlers?.piNative?.postMessage(msg));
	}

	function unpaired(reason, failedPairing = false) {
		// In the native app, a real unpair (always with a reason) also clears its Keychain (native/ios/BRIDGE.md).
		if (reason && !failedPairing) toNative({ type: "unpaired" });
		fleet.stop();
		for (const m of fleet.machines) fleet.remove(m.id);
		// The app can pair again without a reload (Connect to pi): nothing of this pairing may linger.
		for (const a of [...S.leaving.keys()]) returned(a);
		S.agents.clear();
		S.prompts.clear();
		S.view = null;
		S.current = null;
		store.set(DEVICE_KEY, null);
		$("composer").hidden = true;
		$("modelBtn").hidden = true;
		$("transcript").replaceChildren();
		$("prompts").replaceChildren();
		$("olderBtn").hidden = true;
		updateNav();
		setHeader();
		showEmpty(
			`<img class="logo" src="icon.svg" alt=""><h2>Connect to pi</h2>${reason ? `<p>${esc(reason)}.</p>` : "<p>Use your pi sessions from this phone.</p>"}<ol><li><span>On iPhone, add this page to your Home Screen and open it from there</span></li><li><span>In pi on your computer, run <code>/remote pair</code></span></li><li><span>Tap Connect to pi, then scan its QR code or paste its link</span></li></ol>`,
		);
		// A Home Screen app on iPhone has none of Safari's storage and no address bar: it pairs here.
		const go = el("button", "btn primary", "Connect to pi");
		go.onclick = () => addComputerSheet();
		$("empty").appendChild(go);
	}

	/** Starts the connections to this phone's computers (at launch, and right after the first pairing). */
	function connect() {
		showEmpty(`<span class="spinner" aria-hidden="true"></span><p>Connecting to ${esc(several() ? "your computers" : S.device.host || "your computer")}…</p>`);
		S.current = store.get(AGENT_KEY);
		setHeader();
		fleet.start();
	}

	let emptySeq = 0;
	function showEmpty(html, kind) {
		const el = $("empty");
		const seq = ++emptySeq;
		el.classList.toggle("loading", kind === "loading");
		if (kind === "loading") {
			// A live region announces what changes in it, not what it starts with: the words go in a frame
			// after the role, unless something else was shown meanwhile.
			el.setAttribute("role", "status");
			el.replaceChildren();
			el.hidden = false;
			requestAnimationFrame(() => seq === emptySeq && (el.innerHTML = html));
			return;
		}
		el.removeAttribute("role");
		if (html) {
			el.innerHTML = html;
			el.hidden = false;
		} else el.hidden = true;
	}

	// ── machines and their events ──────────────────────────────────────────────────
	// Mobile browsers silently freeze sockets in the background; the hubs ping every 15 s.
	setInterval(() => fleet.watch(), 5000);
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "visible") fleet.watch(Date.now(), true);
		if (document.visibilityState === "visible") refreshNativePush();
	});

	function onMachineEvent(id, ev) {
		if (ev.type === "machine_offer") return offerMachine(id, ev.offer);
		if (ev.type === "machine_removed") return machineRemovedElsewhere(id, ev.offer);
		handleEvent(ev);
	}

	const wasOffline = new Set();
	function machineStateChanged(id) {
		// Voice mode says it once when the computer it's following goes away, and when it's back.
		const st = fleet.state(id);
		const name = fleet.get(id)?.name || "The computer";
		if (st === "offline" && !wasOffline.has(id)) {
			wasOffline.add(id);
			window.PiVoice?.onMachine?.(id, name, false);
		} else if (st === "online" && wasOffline.delete(id)) window.PiVoice?.onMachine?.(id, name, true);
		const b = $("banner");
		if (S.online || !S.device) b.hidden = true;
		else {
			const name = fleet.get(fleet.machineOf(S.current) || id)?.name;
			b.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${several() && name ? `Reconnecting to ${esc(name)}…` : "Reconnecting…"}</span>`;
			b.className = "banner";
			b.hidden = false;
		}
		// The transcript makes room at its top for the chip; what you're reading doesn't move (unless you're at the
		// very top, where the room is the point).
		const sc = $("scroller");
		if (sc.classList.contains("under-chip") === b.hidden) {
			const pad = () => parseFloat(getComputedStyle(sc).paddingTop);
			const before = pad();
			const top = sc.scrollTop;
			sc.classList.toggle("under-chip", !b.hidden);
			if (top > 0) sc.scrollTop = top + pad() - before;
		}
		placeCite(); // the Cite pill keeps clear of the chip
		updateComposer();
		// An open sheet that shows sessions (the session list) follows a computer going away and coming back.
		sheetLive?.();
	}

	function machineRevoked(id, reason) {
		const m = fleet.get(id);
		if (!m) return;
		const gone = fleet.remove(id);
		for (const a of gone) {
			returned(a);
			S.agents.delete(a);
			S.prompts.delete(a);
		}
		if (!fleet.machines.length) return unpaired(reason);
		toast(`${m.name || "A computer"} removed this phone`, "warning");
		if (!S.agents.has(S.current)) {
			S.current = pickAgent();
			loadCurrent();
		} else setHeader();
		sheetLive?.();
	}

	/** A machine said hello (first connect, or after a gap it couldn't replay): take its sessions fresh. */
	async function resync(id) {
		try {
			const hub = await fleet.rpc(id, "hub");
			fleet.identify(id, hub.machine);
			S.features.set(id, new Set(hub.features || []));
			// Older hubs don't say; voice mode stays available there.
			if (hub.voiceMode === false) S.voiceOff.add(id);
			else S.voiceOff.delete(id);
			updateSend();
			if (hub.protocol !== undefined && hub.protocol !== PROTOCOL) {
				toast(`${hub.host} runs a different pi-mobile version; update it to use it here`, "warning");
				return;
			}
			const mine = new Set(hub.agents.map((a) => a.agent));
			for (const a of fleet.agentsOf(id)) {
				if (mine.has(a)) continue;
				returned(a);
				S.agents.delete(a);
				S.prompts.delete(a);
			}
			fleet.adopt(id, [...mine]);
			// A session the app was waiting for is back without an info event of its own (the gap wasn't replayed).
			for (const a of hub.agents) S.agents.set(a.agent, a);
			for (const a of mine) {
				if (!returned(a)) continue;
				S.prompts.delete(a);
				window.PiVoice?.onEvent({ type: "renewed", agent: a, info: S.agents.get(a) });
			}
			// The subscription's own key wins; without one, the computer serving the app decides.
			if (!S.push.fromSub && (fleet.get(id)?.primary || !S.push.key)) S.push.key = hub.pushKey;
			S.push.on = S.push.on || !!hub.pushOn;
			S.notifyOn.set(id, !!hub.pushOn);
			// iPhone app: a computer can send APNs once its key is set (/remote settings).
			S.push.apns = S.push.apns || !!hub.apns;
			// Every machine notifies on its own: give one that doesn't know this phone's subscription.
			S.pushKeys.set(id, hub.pushKey);
			if (S.push.on && (!hub.pushOn || hub.pushKey !== S.push.key)) shareSubscription(id);
			if (!S.agents.has(S.current)) S.current = pickAgent();
			maybeOnboard();
			if (!S.current || fleet.machineOf(S.current) === id || !S.view) await loadCurrent();
			else {
				setHeader();
				updateTitle();
				renderAttention();
			}
			// loadCurrent() refreshes it only once the session on screen loads; the list wants this computer's sessions now.
			sheetLive?.();
		} catch (e) {
			if (e instanceof Unauthorized) return;
			toast(`Sync failed: ${e.message}`, "error");
		}
	}

	function pickAgent() {
		const saved = store.get(AGENT_KEY);
		if (saved && S.agents.has(saved)) return saved;
		return sortedAgents()[0]?.agent || null;
	}

	// ── transcript model ───────────────────────────────────────────────────────────
	function newView(agent) {
		return { agent, loading: true, pending: [], n: 0, start: 0, total: 0, stream: null, tools: new Map() };
	}

	async function loadCurrent() {
		const agent = S.current;
		if (S.compacted && S.compacted.agent !== agent) S.compacted = null; // you moved on: not news here
		S.commands = null;
		S.models = null;
		hideCite();
		$("transcript").replaceChildren();
		$("liveTools").replaceChildren();
		$("olderBtn").hidden = true;
		updateNav();
		setHeader();
		renderPrompts();
		renderAttention();
		if (!agent) {
			showEmpty(`<img class="logo" src="icon.svg" alt=""><h2>No sessions yet</h2><p>Run <code>/remote</code> in pi on your computer and its sessions appear here.</p>`);
			updateComposer();
			return;
		}
		// Fades in after a moment (.empty.loading), so a quick load doesn't flash it.
		showEmpty(`<span class="spinner" aria-hidden="true"></span><p>Loading the conversation…</p>`, "loading");
		store.set(AGENT_KEY, agent);
		// Inside the app: "Start voice" from Siri or Control Center opens this session next.
		toNative({ type: "focus", agent, machine: fleet.machineOf(agent) || "", name: S.agents.get(agent)?.name || "" });
		const view = newView(agent);
		S.view = view;
		try {
			// Detailed events (token stream, tool output) flow only for the session on screen.
			await fleet.focus(agent);
			const snap = await call("snapshot", { limit: 120 }, agent);
			if (S.view !== view) return;
			showEmpty("");
			view.n = snap.n || 0;
			view.start = snap.start;
			view.total = snap.total;
			S.agents.set(agent, snap.info);
			S.prompts.set(agent, new Map(snap.prompts.map((p) => [p.id, p])));
			const frag = document.createDocumentFragment();
			for (const item of snap.items) frag.appendChild(renderItem(item));
			$("transcript").replaceChildren(frag);
			linkToolResults();
			if (snap.streaming) {
				view.stream = { key: snap.streaming.id, blocks: snap.streaming.blocks.map((b) => ({ t: b.t === "tool" ? "tool" : b.t, text: b.t === "tool" ? b.args : b.text, name: b.name })) };
				renderStream();
			}
			for (const t of snap.tools) toolStart(t.id, t.name, t.title, t.output);
			$("olderBtn").hidden = view.start === 0;
			view.loading = false;
			for (const ev of view.pending) if (ev.n === undefined || ev.n > view.n) applyAgentEvent(ev);
			view.pending = [];
			if (S.view !== view) return; // a reset among them is loading the transcript again
			setHeader();
			renderPrompts();
			updateComposer();
			scrollToBottom(true);
			sheetLive?.();
			if (S.compacted?.agent === agent) {
				showCompacted(S.compacted);
				S.compacted = null;
			}
			if (!snap.items.length && !snap.streaming) showEmpty(`<h2>Nothing here yet</h2><p>Tell pi what to do in ${esc(snap.info?.name || "this session")}.</p>`);
		} catch (e) {
			if (e instanceof Unauthorized) return; // machineRevoked() handles it
			if (S.view === view) showEmpty(`<p>Could not load the session: ${esc(e.message)}</p>`);
		}
	}

	async function loadOlder() {
		const view = S.view;
		if (!view || view.start === 0) return;
		$("olderBtn").disabled = true;
		try {
			const snap = await call("snapshot", { limit: 120, before: view.start });
			if (S.view !== view) return;
			const sc = $("scroller");
			const fromBottom = sc.scrollHeight - sc.scrollTop;
			const frag = document.createDocumentFragment();
			for (const item of snap.items) frag.appendChild(renderItem(item));
			$("transcript").prepend(frag);
			linkToolResults();
			view.start = snap.start;
			$("olderBtn").hidden = view.start === 0;
			sc.scrollTop = sc.scrollHeight - fromBottom;
			updateNav();
		} catch (e) {
			toast(e.message, "error");
		} finally {
			$("olderBtn").disabled = false;
		}
	}

	/**
	 * A pi that starts, resumes or reloads a session drops its link and comes back under the same id a
	 * moment later. The session on screen waits this long for that before the app opens another one.
	 */
	const RETURN_MS = 5000;

	/** Stops waiting for an agent to come back; true if the app was. */
	function returned(agent) {
		clearTimeout(S.leaving.get(agent));
		return S.leaving.delete(agent);
	}

	/** An agent is gone for good: forget it, and open another session if it was on screen. */
	function left(agent) {
		S.leaving.delete(agent);
		window.PiVoice?.onEvent({ type: "gone", agent });
		S.agents.delete(agent);
		S.prompts.delete(agent);
		const closed = S.closing.delete(agent);
		if (agent === S.current) {
			if (!closed) toast("That pi session stopped sharing", "warning");
			S.current = pickAgent();
			loadCurrent();
		}
		updateTitle();
		sheetLive?.();
	}

	function handleEvent(ev) {
		const agent = ev.agent;
		// A gone that may be a new session reaches voice mode only once it's for good (left); the info that
		// brings the session back reaches it as `renewed`.
		if (ev.type === "info" && S.leaving.has(agent)) window.PiVoice?.onEvent({ type: "renewed", agent, info: ev.info });
		else if (ev.type !== "gone") window.PiVoice?.onEvent(ev);
		// A session this phone closed that starts afresh instead: pi found it was the last one on its computer.
		if (ev.type === "reset" && ev.compacted && agent === S.current) S.compacted = { agent, ...ev.compacted };
		if (ev.type === "reset" && S.closing.delete(agent)) toast(`${S.agents.get(agent)?.name || "pi"} started a new session: it's the last pi there`);
		if (ev.type === "info") {
			S.agents.set(agent, ev.info);
			// A session this phone asked herdr to start has arrived: open it.
			if (S.spawning && ev.info.spawn === S.spawning) {
				S.spawning = null;
				openAgent(agent);
			}
			if (!S.current) {
				S.current = agent;
				loadCurrent();
			} else if (returned(agent)) {
				S.prompts.delete(agent); // questions of the session it left
				if (agent === S.current) loadCurrent();
			}
			if (agent === S.current) setHeader();
			updateTitle();
			renderAttention();
			sheetLive?.(agent);
			return;
		}
		if (ev.type === "gone") {
			returned(agent);
			if (agent === S.current) {
				S.leaving.set(agent, setTimeout(() => left(agent), RETURN_MS));
				setHeader();
			} else left(agent);
			return;
		}
		if (ev.type === "prompt" || ev.type === "prompt_end") {
			const map = S.prompts.get(agent) || new Map();
			S.prompts.set(agent, map);
			if (ev.type === "prompt") {
				map.set(ev.prompt.id, ev.prompt);
				navigator.vibrate?.(200);
			} else map.delete(ev.id);
			if (agent === S.current) {
				renderPrompts(ev.type === "prompt_end" ? ev : undefined);
				setHeader();
			}
			updateTitle();
			renderAttention();
			return;
		}
		if (agent !== S.current || !S.view) {
			if (ev.type === "notice" && ev.level !== "info") toast(`${agentName(agent)}: ${ev.text}`, ev.level);
			return;
		}
		if (S.view.loading) {
			S.view.pending.push(ev);
			return;
		}
		if (ev.n !== undefined && ev.n <= S.view.n) return;
		applyAgentEvent(ev);
	}

	function applyAgentEvent(ev) {
		const view = S.view;
		switch (ev.type) {
			case "reset":
				loadCurrent();
				return;
			case "notice":
				toast(ev.text, ev.level);
				return;
			case "stream_start":
				showEmpty("");
				view.stream = { key: ev.key, blocks: [] };
				renderStream();
				break;
			case "stream": {
				if (!view.stream || view.stream.key !== ev.key) view.stream = { key: ev.key, blocks: [] };
				const b = (view.stream.blocks[ev.i] ||= { t: ev.kind, text: "", name: ev.name });
				b.text += ev.delta;
				if (ev.name) b.name = ev.name;
				// Deltas come every 60 ms: the next render tick draws them, scrolls and updates the work bar,
				// so no layout is read or forced per event.
				scheduleStreamRender();
				return;
			}
			case "item": {
				showEmpty("");
				const el = renderItem(ev.item);
				const old = ev.replaces && document.getElementById(`i-${ev.replaces}`);
				if (old) {
					// Thinking the reader opened while it streamed stays open in the finished message.
					const opened = [...old.querySelectorAll("details.thinking")].map((d) => d.open);
					el.querySelectorAll("details.thinking").forEach((d, i) => {
						if (opened[i]) d.open = true;
					});
					old.replaceWith(el);
				} else if (ev.item.k === "tool" && attachToolResult(ev.item)) {
					/* merged into its call card */
				} else $("transcript").appendChild(el);
				if (ev.replaces && view.stream && view.stream.key === ev.replaces) view.stream = null;
				if (ev.item.k === "assistant") linkToolResults();
				if (ev.item.k === "tool") sheetLive?.(ev.agent); // a document that is open may have changed
				break;
			}
			case "tool_start":
				toolStart(ev.id, ev.name, ev.title, "");
				break;
			case "tool_update":
				toolUpdate(ev.id, ev.output);
				break;
			case "tool_end":
				toolEnd(ev.id, ev.isError);
				break;
		}
		refreshWork();
		if (following()) scrollToBottom();
		else updateNav();
	}

	/** What pi is doing right now, in one word, for the work bar: the running step, else writing or thinking. */
	function phase() {
		const run = document.querySelector("#liveTools .tstate.run, #transcript .tstate.run")?.closest(".tool")?.querySelector(".tname");
		if (run) return run.dataset.doing || "Working";
		const blocks = S.view?.stream?.blocks.filter(Boolean) ?? [];
		return blocks.at(-1)?.t === "text" ? "Writing" : "Thinking";
	}
	function refreshWork() {
		const info = S.agents.get(S.current);
		if (info && !$("workBar").hidden) $("workText").textContent = workLine(info);
	}

	// ── rendering ──────────────────────────────────────────────────────────────────
	function esc(s) {
		return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
	}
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
	/** Scrollable regions must be reachable by keyboard. */
	function scrollBox(node) {
		node.tabIndex = 0;
		return node;
	}
	function iconHTML(name, cls = "") {
		return `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
	}
	function elapsed(ms) {
		const s = Math.max(0, Math.floor(ms / 1000));
		const h = Math.floor(s / 3600);
		const m = Math.floor((s % 3600) / 60);
		const ss = String(s % 60).padStart(2, "0");
		return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
	}

	function renderItem(item) {
		let node;
		switch (item.k) {
			case "user": {
				node = el("div", "msg user");
				// A live item's id is temporary; its timestamp still finds it after a reload (`messageHere`).
				node.dataset.ts = String(item.ts);
				if (item.text && canRedo()) {
					// Your words open what you can do with them: redo from here, edit and redo, copy.
					const words = el("button", "utext", item.text);
					words.type = "button";
					words.setAttribute("aria-haspopup", "dialog");
					words.onclick = () => messageSheet(item);
					node.appendChild(words);
				} else node.textContent = item.text;
				if (item.files?.length) {
					const strip = el("div", "file-chips");
					if (item.text) strip.classList.add("after-text");
					for (const f of item.files) strip.appendChild(fileChip(f));
					node.appendChild(strip);
				}
				if (item.images) {
					const strip = thumbs({ id: item.id, ts: item.ts }, item.images);
					if (item.text) strip.classList.add("after-text");
					node.appendChild(strip);
				}
				// Only attachments: no words to tap, so a ⋯ at the end of the last strip opens the same sheet.
				if (!item.text && (item.images || item.files?.length) && canRedo()) {
					const more = el("button", "umore");
					more.type = "button";
					more.setAttribute("aria-label", "Redo or edit this message");
					more.setAttribute("aria-haspopup", "dialog");
					more.appendChild(icon("more"));
					more.onclick = () => messageSheet(item);
					node.lastElementChild.appendChild(more);
				}
				break;
			}
			case "assistant":
				node = el("div", "msg assistant");
				for (const b of item.blocks) node.appendChild(renderBlock(b));
				if (item.error && item.stop !== "aborted") {
					const e = el("div", "err-line");
					e.append(icon("alert", "md"), el("span", "", item.error));
					node.appendChild(e);
				} else if (item.stop === "aborted") {
					const e = el("div", "err-line stopped");
					e.append(icon("stop", "md"), el("span", "", "Stopped"));
					node.appendChild(e);
				}
				break;
			case "tool":
				node = toolCard(item.id, item.name, "", "");
				fillToolResult(node, item);
				break;
			case "bash": {
				node = el("details", "tool msg");
				const s = el("summary");
				const ti = el("span", "ticon");
				ti.appendChild(icon("terminal"));
				const st = el("span", "tstate");
				s.append(ti, el("span", "tname", "You ran"), el("span", "ttitle", item.command), st);
				const body = el("div", "tbody");
				body.appendChild(scrollBox(el("pre", "out", item.output || "(no output)")));
				node.append(s, body);
				setState(node, item.exitCode === 0 ? "ok" : "err");
				break;
			}
			case "custom":
				node = customNode(item);
				break;
			case "summary":
				if (item.kind === "compaction") {
					node = compactMark(item);
					break;
				}
				node = el("details", "msg summary");
				{
					const s = el("summary", "tag");
					s.append(icon("compact", "sm"), item.kind === "compaction" ? "Context compacted · summary" : "Branch summary");
					node.append(s, mdNode(item.text));
				}
				break;
			default:
				node = el("div");
		}
		node.id = `i-${item.id}`;
		// Before the latest compaction's line: kept for you to read, but pi works from the summary now.
		if (item.old) node.classList.add("old");
		return node;
	}

	/**
	 * Where a compaction drew the line: a rule that says so, then pi's summary of what came before as an
	 * extension-style card (start of the text, opens on tap). Messages above it are dimmed (`.old`).
	 */
	function compactMark(item) {
		const node = el("div", "compact-mark");
		const rule = el("div", "compact-rule");
		const label = el("span");
		label.append(icon("compact", "sm"), `Context compacted · ${clockTime(item.ts)}`);
		rule.appendChild(label);
		node.append(rule, customNode({ customType: "pi's summary of the messages above", text: item.text }));
		return node;
	}

	/** "14:02" today, else "Dec 3, 14:02". */
	function clockTime(ts) {
		const t = new Date(ts);
		const time = t.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
		return t.toDateString() === new Date().toDateString() ? time : `${t.toLocaleDateString([], { month: "short", day: "numeric" })}, ${time}`;
	}

	/** "182k", "1.2M": a token count at a glance. */
	function tokenCount(n) {
		return n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
	}

	/**
	 * A compaction of the session on screen just finished and the transcript reloaded: say so and light up
	 * the new line. Only one you asked for moves the view there: pi compacts by itself right after a run,
	 * while you read its answer, or in the middle of one, which it goes straight on with.
	 */
	function showCompacted(done) {
		toast(done.tokensBefore ? `Context compacted · was ${tokenCount(done.tokensBefore)} tokens` : "Context compacted");
		const mark = document.getElementById(`i-${done.id}`);
		if (!mark) return;
		mark.classList.add("fresh");
		if (done.reason === "manual") {
			mark.scrollIntoView({ block: "center" });
			// Stay on the line: content that loads late (images) would otherwise pull the transcript down.
			follow.on = false;
			follow.top = $("scroller").scrollTop;
			updateNav();
		}
		setTimeout(() => mark.classList.remove("fresh"), 1200);
	}

	/**
	 * While pi compacts the session on screen, the transcript ends in a still line that says so: the work
	 * bar carries the motion. The reload when it's done replaces it with the real line.
	 */
	function renderCompacting() {
		const info = S.agents.get(S.current);
		const on = !!info?.compacting && !S.leaving.has(S.current) && !!S.view && !S.view.loading;
		const row = $("compactingRow");
		if (!on) return row?.remove();
		if (row) return;
		const node = el("div", "compact-mark pending");
		node.id = "compactingRow";
		const rule = el("div", "compact-rule");
		const label = el("span");
		label.append(icon("compact", "sm"), "Compacting context");
		rule.appendChild(label);
		node.append(rule, el("p", "compact-note", "pi is summarising older messages to free up context"));
		$("liveTools").appendChild(node);
		if (following()) scrollToBottom();
	}

	/**
	 * An extension's message (pi-actors deliveries, notes from other extensions): collapsed like pi's
	 * terminal shows it (its source, then the start of the text, two lines at most), expanded on tap.
	 * A message that fits on one short line has nothing to hide and stays plain.
	 */
	function customNode(item) {
		const text = String(item.text || "").trim();
		if (!text.includes("\n") && text.length <= 120) {
			const node = el("div", "msg custom");
			node.append(el("div", "tag", item.customType), mdNode(text));
			return node;
		}
		const node = el("details", "msg custom");
		const s = el("summary");
		const tag = el("span", "tag");
		tag.append(el("span", "grow", item.customType), icon("chev-down", "chev"));
		// The start of the text, as plain words: no Markdown markers, lines run together.
		const preview = text
			.split("\n")
			.map((l) => l.replace(/^\s*(?:#{1,6}\s+|[-*+>]\s+|\d+[.)]\s+|```\S*)/, "").replace(/[*_`]/g, "").trim())
			.filter(Boolean)
			.join(" ")
			.slice(0, 400);
		s.append(tag, el("span", "preview", preview));
		node.append(s, mdNode(text));
		return node;
	}

	function renderBlock(b) {
		if (b.t === "text") return mdNode(b.text);
		if (b.t === "thinking") return thinkingNode(b.text, false);
		const card = toolCard(b.id, b.name, b.title, b.args);
		return b.docs ? withOpen(card, b) : card;
	}

	/**
	 * A step that wrote or edited Markdown gets Open beside its card (a sibling: a summary can't hold a
	 * button), shown once the step succeeded (`setState`).
	 */
	function withOpen(card, b) {
		const agent = S.current;
		const wrap = el("div", "tool-wrap");
		const open = el("button", "tool-open", "Open");
		open.type = "button";
		open.hidden = true;
		open.setAttribute("aria-haspopup", "dialog");
		open.setAttribute("aria-label", b.docs > 1 ? `Open documents: ${b.title}` : `Open ${b.title}`);
		// A batched edit names several files: pick from the list.
		open.onclick = () => (b.docs > 1 ? documentsSheet(agent) : documentSheet({ id: b.id, i: 0, name: b.title.split(/[\\/]/).pop() }, agent));
		wrap.append(card, open);
		return wrap;
	}

	function thinkingNode(text, live) {
		const d = el("details", "thinking");
		const s = el("summary");
		s.append(icon("sparkle", "sm"), el("span", "", live ? "Thinking" : "Thought"), icon("chev-right", "chev"));
		d.appendChild(s);
		if (text) d.appendChild(mdNode(text));
		return d;
	}

	// How a tool call reads in the transcript: an icon and a verb (present while it runs), then its target.
	const TOOL_LOOK = [
		[/^read$/, "file", "Read", "Reading"],
		[/^(write)$/, "pencil", "Wrote", "Writing"],
		[/edit|patch/, "pencil", "Edited", "Editing"],
		[/^(bash|shell|exec|powershell)$/, "terminal", "Ran", "Running"],
		[/^ls$/, "folder", "Listed", "Listing"],
		[/grep|find|glob|search/, "search", "Searched", "Searching"],
		[/web|fetch|url|browse/, "globe", "Fetched", "Fetching"],
	];
	function toolLook(name) {
		const hit = TOOL_LOOK.find(([re]) => re.test(name || ""));
		if (hit) return { icon: hit[1], verb: hit[2], doing: hit[3], known: true };
		const pretty = String(name || "tool").replace(/^mcp__/, "").replace(/[_-]+/g, " ");
		const verb = pretty.charAt(0).toUpperCase() + pretty.slice(1);
		return { icon: "bolt", verb, doing: verb, known: false };
	}
	function setState(card, state) {
		const st = card.querySelector(".tstate");
		st.className = `tstate ${state}`;
		st.replaceChildren();
		if (state === "ok") st.appendChild(icon("check"));
		else if (state === "err") st.appendChild(icon("x"));
		st.setAttribute("aria-label", state === "run" ? "running" : state === "err" ? "failed" : state === "ok" ? "done" : "");
		card.classList.toggle("running", state === "run");
		card.classList.toggle("err", state === "err");
		const open = card.parentElement?.classList.contains("tool-wrap") && card.parentElement.querySelector(":scope > .tool-open");
		if (open) open.hidden = state !== "ok";
		const name = card.querySelector(".tname");
		if (name?.dataset.doing) {
			name.textContent = state === "run" ? name.dataset.doing : name.dataset.done;
		}
	}
	function stateOf(card) {
		const c = card.querySelector(".tstate")?.classList;
		return c?.contains("run") ? "run" : c?.contains("err") ? "err" : c?.contains("ok") ? "ok" : "";
	}

	function toolCard(id, name, title, args) {
		const existing = id && document.getElementById(`t-${id}`);
		if (existing && !existing.closest("#transcript")) existing.remove();
		const d = el("details", "tool");
		d.id = `t-${id}`;
		const look = toolLook(name);
		const s = el("summary");
		const ti = el("span", "ticon");
		ti.appendChild(icon(look.icon));
		const tname = el("span", "tname", look.verb);
		tname.dataset.done = look.verb;
		tname.dataset.doing = look.doing;
		s.append(ti, tname, el("span", "ttitle", title || ""), el("span", "tstate"));
		const body = el("div", "tbody");
		// Known tools say everything in their title; show raw arguments only for the others.
		if (args && !(look.known && title)) {
			const more = el("details", "args");
			more.append(el("summary", "", "Arguments"), scrollBox(el("pre", "out", args)));
			body.appendChild(more);
		}
		d.append(s, body);
		return d;
	}

	function fillToolResult(card, item) {
		setState(card, item.isError ? "err" : "ok");
		const body = card.querySelector(".tbody");
		body.querySelectorAll(".result").forEach((n) => n.remove());
		const box = el("div", "result");
		if (item.diff) {
			box.appendChild(el("div", "label", "Changes"));
			box.appendChild(diffNode(item.diff));
		} else {
			box.appendChild(el("div", "label", item.isError ? "Error" : "Output"));
			box.appendChild(scrollBox(el("pre", "out", item.output || "(no output)")));
			if (item.truncated) {
				const more = el("button", "more", "Show full output");
				more.onclick = async () => {
					more.disabled = true;
					try {
						const r = await call("toolOutput", { id: item.id });
						box.querySelector("pre").textContent = r.output;
						more.remove();
					} catch (e) {
						toast(e.message, "error");
						more.disabled = false;
					}
				};
				box.appendChild(more);
			}
		}
		if (item.images) box.appendChild(thumbs({ id: item.id }, item.images));
		body.appendChild(box);
		if (item.isError) card.open = true;
	}

	// ── images in the transcript ───────────────────────────────────────────────────
	// Transcript items carry only an image count; the phone fetches each image when it is shown.
	const images = new Map();
	function loadImage(ref) {
		const key = `${ref.agent}|${ref.id}|${ref.ts ?? ""}|${ref.i}`;
		if (!images.has(key)) {
			const p = call("image", { id: ref.id, ts: ref.ts, i: ref.i }, ref.agent).then((r) => {
				if (!/^image\/[\w.+-]+$/.test(r?.mimeType || "") || typeof r.data !== "string") throw new Error("not an image");
				return `data:${r.mimeType};base64,${r.data}`;
			});
			p.catch(() => images.delete(key));
			images.set(key, p);
		}
		return images.get(key);
	}

	function thumbs(ref, count) {
		const strip = el("div", count === 1 ? "thumbs one" : "thumbs");
		const at = { ...ref, agent: S.current };
		for (let i = 0; i < count; i++) {
			const b = el("button", "thumb");
			b.type = "button";
			b.setAttribute("aria-label", count === 1 ? "Open image" : `Open image ${i + 1} of ${count}`);
			b.appendChild(icon("image"));
			loadImage({ ...at, i }).then(
				(src) => {
					const img = el("img");
					img.alt = "";
					img.src = src;
					// A single image takes its own shape once decoded; keep the transcript pinned to the bottom.
					img.decode().then(
						() => {
							const stick = b.isConnected && following();
							b.replaceChildren(img);
							if (stick) scrollToBottom();
						},
						() => b.classList.add("missing"),
					);
				},
				() => b.classList.add("missing"),
			);
			b.onclick = () => openViewer(at, i, count);
			strip.appendChild(b);
		}
		return strip;
	}

	let viewer = null;
	function openViewer(ref, index, count) {
		closeViewer();
		const v = el("div", "viewer");
		v.setAttribute("role", "dialog");
		v.setAttribute("aria-modal", "true");
		const stage = el("div", "viewer-stage");
		const img = el("img");
		img.alt = "";
		const note = el("p", "viewer-note");
		stage.append(img, note);
		const btn = (cls, name, label, onclick) => {
			const b = el("button", `viewer-btn ${cls}`);
			b.type = "button";
			b.setAttribute("aria-label", label);
			b.appendChild(icon(name));
			b.onclick = (e) => {
				e.stopPropagation();
				onclick();
			};
			return b;
		};
		const close = btn("close", "x", "Close", closeViewer);
		const prev = btn("prev", "chev-right", "Previous image", () => show(index - 1));
		const next = btn("next", "chev-right", "Next image", () => show(index + 1));
		const counter = el("div", "viewer-count");
		counter.setAttribute("aria-hidden", "true");
		const show = (i) => {
			index = (i + count) % count;
			v.classList.remove("zoomed");
			v.setAttribute("aria-label", count === 1 ? "Image" : `Image ${index + 1} of ${count}`);
			counter.textContent = `${index + 1} of ${count}`;
			img.removeAttribute("src");
			img.hidden = true;
			note.textContent = "Loading image…";
			note.hidden = false;
			const want = index;
			loadImage({ ...ref, i: index }).then(
				(src) => {
					if (want !== index || viewer?.node !== v) return;
					img.src = src;
					img.hidden = false;
					note.hidden = true;
				},
				(e) => {
					if (want === index) note.textContent = `Couldn't load the image: ${e.message}`;
				},
			);
		};
		// Tap the picture to see it at full size (scroll to pan); tap again to fit. Tap outside to close.
		img.onclick = (e) => {
			e.stopPropagation();
			v.classList.toggle("zoomed");
		};
		v.onclick = () => {
			if (!v.classList.contains("zoomed")) closeViewer();
		};
		// Swipe sideways for the next image, down to close; the picture follows the finger.
		let touch = null;
		const drag = (dx, dy) => {
			img.style.transform = dx || dy ? `translate(${dx}px, ${Math.max(0, dy)}px)` : "";
			v.style.setProperty("--pull", String(Math.min(1, Math.max(0, dy) / 300)));
		};
		v.addEventListener("touchstart", (e) => {
			touch = e.touches.length === 1 && !v.classList.contains("zoomed") ? { x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, dy: 0 } : null;
			if (touch) img.classList.add("dragging");
		}, { passive: true });
		v.addEventListener("touchmove", (e) => {
			if (!touch || e.touches.length !== 1) return;
			touch.dx = e.touches[0].clientX - touch.x;
			touch.dy = e.touches[0].clientY - touch.y;
			const sideways = Math.abs(touch.dx) > Math.abs(touch.dy);
			drag(sideways && count > 1 ? touch.dx : 0, sideways ? 0 : touch.dy);
		}, { passive: true });
		const release = () => {
			if (!touch) return;
			const { dx, dy } = touch;
			touch = null;
			img.classList.remove("dragging");
			drag(0, 0);
			if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) && count > 1) show(index + (dx < 0 ? 1 : -1));
			else if (dy > 90 && dy > Math.abs(dx)) closeViewer();
		};
		v.addEventListener("touchend", release);
		v.addEventListener("touchcancel", release);
		v.append(stage, close);
		if (count > 1) v.append(counter, prev, next);
		viewer = { node: v, opener: document.activeElement, step: (d) => count > 1 && show(index + d) };
		document.body.appendChild(v);
		show(index);
		close.focus({ preventScroll: true });
	}
	function closeViewer() {
		if (!viewer) return;
		const { node, opener } = viewer;
		viewer = null;
		node.remove();
		opener?.focus?.({ preventScroll: true });
	}

	function attachToolResult(item) {
		const card = document.getElementById(`t-${item.id}`);
		if (!card || !card.closest("#transcript")) return false;
		fillToolResult(card, item);
		return true;
	}

	/** Moves standalone tool-result items into their call cards (snapshot renders them as separate items). */
	function linkToolResults() {
		for (const res of [...document.querySelectorAll("#transcript > .tool[id^='i-']")]) {
			const id = res.id.slice(2);
			const card = document.getElementById(`t-${id}`);
			if (!card || card === res || !card.closest("#transcript")) continue;
			setState(card, stateOf(res));
			const result = res.querySelector(".result");
			if (result) {
				card.querySelectorAll(".result").forEach((n) => n.remove());
				card.querySelector(".tbody").appendChild(result);
			}
			res.remove();
		}
	}

	function diffNode(text) {
		const pre = scrollBox(el("pre", "out diff"));
		for (const line of text.split("\n")) {
			const c = line[0];
			const span = el("span", c === "+" ? "a" : c === "-" ? "d" : c === "@" ? "h" : "", line || " ");
			if (!span.className) {
				pre.append(document.createTextNode(`${line}\n`));
				continue;
			}
			pre.appendChild(span);
		}
		return pre;
	}

	// Live tool state (between tool_start and the result item).
	function toolStart(id, name, title, output) {
		let card = document.getElementById(`t-${id}`);
		if (!card) {
			card = toolCard(id, name, title, "");
			$("liveTools").appendChild(card);
		}
		setState(card, "run");
		if (output) toolUpdate(id, output);
	}
	function toolUpdate(id, output) {
		const card = document.getElementById(`t-${id}`);
		if (!card) return;
		let live = card.querySelector(".live");
		if (!live) {
			live = scrollBox(el("pre", "out live"));
			card.querySelector(".tbody").appendChild(live);
			card.open = true;
		}
		live.textContent = output;
		live.scrollTop = live.scrollHeight;
	}
	function toolEnd(id, isError) {
		const card = document.getElementById(`t-${id}`);
		if (!card) return;
		setState(card, isError ? "err" : "ok");
		card.querySelector(".live")?.remove();
		card.open = isError;
		if (card.parentElement === $("liveTools")) $("transcript").appendChild(card);
	}

	let streamRaf = 0;
	function scheduleStreamRender() {
		if (streamRaf) return;
		streamRaf = setTimeout(() => {
			streamRaf = 0;
			if (!S.view?.stream) return;
			renderStream();
			refreshWork();
			if (following()) scrollToBottom();
			else updateNav();
		}, 80);
	}
	/**
	 * Draws the streaming message in place: each block is a child marked with its index and the text
	 * length it shows, and only blocks whose text grew are redrawn. Thinking is drawn only while it is
	 * open, so a collapsed "Thinking" row costs nothing and stays the same node under the reader's tap.
	 * The node is found by id each time: after a reset (`loadCurrent()`) it is built afresh.
	 */
	function renderStream() {
		const s = S.view?.stream;
		if (!s) return;
		const id = `i-${s.key}`;
		let node = document.getElementById(id);
		if (!node) {
			node = el("div", "msg assistant");
			node.id = id;
			$("transcript").appendChild(node);
		}
		for (const [i, b] of s.blocks.entries()) {
			if (!b) continue;
			let part = node.querySelector(`:scope > [data-i="${i}"]`);
			if (part && part.dataset.t !== b.t) {
				part.remove();
				part = null;
			}
			const len = String(b.text.length);
			if (part?.dataset.len === len) continue;
			if (b.t === "thinking") {
				if (!part) {
					part = thinkingNode("", true);
					// Opening it draws what pi has thought so far; later deltas follow while it stays open.
					part.addEventListener("toggle", () => part.open && S.view?.stream === s && renderStream());
				}
				// Live thinking is plain text, and only what's new is appended: re-parsing tens of KB of
				// Markdown every tick would bring the lag back. The finished message shows it formatted.
				if (part.open) {
					let live = part.querySelector(":scope > .thinking-live");
					let shown = Number(part.dataset.len || 0);
					if (!live || shown > b.text.length) {
						live?.remove();
						part.appendChild((live = el("div", "md thinking-live")));
						shown = 0;
					}
					live.append(b.text.slice(shown));
					part.dataset.len = len;
				}
			} else {
				const next = b.t === "text" ? mdNode(b.text) : toolCard(`stream-${s.key}-${i}`, b.name || "tool", "", b.text.slice(-1500));
				if (b.t !== "text") setState(next, "run");
				next.dataset.len = len;
				if (part) part.replaceWith(next);
				part = next;
			}
			part.dataset.i = String(i);
			part.dataset.t = b.t;
			if (!part.isConnected) node.insertBefore(part, [...node.children].find((c) => Number(c.dataset.i) > i) ?? null);
		}
	}

	// Markdown is rendered by web/md.js, which escapes everything first.
	/** Markdown as an element: a chat message, or with `render: PiMd.doc` a whole document. */
	function mdNode(text, render = window.PiMd.chat) {
		const div = el("div", "md");
		div.innerHTML = render(String(text || ""));
		for (const p of div.querySelectorAll("pre, table")) p.tabIndex = 0;
		return div;
	}

	// ── header, prompts, composer ──────────────────────────────────────────────────
	/** A session's name, with its computer when there are several ("api on hetzner-box"). */
	function sessionLabel(agent) {
		const name = agentName(agent);
		return several() && machineName(agent) ? `${name} on ${machineName(agent)}` : name;
	}

	/**
	 * Speech (realtime calls, speech, recognition, voices) runs where the credentials are: the
	 * session's own computer first, then any other online computer that can, through one of its sessions.
	 */
	async function speechCall(m, p, agent = S.current) {
		const home = fleet.machineOf(agent);
		const others = fleet.machines.filter((x) => x.id !== home && x.state === "online").map((x) => fleet.agentsOf(x.id)[0]).filter(Boolean);
		const tries = [agent, ...others].filter(Boolean);
		let last;
		for (const a of tries) {
			try {
				return await fleet.call(a, m, p || {});
			} catch (e) {
				last = e;
				// Only "this computer can't do speech" moves on; anything else is a real answer.
				if (!/unavailable|not set up|no speech|no recogni|api key|sign.?in/i.test(String(e?.message))) throw e;
			}
		}
		throw last || new Error("no computer can do speech");
	}

	function agentName(agent) {
		return S.agents.get(agent)?.name || "pi";
	}

	function shortPath(p) {
		const parts = String(p || "").split("/").filter(Boolean);
		return parts.length > 2 ? `…/${parts.slice(-2).join("/")}` : p || "";
	}

	/** One line under the session name that says what is going on. */
	function statusLine(info) {
		const ask = [...(S.prompts.get(info.agent)?.values() || [])][0];
		if (ask) return { text: `Needs you · ${ask.title}`, cls: "waiting" };
		if (info.status === "waiting") return { text: "Needs you in the terminal", cls: "waiting" };
		if (info.compacting) return { text: `Compacting context · ${elapsed(Date.now() - info.compacting.since)}${info.queued ? " · message queued" : ""}`, cls: "working" };
		if (info.status === "working") return { text: `Working${info.since ? ` · ${elapsed(Date.now() - info.since)}` : ""}${info.queued ? " · message queued" : ""}`, cls: "working" };
		const bits = [info.task || shortPath(info.cwd)];
		if (info.context?.percent != null) bits.push(`${Math.round(info.context.percent)}% context`);
		if (info.cost) bits.push(`$${info.cost.toFixed(2)}`);
		return { text: bits.filter(Boolean).join(" · "), cls: "" };
	}

	function workLine(info) {
		if (info.compacting) return `Compacting context · ${elapsed(Date.now() - info.compacting.since)}${info.queued ? " · message queued" : ""}`;
		return `${phase()}${info.since ? ` · ${elapsed(Date.now() - info.since)}` : ""}${info.queued ? " · message queued" : ""}`;
	}

	function setHeader() {
		const info = S.agents.get(S.current);
		const dot = $("statusDot");
		$("menuBtn").hidden = !S.device;
		const others = sortedAgents().filter((a) => a.agent !== S.current && urgency(a) === 0).length;
		$("top").classList.toggle("bare", !S.device);
		if (!info) {
			$("sessionName").textContent = S.device ? (S.agents.size ? "Choose a session" : "pi mobile") : "pi mobile";
			const sub = $("sessionSub");
			sub.textContent = several() ? `${fleet.machines.length} computers` : S.device?.host || "";
			sub.className = "session-sub";
			dot.className = "dot gone";
			$("modelBtn").hidden = true;
			$("sessionBtn").setAttribute("aria-label", "Sessions");
			updateTitle();
			return;
		}
		$("sessionName").textContent = info.name;
		// While its pi may be starting a new session, the last status is no longer true.
		const line = S.leaving.has(S.current) ? { text: "Reconnecting…", cls: "" } : statusLine(info);
		const sub = $("sessionSub");
		// With several computers, say which one this session runs on.
		const where = several() ? machineName(S.current) : "";
		sub.textContent = where ? `${where} · ${line.text}` : line.text;
		sub.className = `session-sub ${line.cls}`;
		dot.className = `dot ${S.leaving.has(S.current) ? "gone" : line.cls || info.status}`;
		$("sessionBtn").setAttribute("aria-label", `${info.name}${where ? ` on ${where}` : ""}: ${line.text}. Switch session${others ? `, ${others} other${others > 1 ? "s" : ""} need you` : ""}`);
		const mb = $("modelBtn");
		if (info.model) {
			mb.innerHTML = `<span class="label">${esc(shortModel(info.model.name || info.model.id))}</span>`;
			mb.setAttribute("aria-label", `Model ${info.model.name || info.model.id}${info.thinking ? `, thinking ${info.thinking}` : ""}. Change`);
			mb.hidden = false;
		} else mb.hidden = true;
		updateComposer();
		updateTitle();
		renderCompacting();
	}

	function shortModel(name) {
		return String(name).replace(/\s*\(.*\)\s*$/, "").replace(/^Claude\s+/, "");
	}

	// Elapsed times tick while something runs.
	setInterval(() => {
		const info = S.agents.get(S.current);
		if ((info?.status === "working" || info?.compacting) && !S.leaving.has(S.current)) {
			const line = statusLine(info);
			$("sessionSub").textContent = line.text;
			$("workText").textContent = workLine(info);
		}
	}, 1000);

	function updateTitle() {
		let waiting = 0;
		for (const m of S.prompts.values()) waiting += m.size;
		const info = S.agents.get(S.current);
		document.title = `${waiting ? `(${waiting}) ` : ""}${info ? info.name : "pi mobile"}`;
	}

	const answered = new Map();
	function renderPrompts(endEv) {
		const box = $("prompts");
		const map = S.prompts.get(S.current) || new Map();
		if (endEv && answered.has(endEv.id)) answered.delete(endEv.id);
		else if (endEv && endEv.by === "terminal") toast("Answered in the terminal");
		box.replaceChildren(...[...map.values()].map(promptNode));
		updateComposer();
	}

	function promptNode(p) {
		const card = el("div", "prompt");
		card.setAttribute("role", "group");
		card.setAttribute("aria-label", `pi asks: ${p.title}`);
		const eyebrow = el("div", "eyebrow");
		eyebrow.append(icon("alert"), "pi asks");
		card.append(eyebrow, el("div", "ptitle", p.title));
		if (p.message) card.appendChild(el("div", "pmsg", p.message));
		const answer = async (value, btn) => {
			card.querySelectorAll("button,input").forEach((b) => (b.disabled = true));
			answered.set(p.id, true);
			try {
				await call("answer", { id: p.id, value });
			} catch (e) {
				answered.delete(p.id);
				toast(e.message, "error");
				card.querySelectorAll("button,input").forEach((b) => (b.disabled = false));
			}
		};
		const act = el("div", "pact");
		if (p.kind === "confirm") {
			// Irreversible actions are red and say so, the same as in voice mode.
			const destructive = !!window.PiVoiceCore?.isDestructive?.(p);
			const yes = el("button", destructive ? "danger" : "primary", destructive ? "Yes, do it" : "Yes");
			const no = el("button", "", "No");
			yes.onclick = () => answer(true);
			no.onclick = () => answer(false);
			act.append(yes, no);
		} else if (p.kind === "select") {
			act.classList.add("col");
			for (const o of p.options || []) {
				const b = el("button");
				b.append(el("span", "", o), icon("chev-right"));
				b.onclick = () => answer(o);
				act.appendChild(b);
			}
			const cancel = el("button", "ghost", "Cancel");
			cancel.onclick = () => answer(undefined);
			act.appendChild(cancel);
		} else {
			const input = el("input");
			input.placeholder = p.placeholder || "";
			input.enterKeyHint = "send";
			card.appendChild(input);
			const ok = el("button", "primary", "Submit");
			const cancel = el("button", "", "Cancel");
			ok.onclick = () => answer(input.value);
			cancel.onclick = () => answer(undefined);
			input.onkeydown = (e) => {
				if (e.key === "Enter") ok.click();
			};
			act.append(ok, cancel);
		}
		card.appendChild(act);
		const foot = el("div", "pfoot");
		const footText = el("span", "", "Also open in the terminal · first answer wins");
		foot.append(icon("terminal"), footText);
		if (p.expiresAt) {
			const tick = () => {
				const s = Math.max(0, Math.round((p.expiresAt - Date.now()) / 1000));
				footText.textContent = `First answer wins · times out in ${s}s`;
				if (s > 0 && card.isConnected) setTimeout(tick, 1000);
			};
			tick();
		}
		card.appendChild(foot);
		return card;
	}

	function updateComposer() {
		const info = S.agents.get(S.current);
		$("composer").hidden = !S.device || !info;
		placeCite(); // nowhere to cite into without a composer
		const free = !S.leaving.has(S.current) && !(S.prompts.get(S.current)?.size > 0);
		const working = free && info?.status === "working";
		const busy = working || (free && !!info?.compacting);
		$("workBar").hidden = !busy;
		// Compacting between runs: nothing to stop or steer, only what is happening.
		$("workBar").classList.toggle("only", busy && !working);
		if (busy) $("workText").textContent = workLine(info);
		$("modeSteer").setAttribute("aria-pressed", String(S.mode !== "followUp"));
		$("modeQueue").setAttribute("aria-pressed", String(S.mode === "followUp"));
		$("input").placeholder = working ? (S.mode === "followUp" ? "Queue a follow-up" : "Steer pi") : info ? `Message ${info.name}` : "Message pi";
		$("sendBtn").disabled = S.sending || !S.online || S.leaving.has(S.current);
		updateSend();
	}

	/**
	 * While a message travels (large attachments take a while), Send turns into a spinner that says
	 * "Sending…", and what is being sent holds still: the text, the attachments, + and the mic wait until
	 * pi has it (a draft's pills and text too), so nothing typed, said or attached meanwhile is lost or sent twice.
	 */
	function sending(on) {
		S.sending = on;
		const btn = $("sendBtn");
		btn.classList.toggle("sending", on);
		btn.setAttribute("aria-label", on ? "Sending…" : "Send");
		if (on) btn.setAttribute("aria-busy", "true");
		else btn.removeAttribute("aria-busy");
		$("input").readOnly = on;
		$("attachBtn").disabled = on;
		$("micBtn").disabled = on;
		for (const x of $("attachments").querySelectorAll(".att-x")) x.disabled = on;
		window.PiDraft?.sending?.(on);
		updateComposer();
	}

	/**
	 * The composer's last button: voice mode while there's nothing to send, Send once there is (text,
	 * an image, a draft), in the same spot, so the two never show together and each is the one primary.
	 */
	function updateSend() {
		const send = $("sendBtn");
		const voice = $("voiceBtn");
		const draft = !!window.PiDraft?.open();
		const something = draft || !!($("input").value.trim() || S.attachments.length);
		// While a draft is open in the composer, Send sends the draft (web/draft.js).
		send.classList.toggle("ready", draft ? window.PiDraft.canSend() : something);
		const had = document.activeElement;
		send.hidden = !something;
		voice.hidden = something || !S.device || !S.agents.get(S.current) || !voiceMode(S.current);
		// Keyboard focus follows the swap instead of falling back to the page.
		if (had === send && send.hidden) (voice.hidden ? $("input") : voice).focus({ preventScroll: true });
		else if (had === voice && voice.hidden) send.focus({ preventScroll: true });
	}

	/** Whether voice mode can talk with this session: its computer's voice config may turn it off. */
	function voiceMode(agent) {
		return !S.voiceOff.has(fleet.machineOf(agent));
	}

	/** After any change to the composer text, including dictation filling it in. */
	function autosize() {
		const t = $("input");
		t.style.height = "auto";
		t.style.height = `${Math.min(t.scrollHeight, window.innerHeight * 0.4)}px`;
		updateSend();
	}

	async function send() {
		if (S.sending) return;
		if (window.PiDraft?.open()) return window.PiDraft.send();
		const input = $("input");
		if (!input.value.trim() && !S.attachments.length && !reading.size) return;
		// Send turns the mic off: what is in the box is what goes, and a dictation finishing later would
		// fold the sent words into the box again.
		window.PiVoice?.stopDictation?.();
		// A file picked a moment ago may still be reading: it goes with the message, not after it.
		await attachmentsRead();
		const text = input.value;
		if (!text.trim() && !S.attachments.length) return;
		const sent = S.attachments.slice();
		if (!(await sendText(text, composerImages(), S.current, composerFiles()))) return;
		if (input.value === text) input.value = "";
		clearAttachments(sent);
		autosize();
		hideSuggest();
	}

	/** The images attached in the composer, as pi takes them (a draft sends them too). */
	const composerImages = () => S.attachments.filter((a) => a.kind === "image").map((a) => ({ data: a.data, mimeType: a.mimeType }));
	/** The other files attached in the composer; pi's computer saves them and pi reads them from there. */
	const composerFiles = () =>
		S.attachments.filter((a) => a.kind === "file").map((a) => ({ name: a.name, mimeType: a.mimeType, data: a.data }));
	/** Removes the composer's attachments once sent: `sent` only, when given (others came in meanwhile). */
	function clearAttachments(sent) {
		// In place: a file still being read holds this list and adds itself to it.
		const kept = sent ? S.attachments.filter((a) => !sent.includes(a)) : [];
		S.attachments.splice(0, S.attachments.length, ...kept);
		renderAttachments();
		updateSend();
	}

	/** The composer's files still being read (`addFiles` with the composer's list). */
	const reading = new Set();
	/** Waits, showing Send's spinner, for files still being read into the composer. */
	async function attachmentsRead() {
		if (!reading.size) return;
		sending(true);
		try {
			while (reading.size) await Promise.allSettled([...reading]);
		} finally {
			sending(false);
		}
	}

	/** Sends a message to pi (the composer's text, or a draft); true once pi has it, else an error toast. */
	async function sendText(text, images = [], agent = S.current, files = []) {
		// An older pi-mobile ignores files: say so rather than send the message without them.
		const machine = fleet.machineOf(agent);
		if (files.length && machine && !S.features.get(machine)?.has("files")) {
			toast(`${fleet.get(machine)?.name || "That computer"} runs an older pi-mobile; update it to send files`, "error");
			return false;
		}
		sending(true);
		try {
			const r = await call("send", { text, images, files, mode: S.mode }, agent);
			if (r.delivered === "steer") toast("Steering message queued");
			else if (r.delivered === "followUp") toast("Follow-up queued");
			else if (r.delivered === "command") toast("Command sent");
			return true;
		} catch (e) {
			toast(e.message, "error");
			return false;
		} finally {
			sending(false);
		}
	}

	// ── attachments ────────────────────────────────────────────────────────────────
	// Images are downscaled to a small JPEG; any other file goes as it is, up to these sizes (bytes).
	// Keep them in step with ATTACHED_FILE_MAX / ATTACHED_TOTAL_MAX in src/protocol.ts: the total, images
	// included, is what fits the hub's request limit once base64'd and sealed (×16/9).
	const FILE_MAX = 10 * 1024 * 1024;
	const FILES_TOTAL_MAX = 20 * 1024 * 1024;
	// What travels: a message's own attachments in an edit (`orig`) are on pi's computer already.
	const attachedBytes = (list) => list.reduce((n, a) => n + (a.orig !== undefined ? 0 : (a.size ?? Math.ceil((a.data.length * 3) / 4))), 0);
	const tooMuch = (f, size, list) => {
		if (attachedBytes(list) + size <= FILES_TOTAL_MAX) return false;
		toast(`${f.name} doesn't fit: attachments can be 20 MB together`, "error");
		return true;
	};

	/** Attaches picked or pasted files to `list` (the composer's, or an edit's), then `render`s it. */
	function addFiles(files, list = S.attachments, render = renderAttachments) {
		const done = readFiles(files, list, render);
		if (list === S.attachments) {
			reading.add(done);
			done.finally(() => reading.delete(done));
		}
		return done;
	}

	async function readFiles(files, list, render) {
		for (const f of files) {
			if (f.type.startsWith("image/")) {
				try {
					const img = await downscale(f);
					// Checked after the await, against what is attached by then (another pick may have added some).
					if (!tooMuch(f, Math.ceil((img.data.length * 3) / 4), list)) list.push(img);
					continue;
				} catch {
					// An image this browser can't draw (HEIC, say) goes as a file; pi's computer may read it.
				}
			}
			if (f.size > FILE_MAX) {
				toast(`${f.name} is larger than 10 MB`, "error");
				continue;
			}
			if (tooMuch(f, f.size, list)) continue;
			try {
				const data = await base64(f);
				if (!tooMuch(f, f.size, list)) {
					list.push({ kind: "file", name: f.name || "file", mimeType: f.type || "application/octet-stream", size: f.size, data });
				}
			} catch (e) {
				toast(`Could not read ${f.name}: ${e.message}`, "error");
			}
		}
		render();
	}

	function base64(file) {
		return new Promise((resolve, reject) => {
			const r = new FileReader();
			r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
			r.onerror = () => reject(r.error || new Error("unreadable file"));
			r.readAsDataURL(file);
		});
	}

	function fileSize(n) {
		if (n < 1024) return `${n} B`;
		if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
		return `${(n / 1024 / 1024).toFixed(1)} MB`;
	}

	/** A file's chip: icon, name and (in the composer) its size. */
	function fileChip(name, size) {
		const c = el("div", "file-chip");
		const t = el("span", "file-chip-text");
		t.appendChild(el("span", "file-chip-name", name));
		if (size !== undefined) t.appendChild(el("span", "file-chip-size", fileSize(size)));
		c.append(icon("file"), t);
		return c;
	}

	function downscale(file, max = 1600) {
		return new Promise((resolve, reject) => {
			const url = URL.createObjectURL(file);
			const img = new Image();
			img.onload = () => {
				const scale = Math.min(1, max / Math.max(img.width, img.height));
				const c = document.createElement("canvas");
				c.width = Math.round(img.width * scale);
				c.height = Math.round(img.height * scale);
				c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
				URL.revokeObjectURL(url);
				const dataUrl = c.toDataURL("image/jpeg", 0.85);
				resolve({ kind: "image", preview: dataUrl, data: dataUrl.split(",")[1], mimeType: "image/jpeg" });
			};
			img.onerror = () => reject(new Error("unsupported image"));
			img.src = url;
		});
	}

	/**
	 * The strip of attachments with their remove buttons: the composer's, or an edit's (`list`, shown in
	 * `box`, `after` called on each change). An image still loading from pi's computer has `load`.
	 */
	function renderAttachments(box = $("attachments"), list = S.attachments, after = updateSend) {
		box.replaceChildren(
			...list.map((a, i) => {
				const w = el("div", "att");
				const n = list.filter((b) => b.kind === a.kind).indexOf(a) + 1;
				const several = list.filter((b) => b.kind === a.kind).length > 1;
				let thumb;
				if (a.kind === "file") {
					thumb = fileChip(a.name, a.size);
				} else {
					thumb = el("img");
					if (a.preview) thumb.src = a.preview;
					else
						a.load?.then(
							(src) => (thumb.src = src),
							() => thumb.classList.add("missing"),
						);
					thumb.alt = several ? `Attached image ${n}` : "Attached image";
				}
				// A 44 px target over the thumbnail's corner; the visible 24 px disc sits in its top-right.
				const x = el("button", "att-x");
				x.disabled = list === S.attachments && !!S.sending;
				const face = el("span", "att-x-face");
				face.appendChild(icon("x"));
				x.appendChild(face);
				x.setAttribute("aria-label", a.kind === "file" ? `Remove ${a.name}` : several ? `Remove image ${n}` : "Remove image");
				x.onclick = () => {
					list.splice(i, 1);
					renderAttachments(box, list, after);
					// The button is gone with its attachment: keep focus in the strip, or on what follows it.
					(box.querySelectorAll(".att-x")[Math.min(i, list.length - 1)] || box.nextElementSibling)?.focus({ preventScroll: true });
				};
				w.append(thumb, x);
				return w;
			}),
		);
		box.hidden = !list.length;
		after();
	}

	// ── slash command suggestions ──────────────────────────────────────────────────
	async function suggest() {
		const v = $("input").value;
		const m = /^\/(\S*)$/.exec(v);
		if (!m) return hideSuggest();
		if (!S.commands) {
			S.commands = [];
			try {
				S.commands = await call("commands");
			} catch {}
		}
		const q = m[1].toLowerCase();
		const hits = S.commands.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 30);
		const box = $("suggest");
		if (!hits.length) return hideSuggest();
		box.replaceChildren(
			...hits.map((c) => {
				const b = el("button");
				b.setAttribute("role", "option");
				b.append(el("span", "cmd", `/${c.name}`), el("span", "desc", c.description));
				b.onclick = () => {
					$("input").value = `/${c.name} `;
					hideSuggest();
					$("input").focus();
				};
				return b;
			}),
		);
		box.hidden = false;
	}
	function hideSuggest() {
		$("suggest").hidden = true;
	}

	// ── sheets ─────────────────────────────────────────────────────────────────────
	let sheetOpener = null;
	/** Runs when the current sheet goes away (closed or replaced), e.g. to turn the camera off. */
	let sheetGone = null;
	function endSheet() {
		const f = sheetGone;
		sheetGone = null;
		f?.();
	}
	/** Bottom sheet. `head` gives it a title (and subtitle) with a close button. */
	function openSheet(build, head) {
		endSheet();
		const body = $("sheetBody");
		body.replaceChildren();
		if (head) {
			const h = el("div", "sheet-head");
			const g = el("div", "grow");
			const t = el("h2", "", head.title);
			t.id = "sheetTitle";
			t.tabIndex = -1;
			g.appendChild(t);
			if (head.subtitle) g.appendChild(el("div", "subtitle", head.subtitle));
			const x = el("button", "sheet-close");
			x.setAttribute("aria-label", "Close");
			x.appendChild(icon("x"));
			x.onclick = closeSheet;
			h.append(g, x);
			body.appendChild(h);
		}
		build(body);
		const panel = $("sheet").querySelector(".sheet-panel");
		panel.className = `sheet-panel${head?.cls ? ` ${head.cls}` : ""}`;
		if (head) panel.setAttribute("aria-labelledby", "sheetTitle");
		else panel.removeAttribute("aria-labelledby");
		if ($("sheet").hidden) sheetOpener = document.activeElement;
		$("sheet").hidden = false;
		placeCite(); // the Cite pill gives way to a sheet
		panel.scrollTop = 0;
		// A sheet that opened by itself (an offer from another computer) starts at its title, so nothing
		// looks pre-selected; one you opened starts at its first control, unless that would only bring up
		// the keyboard over what you came for (`focusTitle`: the session sheet's Close).
		const first =
			head?.unprompted || head?.focusTitle
				? $("sheetTitle")
				: (head?.focusSel && panel.querySelector(head.focusSel)) || panel.querySelector(".row, .btn, input, button:not(.sheet-close)") || panel.querySelector("button");
		first?.focus({ preventScroll: true });
	}
	function closeSheet() {
		if ($("sheet").hidden) return;
		endSheet();
		$("sheet").hidden = true;
		placeCite(); // and comes back for a selection still there
		sheetOpener?.focus?.({ preventScroll: true });
		sheetOpener = null;
	}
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

	/** How the session list is ordered: "status" (Needs you → Working → Idle), "recent" or "name". */
	const SORTS = [
		["status", "Status"],
		["recent", "Recent"],
		["name", "Name"],
	];
	function sessionSort() {
		const v = store.get(SORT_KEY);
		return SORTS.some(([k]) => k === v) ? v : "status";
	}
	/** A short "how long ago" for the session list: "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago". */
	function ago(ts) {
		const min = Math.floor((Date.now() - ts) / 60000);
		if (min < 1) return "just now";
		if (min < 60) return `${min} min ago`;
		const h = Math.floor(min / 60);
		if (h < 24) return `${h} h ago`;
		const d = Math.floor(h / 24);
		return d === 1 ? "yesterday" : `${d} days ago`;
	}
	const STATUS_WORDS = ["Needs you", "Working", "Idle"];
	const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
	/**
	 * Whether a session matches the session list's search: its name, task, folder, last reply or computer.
	 * The folder is its last two parts, as the row shows it: the whole path ("/Users/you/work/…") would
	 * match "you" or "work" in every session.
	 */
	function sessionMatches(a, q) {
		if (!q) return true;
		const folder = String(a.cwd || "").split(/[\\/]/).filter(Boolean).slice(-2).join("/");
		const hay = [a.name, a.task, folder, a.last, several() ? machineName(a.agent) : ""].filter(Boolean).join("\n").toLocaleLowerCase();
		return q
			.toLocaleLowerCase()
			.split(/\s+/)
			.filter(Boolean)
			.every((w) => hay.includes(w));
	}

	/** One session in the list: the row opens it, ⋯ beside it (a sibling, not nested) renames or closes it. */
	function sessionRow(g, a, { recent }) {
		const asks = [...(S.prompts.get(a.agent)?.values() || [])];
		let extra;
		if (asks.length) extra = el("span", "ask", asks[0].title);
		else if (a.status === "waiting") extra = el("span", "ask", "Waiting for input in the terminal");
		else if (a.last) extra = el("span", "last", a.last);
		const trail = el("span", "");
		trail.style.display = "contents";
		if (asks.length) trail.appendChild(el("span", "badge", String(asks.length)));
		trail.appendChild(a.agent === S.current ? icon("check", "check") : icon("chev-right", "trail"));
		const where = several() ? machineName(a.agent) : "";
		const when = recent && a.active ? ago(a.active) : "";
		const status = STATUS_WORDS[urgency(a)].toLowerCase();
		const wrap = el("div", `row-wrap${a.agent === S.current ? " current" : ""}`);
		wrap.dataset.agent = a.agent;
		g.appendChild(wrap);
		row(wrap, {
			lead: el("span", `lead dot ${dotState(a)}`),
			title: a.name,
			sub: [where, when, a.task || shortPath(a.cwd)].filter(Boolean).join(" · "),
			extra,
			trail,
			cls: a.agent === S.current ? "current" : "",
			label: `${a.name}${where ? ` on ${where}` : ""}, ${status}${when ? `, active ${when}` : ""}${a.task ? `: ${a.task}` : ""}`,
			onclick: () => {
				closeSheet();
				openAgent(a.agent);
			},
		});
		const more = el("button", "row-more");
		more.appendChild(icon("more"));
		more.setAttribute("aria-label", `Rename or close ${a.name}`);
		more.setAttribute("aria-haspopup", "dialog");
		more.onclick = () => sessionSheet(a.agent);
		wrap.appendChild(more);
	}

	/**
	 * The session list: sorted by status (Needs you → Working → Idle), recent activity or name, and
	 * searchable once it's long. The list scrolls by itself, so New session stays in reach under it, and
	 * it stays true while open (info events, a session leaving), keeping what you typed.
	 */
	function sessionsSheet() {
		let sort = sessionSort();
		let query = "";
		let drawn = "";
		openSheet(
			(body) => {
				const controls = el("div", "sessions-controls");
				const list = el("div", "sessions-list");
				list.id = "sessionsList";
				body.append(controls, list);
				const seg = el("div", "seg wide");
				seg.setAttribute("role", "group");
				seg.setAttribute("aria-label", "Sort sessions");
				seg.style.gridTemplateColumns = `repeat(${SORTS.length}, 1fr)`;
				for (const [key, label] of SORTS) {
					const b = el("button", "", label);
					b.dataset.sort = key;
					b.setAttribute("aria-pressed", String(key === sort));
					b.onclick = () => {
						sort = key;
						store.set(SORT_KEY, key);
						for (const x of seg.children) x.setAttribute("aria-pressed", String(x.dataset.sort === key));
						list.scrollTop = 0;
						draw();
					};
					seg.appendChild(b);
				}
				const search = el("label", "sheet-search");
				search.appendChild(icon("search"));
				const input = el("input");
				input.type = "search";
				input.placeholder = "Search sessions";
				input.setAttribute("aria-label", "Search sessions");
				input.setAttribute("aria-controls", "sessionsList");
				input.autocomplete = "off";
				input.spellcheck = false;
				input.enterKeyHint = "search";
				input.oninput = () => {
					// The sheet keeps its height while you search, so its top doesn't jump under your typing.
					if (!list.style.minHeight) list.style.minHeight = `${list.clientHeight}px`;
					query = input.value.trim();
					list.scrollTop = 0;
					draw();
				};
				// Escape with words in the field clears them; only an empty field lets Escape close the sheet.
				input.addEventListener("keydown", (e) => {
					if (e.key !== "Escape" || !input.value) return;
					e.preventDefault();
					e.stopPropagation();
					input.value = "";
					input.oninput();
				});
				search.appendChild(input);
				// What a search found, for screen readers: the list changes without moving focus.
				const found = el("p", "sr-only");
				found.setAttribute("role", "status");
				controls.append(seg, search, found);
				const add = el("button", "btn");
				add.append(icon("plus"), "New session");
				add.onclick = () => newSessionSheet();
				body.appendChild(add);

				function draw() {
					const all = sortedAgents();
					// Sorting a single session is no choice; searching a short list is no help.
					seg.hidden = all.length < 2;
					search.hidden = all.length < 5 && !query;
					controls.hidden = seg.hidden && search.hidden;
					add.hidden = !all.some((a) => a.herdr);
					const shown = all.filter((a) => sessionMatches(a, query));
					const groups =
						sort === "status"
							? STATUS_WORDS.map((name, u) => [name, shown.filter((a) => urgency(a) === u)])
							: [["", sort === "name" ? [...shown].sort(byName) : [...shown].sort((a, b) => (b.active || 0) - (a.active || 0) || byName(a, b))]];
					// A computer that can't be reached says so, instead of its sessions silently vanishing.
					const away = query ? [] : fleet.machines.filter((m) => m.state !== "online" && m.state !== "connecting");
					// Redraw only what changed: a row replaced under a finger loses its tap.
					const asks = (a) => [...(S.prompts.get(a.agent)?.values() || [])].map((p) => p.title);
					const sig = JSON.stringify([
						sort,
						query,
						S.current,
						several(),
						groups.map(([n, l]) => [n, l.map((a) => [a.agent, a.name, dotState(a), a.task, a.cwd, a.last, sort === "recent" && a.active ? ago(a.active) : "", asks(a), machineName(a.agent)])]),
						away.map((m) => [m.id, m.name, awayLine(m)]),
					]);
					if (sig === drawn) return;
					drawn = sig;
					const said = !query ? "" : !shown.length ? "No session matches" : shown.length === 1 ? "1 session" : `${shown.length} sessions`;
					if (found.textContent !== said) found.textContent = said;
					// Focus inside the list follows its session across the redraw.
					const focused = list.contains(document.activeElement) ? document.activeElement : null;
					const keep = focused && { agent: focused.closest(".row-wrap")?.dataset.agent, more: focused.classList.contains("row-more") };
					const top = list.scrollTop;
					list.replaceChildren();
					if (!all.length) list.appendChild(el("p", "note", "No pi session is shared right now. Run /remote in pi on your computer."));
					else if (!shown.length) list.appendChild(el("p", "note", `No session matches “${query}”.`));
					for (const [name, rows] of groups) {
						if (!rows.length) continue;
						if (name) section(list, name, rows.length);
						const g = group(list);
						for (const a of rows) sessionRow(g, a, { recent: sort === "recent" });
					}
					if (away.length) {
						section(list, "Offline", away.length);
						const g = group(list);
						for (const m of away) row(g, { lead: el("span", "lead dot gone"), title: m.name || "Computer", sub: awayLine(m), cls: "plain", onclick: () => machineSheet(m.id) });
					}
					list.scrollTop = top;
					if (keep?.agent) {
						const wrap = [...list.querySelectorAll(".row-wrap")].find((w) => w.dataset.agent === keep.agent);
						(wrap?.querySelector(keep.more ? ".row-more" : ".row") || list.querySelector(".row") || input).focus({ preventScroll: true });
					}
				}
				liveSheet(draw);
				// "9 min ago" keeps up while the list is open; the redraw is skipped when no label changed.
				const tick = setInterval(() => sort === "recent" && draw(), 60_000);
				const gone = sheetGone;
				sheetGone = () => {
					clearInterval(tick);
					gone?.();
				};
			},
			{
				title: "Sessions",
				subtitle: several() ? `On ${fleet.machines.length} computers` : `On ${S.device?.host || "your computer"}`,
				cls: "col",
				// The first session, as before: focusing the search would bring up the keyboard over the list.
				focusSel: ".sessions-list .row",
			},
		);
	}

	/** The last session on a computer isn't quit by `/close`: it starts a new session instead. */
	function lastOnComputer(agent) {
		return fleet.agentsOf(fleet.machineOf(agent)).length <= 1;
	}
	/** What Close does to this session, in each place it's offered (session sheet, menu, confirm). */
	function closeText(agent) {
		const a = S.agents.get(agent);
		const computer = machineName(agent) || S.device?.host || "your computer";
		if (lastOnComputer(agent))
			return {
				last: true,
				label: "Start a new session",
				icon: "refresh",
				short: `Last pi on ${computer}: it stays open`,
				confirm: `Start a new session in ${a?.name}? The last pi on ${computer} stays open so this phone can reach it.`,
				note: `This is the only pi on ${computer}, so it starts a new session instead of quitting. The old one stays on disk: /resume opens it.`,
			};
		const quits = `Quits pi on ${computer}${a?.herdr ? " and closes its herdr tab" : ""}`;
		return {
			last: false,
			label: "Close session",
			icon: "x",
			short: a?.herdr ? "Quits pi and closes its herdr tab" : quits,
			confirm: `Close ${a?.name}? This ${quits.charAt(0).toLowerCase()}${quits.slice(1)}.`,
			note: `${quits}. The session stays on disk: /resume opens it.`,
		};
	}
	/** Closes being sent, so a second tap (menu row, sheet button) doesn't send another. */
	const closingNow = new Set();
	/** Confirms, then runs `/close` in that session (stopping it first if busy). True once it was sent. */
	async function closeSession(agent) {
		const a = S.agents.get(agent);
		if (!a || closingNow.has(agent)) return false;
		const t = closeText(agent);
		const busy = a.status !== "idle" || S.prompts.get(agent)?.size;
		if (!confirm(`${t.confirm}${busy ? " It's working: this stops it first." : ""}`)) return false;
		closingNow.add(agent);
		try {
			// `/close` waits for pi to be idle: stop the run first, or it would wait for all of it.
			if (busy) await call("abort", {}, agent);
			if (!t.last) {
				S.closing.add(agent);
				// If it doesn't leave (pi decided otherwise), a later stop must still be reported.
				setTimeout(() => S.closing.delete(agent), 30_000);
			}
			await call("close", {}, agent);
			closeSheet();
			toast(t.last ? "Starting a new session…" : `Closing ${a.name}…`);
			return true;
		} catch (e) {
			S.closing.delete(agent);
			toast(e.message, "error");
			return false;
		} finally {
			closingNow.delete(agent);
		}
	}

	/** Whether the session on screen can go back to one of your messages (its computer knows `redo`). */
	function canRedo(agent = S.current) {
		const machine = agent && fleet.machineOf(agent);
		return !!machine && !!S.features.get(machine)?.has("redo");
	}

	/** One of your messages: send it again from there (as it was, or edited), or copy it. */
	function messageSheet(item, agent = S.current) {
		const a = S.agents.get(agent);
		if (!a) return;
		let again, edit, gone;
		openSheet(
			(body) => {
				const g = group(body);
				again = row(g, {
					lead: "refresh",
					title: "Redo from here",
					sub: " ",
					onclick: () => redoMessage(item, undefined, agent, again),
				});
				edit = row(g, { lead: "pencil", title: "Edit and redo", sub: "Change it, then send it from here", onclick: () => editMessageSheet(item, agent) });
				gone = el("p", "note sheet-gone");
				gone.setAttribute("role", "status");
				body.appendChild(gone);
				if (item.text) {
					row(g, {
						lead: "quote",
						title: "Cite",
						sub: "Quote it in your next message",
						onclick: () => {
							closeSheet();
							citeText(item.text);
						},
					});
				}
				if (item.text && navigator.clipboard) {
					row(g, {
						lead: "copy",
						title: "Copy",
						onclick: () =>
							navigator.clipboard.writeText(item.text).then(
								() => (closeSheet(), toast("Copied")),
								() => toast("Couldn't copy: this browser didn't allow it", "error"),
							),
					});
				}
				body.appendChild(el("p", "note", REDO_NOTE));
			},
			{ title: "Your message", subtitle: oneLine(item.text) || attachmentWords(item) },
		);
		// The session moves on while the sheet is open: its state, and whether the message is still there.
		liveSheet(() => {
			if (again.querySelector(".going")) return; // this redo is under way: pi going back is expected
			const s = S.agents.get(agent)?.status;
			const why = whyNotRedo(item, agent);
			again.querySelector(".sub").textContent =
				s === "waiting" ? "Answer pi's question first" : s === "working" ? "Stops pi, then sends this message again" : "Sends this message again";
			again.disabled = edit.disabled = !!why;
			gone.textContent = why;
			gone.hidden = !why;
		});
	}

	// ── documents ──────────────────────────────────────────────────────────────────
	// The Markdown files pi wrote or edited in a session (src/documents.ts): a list, and a reader.
	const canList = (agent = S.current) => !!agent && !!S.features.get(fleet.machineOf(agent))?.has("documents");
	const documentError = (e) => (/unknown request document/.test(e.message) ? "Update pi-mobile in that pi to read its documents on the phone." : `${e.message.charAt(0).toUpperCase()}${e.message.slice(1).replace(/\.?$/, ".")}`);
	/** Whether asking again could help. */
	const canRetry = (e) => e.message !== NOT_SHARED && !/unknown request/.test(e.message);
	const NOT_SHARED = "This session is no longer shared.";
	const documentSub = (d) => [d.gone && "Deleted", d.folder, d.ts && `edited ${ago(d.ts)}`].filter(Boolean).join(" · ");

	/**
	 * Keeps the open sheet true from the computer: `load` runs now, and again when the session moves on
	 * (`liveSheet`; another session's events don't count), one at a time and at most once a second. It gets `mine()`, to check after each await
	 * that its sheet is still the open one. Returns the refresh, for Try again.
	 */
	function loadedSheet(agent, load) {
		let busy = false;
		let again = false;
		const mine = () => sheetLive === refresh;
		async function refresh(from) {
			if (from && from !== agent) return;
			if (busy) return void (again = true);
			busy = true;
			again = false;
			await load(mine);
			if (again) await new Promise((r) => setTimeout(r, 1000));
			busy = false;
			if (again && mine()) refresh();
		}
		liveSheet(refresh);
		return refresh;
	}

	/** Every document of a session, latest change first. */
	function documentsSheet(agent = S.current) {
		let list, note, retry;
		let drawn = "";
		openSheet(
			(body) => {
				list = el("div", "documents");
				note = el("p", "note", "Loading documents…");
				note.setAttribute("role", "status");
				retry = el("button", "pill doc-retry", "Try again");
				retry.hidden = true;
				body.append(list, note, retry);
			},
			{ title: "Documents", subtitle: agentName(agent), focusTitle: true },
		);
		const refresh = loadedSheet(agent, async (mine) => {
			let docs;
			try {
				if (!S.agents.has(agent)) throw new Error(NOT_SHARED);
				docs = (await call("documents", {}, agent)).documents;
			} catch (e) {
				// What is listed stays, unless its session is gone; a passing failure is retried on the next event.
				if (!mine() || (drawn && S.agents.has(agent))) return;
				for (const r of list.querySelectorAll(".row")) r.disabled = true;
				drawn = ""; // drawn afresh, and working, once the session is back
				note.textContent = documentError(e);
				note.hidden = false;
				retry.hidden = !canRetry(e);
				return;
			}
			if (!mine()) return;
			note.textContent = "Markdown files pi writes in this session appear here.";
			note.hidden = docs.length > 0;
			retry.hidden = true;
			// Redraw only what changed: a row replaced under a finger loses its tap.
			const sig = JSON.stringify(docs.map((d) => [d.id, d.i, d.name, documentSub(d)]));
			if (sig === drawn) return;
			drawn = sig;
			const key = (d) => `${d.folder}/${d.name}`;
			const focused = list.contains(document.activeElement) && document.activeElement.dataset.key;
			list.replaceChildren();
			if (!docs.length) return void (focused && $("sheetTitle").focus({ preventScroll: true }));
			const g = group(list);
			for (const d of docs) {
				const r = row(g, { lead: "file", title: d.name, sub: documentSub(d), trail: icon("chev-right", "trail"), onclick: () => documentSheet(d, agent) });
				r.dataset.key = key(d);
				if (focused === key(d)) r.focus({ preventScroll: true });
			}
		});
		retry.onclick = () => {
			retry.hidden = true;
			note.textContent = "Loading documents…";
			$("sheetTitle").focus({ preventScroll: true });
			refresh();
		};
	}

	/**
	 * Reads one document (`doc`: its tool call's id and position, and what is known of it). When pi changes
	 * it meanwhile, the text stays where you are reading and a button offers the latest.
	 */
	function documentSheet(doc, agent = S.current) {
		let shown = null;
		let next = null; // newer than what is shown
		let note, fresh, heard, text, contents, toc, copy, retry;
		let jumped = null; // the heading last chosen there, and where that scrolled to
		const say = (words) => {
			const top = text.getBoundingClientRect().top;
			if (note.textContent !== words) note.textContent = words;
			note.hidden = !words;
			// The note takes room above the text: scroll as far, so the lines you are reading stay put.
			text.scrollTop += text.getBoundingClientRect().top - top;
		};
		/** Whether to offer `next`; said aloud too, as focus stays in the text. */
		const offer = (on) => {
			fresh.hidden = !on;
			const words = on ? "Document updated" : "";
			if (heard.textContent !== words) heard.textContent = words;
		};
		const about = (d) =>
			d.kept
				? "Deleted on the computer. The text you opened stays here until you close it."
				: d.gone
					? `Deleted on the computer. This is how pi wrote it${d.older ? ", without its later edits" : ""}.`
					: d.truncated
						? "Only the start: this document is too long to show here whole."
						: "";
		const subtitle = (d) => {
			$("sheetBody").querySelector(".subtitle").textContent = documentSub(d) || agentName(agent);
		};
		/** The document's own headings, not ones inside a quote or a list. */
		const headings = () => [...text.querySelectorAll(":scope > .md > :is(h1, h2, h3, h4, h5, h6)")].filter((h) => h.textContent.trim());
		/** Where a chosen heading lands: at the text's top, clear of "Show latest". */
		const headingTop = () => (fresh.hidden ? 14 : fresh.offsetTop + fresh.offsetHeight + 10);
		/** A heading's words on one line: a line break in it is a space. */
		const headingText = (h) => {
			const c = h.cloneNode(true);
			for (const b of c.querySelectorAll("br")) b.replaceWith(" ");
			return c.textContent;
		};
		const closeContents = () => toc.hasAttribute("data-open") && toc.hidePopover();
		/** iOS before 18.3 has popovers but doesn't close them on a tap outside. The button toggles by itself. */
		const pressedOutside = (e) => !toc.contains(e.target) && !contents.contains(e.target) && closeContents();
		const goTo = (h) => {
			closeContents();
			text.scrollTop += h.getBoundingClientRect().top - text.getBoundingClientRect().top - headingTop();
			jumped = { h, top: text.scrollTop };
			h.tabIndex = -1;
			h.focus({ preventScroll: true });
		};
		/** Lists the headings above the button, the section being read marked; a tap goes there. */
		const fillContents = () => {
			const all = headings();
			// A short last section can't reach the top: until you scroll, you are where you chose to go.
			const line = text.getBoundingClientRect().top + headingTop() + 2;
			const here = jumped?.top === text.scrollTop ? jumped.h : all.findLast((h) => h.getBoundingClientRect().top <= line);
			const depths = window.PiMd.depths(all.map((h) => Number(h.tagName[1])));
			toc.replaceChildren();
			all.forEach((h, n) => {
				const r = row(toc, { title: headingText(h), trail: icon("check", "check"), cls: `plain${h === here ? " current" : ""}`, onclick: () => goTo(h) });
				r.style.setProperty("--depth", Math.min(depths[n], 4));
				if (h === here) r.setAttribute("aria-current", "location");
			});
			const b = contents.getBoundingClientRect();
			toc.style.setProperty("--x", `${b.left}px`);
			toc.style.setProperty("--y", `${b.top}px`);
		};
		/** The popover opens or closes, by its button, a tap outside, Escape or a choice. */
		const onContents = (e) => {
			const open = e.newState === "open";
			if (e.type === "beforetoggle") {
				contents.setAttribute("aria-expanded", String(open));
				toc.toggleAttribute("data-open", open);
				// It is placed once: turning the phone closes it.
				const listen = open ? addEventListener : removeEventListener;
				listen("resize", closeContents);
				listen("pointerdown", pressedOutside, true);
				if (open) fillContents();
			} else if (open && toc.hasAttribute("data-open")) {
				const at = toc.querySelector("[aria-current]") || toc.firstChild;
				toc.scrollTop = at.offsetTop - (toc.clientHeight - at.offsetHeight) / 2;
				at.focus({ preventScroll: true });
			}
		};
		const draw = (d) => {
			shown = d;
			next = null;
			jumped = null;
			closeContents();
			offer(false);
			copy.hidden = !navigator.clipboard;
			retry.hidden = true;
			subtitle(d);
			say(about(d));
			const top = text.scrollTop;
			text.replaceChildren(d.text.trim() ? mdNode(d.text, window.PiMd.doc) : el("p", "note", "This document is empty."));
			text.scrollTop = top;
			contents.hidden = !toc.showPopover || headings().length < 2;
		};
		openSheet(
			(body) => {
				note = el("p", "note doc-note", "Loading…");
				note.setAttribute("role", "status");
				fresh = el("button", "pill primary doc-fresh");
				fresh.append(icon("refresh", "sm"), "Updated · Show latest");
				fresh.hidden = true;
				heard = el("p", "sr-only");
				heard.setAttribute("role", "status");
				fresh.onclick = () => {
					draw(next);
					text.focus({ preventScroll: true });
				};
				text = scrollBox(el("div", "doc-body"));
				text.setAttribute("role", "region");
				text.setAttribute("aria-label", "Document");
				const read = el("div", "doc-read");
				read.append(fresh, text);
				const actions = el("div", "doc-actions");
				const all = el("button", "pill");
				all.append(icon("file", "sm"), "All documents");
				all.onclick = () => documentsSheet(agent);
				contents = el("button", "pill");
				contents.append(icon("list", "sm"), "Contents");
				contents.setAttribute("aria-expanded", "false");
				contents.hidden = true;
				toc = el("nav", "doc-toc");
				toc.popover = "auto";
				toc.setAttribute("aria-label", "Contents");
				toc.addEventListener("beforetoggle", onContents);
				toc.addEventListener("toggle", onContents);
				contents.popoverTargetElement = toc;
				copy = el("button", "pill only-icon");
				copy.setAttribute("aria-label", "Copy");
				copy.append(icon("copy", "md"));
				copy.hidden = true;
				copy.onclick = () =>
					navigator.clipboard.writeText(shown.text).then(
						() => toast("Copied"),
						() => toast("Couldn't copy: this browser didn't allow it", "error"),
					);
				retry = el("button", "pill", "Try again");
				retry.hidden = true;
				actions.append(contents, all, copy, retry);
				if (toc.showPopover) actions.append(toc);
				body.append(note, heard, read, actions);
			},
			{ title: doc.name, subtitle: documentSub(doc) || agentName(agent), cls: "col doc", focusTitle: true },
		);
		const refresh = loadedSheet(agent, async (mine) => {
			if (!S.agents.has(agent)) {
				retry.hidden = true;
				return say(NOT_SHARED);
			}
			try {
				const d = await call("document", { id: doc.id, i: doc.i, since: (next || shown)?.version }, agent);
				if (!mine()) return;
				if (d.same) {
					if (!next) say(about(shown)); // e.g. its session came back
				} else if (!shown) draw(d);
				else if (d.gone && !shown.gone) {
					// Deleted while you read: what the phone has is newer than pi's original in the session.
					const kept = { gone: true, kept: true, version: d.version };
					if (next) next = { ...next, ...kept };
					else {
						shown = { ...shown, ...kept };
						say(about(shown));
					}
				} else if (d.text === shown.text) {
					// Saved again unchanged, or changed back.
					shown = d;
					next = null;
					offer(false);
					say(about(d));
				} else {
					next = d;
					offer(true);
				}
				if (!next) subtitle(shown);
			} catch (e) {
				if (!mine()) return;
				// With the text on screen, only what stopped being true matters; a dropped connection comes back.
				if (!shown) {
					say(documentError(e));
					retry.hidden = !canRetry(e);
				} else if (/no longer in this session|was deleted/.test(e.message)) say(documentError(e));
			}
		});
		// Closed or replaced with Contents open: close that first, or its listeners would stay.
		const gone = sheetGone;
		sheetGone = () => {
			closeContents();
			gone?.();
		};
		retry.onclick = () => {
			retry.hidden = true;
			say("Loading…");
			$("sheetTitle").focus({ preventScroll: true });
			refresh();
		};
	}

	// ── cite ───────────────────────────────────────────────────────────────────────
	// Select text in the transcript and a Cite pill floats next to it: it quotes the selection at the end
	// of the message box (web/cite.js). The phone's own menu (Copy, Look Up) stays; a page can't add to it,
	// so the pill sits below the selection, where that menu usually isn't.
	// `text` and `ends` are read once per selection change (`dirty`); a frame only measures the two ends.
	const cite = { text: "", ends: null, dirty: true, hold: false, raf: 0 };

	/** The selection, when it is text in the transcript that can be quoted into the message box now. */
	function citeRange() {
		const sel = getSelection();
		if (!sel?.rangeCount || sel.isCollapsed) return null;
		if (!S.view || $("composer").hidden || !$("sheet").hidden) return null;
		const r = sel.getRangeAt(0);
		const node = r.commonAncestorContainer;
		const host = node.nodeType === 1 ? node : node.parentElement;
		if (!host?.isConnected || !$("scroller").contains(host) || host.closest(".empty")) return null;
		return r;
	}

	/**
	 * A collapsed range at one end of `r` that has a box to measure. At an element boundary (a whole
	 * paragraph selected) a collapsed range has none, so it moves into the nearest selected text.
	 */
	function citeEdge(r, start) {
		const c = r.cloneRange();
		c.collapse(start);
		if (c.getBoundingClientRect().height) return c;
		const walk = document.createTreeWalker(r.commonAncestorContainer, NodeFilter.SHOW_TEXT, {
			acceptNode: (n) => (n.data.trim() && r.intersectsNode(n) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
		});
		let n = walk.nextNode();
		if (!start) for (let m; (m = walk.nextNode()); ) n = m;
		if (!n) return c;
		const e = document.createRange();
		if (start) e.setStart(n, n === r.startContainer ? r.startOffset : 0);
		else e.setStart(n, n === r.endContainer ? r.endOffset : n.length);
		return e;
	}

	/** The pill's box would sit under one of the transcript's arrows (they float at the right, above it). */
	function underArrow(x, y, w, h) {
		for (const id of ["jumpBtn", "prevBtn"]) {
			const b = $(id);
			if (b.hidden) continue;
			const a = b.getBoundingClientRect();
			if (x < a.right + 8 && x + w > a.left - 8 && y < a.bottom + 8 && y + h > a.top - 8) return a;
		}
		return null;
	}

	/** Shows, moves or hides the pill for the selection now: once a frame, after selection, scroll and layout changes. */
	function placeCite() {
		const btn = $("citeBtn");
		if (btn.hidden && getSelection()?.isCollapsed !== false) return; // nothing selected, nothing shown: no layout reads
		cancelAnimationFrame(cite.raf);
		cite.raf = requestAnimationFrame(() => {
			if (cite.hold) return; // a press on the pill may clear the selection before its click
			const r = citeRange();
			if (r && cite.dirty) {
				cite.dirty = false;
				cite.text = window.PiCite.clean(r.toString());
				cite.ends = [citeEdge(r, true), citeEdge(r, false)];
			}
			const first = r && cite.ends?.[0].getBoundingClientRect();
			const last = r && cite.ends?.[1].getBoundingClientRect();
			const view = $("scroller").getBoundingClientRect();
			// Hidden once the selection has scrolled out of the transcript's view.
			if (!r || !cite.text.trim() || !first?.height || !last?.height || last.bottom < view.top || first.top > view.bottom) {
				btn.hidden = true;
				return;
			}
			btn.hidden = false;
			const w = btn.offsetWidth;
			const h = btn.offsetHeight;
			// Clear of the selection's end handle: iOS's knob, and Android's taller teardrop under a touch.
			const gap = matchMedia("(pointer: coarse)").matches ? 28 : 14;
			// Under the connection chip while it shows (it floats at the transcript's top edge, on the same layer).
			const chip = $("banner");
			const top = chip.hidden ? view.top + 8 : chip.getBoundingClientRect().bottom + 8;
			const bottom = view.bottom - h - 8;
			// Below the selection's end; above its start when there's no room; else at the transcript's bottom edge.
			let y = last.bottom + gap;
			if (y > bottom) y = first.top - gap - h >= top ? first.top - gap - h : bottom;
			y = Math.max(top, y);
			const fit = (x) => Math.min(Math.max(x, 8), window.innerWidth - w - 8);
			let x = fit(last.right - w / 2);
			// Never under the transcript's arrows (the same layer): to their left instead.
			const arrow = underArrow(x, y, w, h);
			if (arrow) x = fit(arrow.left - w - 8);
			btn.style.left = `${Math.round(x)}px`;
			btn.style.top = `${Math.round(y)}px`;
		});
	}

	function hideCite() {
		cancelAnimationFrame(cite.raf);
		cite.hold = false;
		$("citeBtn").hidden = true;
	}

	/** Quotes `text` at the end of the message box and puts the cursor after it, for your words. */
	function citeText(text) {
		hideCite();
		if ($("composer").hidden) return;
		// A draft is the composer while it is open: the message box is hidden under it.
		if (window.PiDraft?.open()) return toast("Send the draft or keep it as text first, then cite", "warning");
		const input = $("input");
		const next = window.PiCite.appendQuote(input.value, text);
		if (next === input.value) return;
		input.value = next;
		getSelection()?.removeAllRanges();
		autosize();
		input.focus({ preventScroll: true });
		input.setSelectionRange(next.length, next.length);
		input.scrollTop = input.scrollHeight;
	}

	function wireCite() {
		const btn = $("citeBtn");
		document.addEventListener("selectionchange", () => {
			cite.dirty = true;
			placeCite();
		});
		$("scroller").addEventListener("scroll", placeCite, { passive: true });
		window.addEventListener("resize", placeCite);
		// A mouse press would take the selection away (and focus the pill); a touch may clear it before the
		// click, so the text is the one read when the pill was placed.
		btn.addEventListener("pointerdown", (e) => {
			cite.hold = true;
			if (e.pointerType === "mouse") e.preventDefault();
		});
		const release = () => {
			cite.hold = false;
			placeCite();
		};
		btn.addEventListener("pointercancel", release);
		// A press that ends anywhere else (dragged off the pill) gives the pill back to the selection.
		window.addEventListener("pointerup", () => cite.hold && setTimeout(() => cite.hold && release(), 300));
		btn.onclick = () => {
			cite.hold = false;
			if (cite.text) citeText(cite.text);
		};
	}

	/**
	 * Refreshes the open sheet when the session it shows changes (an info event, a reloaded transcript),
	 * so it never offers what has stopped being true. Ends with the sheet.
	 */
	let sheetLive = null;
	function liveSheet(refresh) {
		sheetLive = refresh;
		sheetGone = () => (sheetLive = null);
		refresh();
	}

	/**
	 * Whether one of your messages is still in its session, as far as the phone can tell: "here", "gone",
	 * or "unknown" (the session isn't on screen, it is loading, or older messages aren't loaded).
	 */
	function messageHere(item, agent) {
		if (agent !== S.current || !S.view || S.view.loading) return "unknown";
		for (const n of document.querySelectorAll("#transcript .msg.user")) if (n.id === `i-${item.id}` || n.dataset.ts === String(item.ts)) return "here";
		return S.view.start === 0 ? "gone" : "unknown";
	}

	/** Why a message can't be sent again from where it was any more, in words; empty while it can. */
	function whyNotRedo(item, agent) {
		if (!S.agents.has(agent)) return "This session is no longer shared.";
		if (messageHere(item, agent) === "gone") return "This message is no longer in the session: pi went back past it or started over.";
		return "";
	}
	const REDO_NOTE = "pi goes back to just before this message. What came after stays in the session's history (/tree in pi), but files pi changed stay changed.";
	/** A message without words, as the sheet's subtitle: "monthly-report.pdf", "2 images", "An image and a file". */
	const attachmentWords = (item) => {
		const files = item.files || [];
		const images = item.images || 0;
		if (files.length === 1 && !images) return files[0];
		const parts = [images && (images === 1 ? "an image" : `${images} images`), files.length && (files.length === 1 ? "a file" : `${files.length} files`)].filter(Boolean);
		const t = parts.join(" and ");
		return t.charAt(0).toUpperCase() + t.slice(1);
	};
	const oneLine = (text) => {
		const t = String(text).trim().split("\n")[0];
		return t.length > 80 ? `${t.slice(0, 79)}…` : t;
	};

	/** An edit's attachments as pi takes them: which of the message's own it keeps, and the new ones. */
	function editedAttachments(tray) {
		const own = (kind) => tray.filter((a) => a.kind === kind && a.orig !== undefined).map((a) => a.orig);
		const added = tray.filter((a) => a.orig === undefined);
		return {
			keepImages: own("image"),
			keepFiles: own("file"),
			images: added.filter((a) => a.kind === "image").map((a) => ({ data: a.data, mimeType: a.mimeType })),
			files: added.filter((a) => a.kind === "file").map((a) => ({ name: a.name, mimeType: a.mimeType, data: a.data })),
		};
	}

	/** Edit one of your messages (its words and attachments), then send it from where it was. */
	function editMessageSheet(item, agent = S.current) {
		const a = S.agents.get(agent);
		if (!a) return;
		let refresh;
		// The message's own files and images (they stay on pi's computer unless removed), then any added here.
		const tray = [
			...(item.files || []).map((name, i) => ({ kind: "file", orig: i, name })),
			...Array.from({ length: item.images || 0 }, (_, i) => ({ kind: "image", orig: i, load: loadImage({ agent, id: item.id, ts: item.ts, i }) })),
		];
		openSheet(
			(body) => {
				const text = el("textarea");
				text.value = item.text;
				text.rows = Math.min(8, Math.max(3, item.text.split("\n").length + 1));
				const f = el("label", "field");
				f.append(el("span", "", "Message"), text);
				const go = el("button", "btn primary");
				const gone = el("p", "note sheet-gone");
				gone.setAttribute("role", "status");
				const empty = () => !text.value.trim() && !tray.length;
				// Live: the label follows pi's state; a message that is gone can't be sent from there (the edit stays, to copy).
				refresh = () => {
					if (go.classList.contains("going")) return;
					const why = whyNotRedo(item, agent);
					go.textContent = S.agents.get(agent)?.status === "working" ? "Stop pi and send" : "Send from here";
					go.disabled = empty() || !!why;
					gone.textContent = why;
					gone.hidden = !why;
				};
				go.onclick = () => (empty() ? text.focus() : redoMessage(item, text.value, agent, go, editedAttachments(tray)));
				text.oninput = refresh;

				const strip = el("div", "attachments edit-atts");
				const draw = () => renderAttachments(strip, tray, refresh);
				const pick = el("input");
				pick.type = "file";
				pick.multiple = true;
				pick.hidden = true;
				pick.onchange = () => {
					addFiles([...pick.files], tray, draw);
					pick.value = "";
				};
				const add = el("button", "pill att-add");
				add.type = "button";
				add.append(icon("plus", "sm"), "Add image or file");
				add.onclick = () => pick.click();
				body.append(f, strip, add, pick, gone, go, el("p", "note", REDO_NOTE));
				draw();
			},
			{ title: "Edit and redo", subtitle: a.name },
		);
		liveSheet(refresh);
		// Straight to the words, cursor at the end: editing is what this sheet is for.
		const text = $("sheetBody").querySelector("textarea");
		text.focus({ preventScroll: true });
		text.setSelectionRange(text.value.length, text.value.length);
	}

	/**
	 * Sends one of your messages again from where it was (`text`: edited). True once pi has gone back and
	 * sent it. Stopping a long step can take a while, so the button says it is going back meanwhile.
	 */
	async function redoMessage(item, text, agent, button, attachments = {}) {
		// A row says it in its second line; a full-width button in place of its label.
		const label = button?.querySelector(".sub") || button;
		const was = label && [...label.childNodes];
		if (button) {
			button.disabled = true;
			label.replaceChildren(el("span", "spinner"), " Going back…");
			label.classList.add("going");
		}
		try {
			await call("redo", { id: item.id, ts: item.ts, ...(text === undefined ? {} : { text, ...attachments }) }, agent);
			// Only the sheet that asked: you may have closed it, or opened another, while pi went back.
			if (button?.isConnected) closeSheet();
			toast(text === undefined ? "Sent again from there" : "Sent from there");
			return true;
		} catch (e) {
			if (button) {
				button.disabled = false;
				label.replaceChildren(...was);
				label.classList.remove("going");
				sheetLive?.(); // what changed meanwhile (pi's state, the message gone) shows now
			}
			// A pi older than its computer's hub doesn't know the request.
			toast(/unknown request redo/.test(e.message) ? "Update pi-mobile in that pi to redo from the phone" : e.message, "error");
			return false;
		}
	}

	/** One session from the list: rename it, or close it (`/close`: quits that pi, or starts a new session in the last one). */
	function sessionSheet(agent, back = sessionsSheet) {
		const a = S.agents.get(agent);
		if (!a) return back();
		const computer = machineName(agent) || S.device?.host || "your computer";
		const folder = a.cwd.split(/[\\/]/).filter(Boolean).pop() || a.cwd;
		const t = closeText(agent);
		openSheet((body) => {
			const name = el("input");
			// An unnamed session goes by its folder: show that as the hint, not as a name to edit.
			name.value = a.name === folder ? "" : a.name;
			name.placeholder = folder;
			name.maxLength = 80;
			name.enterKeyHint = "done";
			name.setAttribute("autocapitalize", "off");
			const save = el("button", "btn primary", "Save");
			const rename = async () => {
				const value = name.value.trim();
				if ((value || folder) === a.name) return back();
				save.disabled = true;
				try {
					const r = await call("rename", { name: value }, agent);
					// pi's info event follows a moment later; the sheet we go back to is drawn now, so it needs the name already.
					const cur = S.agents.get(agent);
					if (cur) {
						S.agents.set(agent, { ...cur, name: (r && typeof r.name === "string" ? r.name : value) || folder });
						if (agent === S.current) setHeader();
						updateTitle();
						renderAttention();
					}
					toast(value ? "Renamed" : `Named after its folder again`);
					back();
				} catch (e) {
					save.disabled = false;
					toast(e.message, "error");
				}
			};
			save.onclick = rename;
			name.onkeydown = (e) => {
				if (e.key === "Enter" && !e.isComposing) {
					e.preventDefault();
					rename();
				}
			};
			const f = el("label", "field");
			f.append(el("span", "", "Name"), name);
			body.append(f, el("p", "note", `Leave it empty to use the folder name, ${folder}.`), save);

			const close = el("button", "btn danger");
			close.append(icon(t.icon), t.label);
			close.onclick = async () => {
				close.disabled = true;
				if (!(await closeSession(agent))) close.disabled = false;
			};
			body.append(close, el("p", "note", t.note));
		}, { title: a.name, subtitle: [several() ? computer : "", a.task || shortPath(a.cwd)].filter(Boolean).join(" · "), focusTitle: true });
	}

	/** Starts pi in a herdr tab on a computer: pick it (if several run herdr), a folder, and maybe a first prompt. */
	function newSessionSheet(machineId) {
		// One session per computer that runs herdr carries the request there.
		const starters = new Map();
		for (const a of S.agents.values()) if (a.herdr && !starters.has(fleet.machineOf(a.agent))) starters.set(fleet.machineOf(a.agent), a.agent);
		const target = machineId && starters.has(machineId) ? machineId : starters.has(fleet.machineOf(S.current)) ? fleet.machineOf(S.current) : [...starters.keys()][0];
		const starter = starters.get(target);
		const folders = [...new Set([...S.agents.values()].filter((a) => fleet.machineOf(a.agent) === target).map((a) => a.cwd))].sort();
		const where = fleet.get(target)?.name || "your computer";
		openSheet((body) => {
			if (starters.size > 1) {
				section(body, "Computer");
				const seg = el("div", "seg wide");
				seg.setAttribute("role", "group");
				seg.setAttribute("aria-label", "Computer");
				if (starters.size > 2) seg.style.gridTemplateColumns = `repeat(${starters.size}, 1fr)`;
				for (const id of starters.keys()) {
					const b = el("button", "", fleet.get(id)?.name || "Computer");
					b.setAttribute("aria-pressed", String(id === target));
					b.onclick = () => id !== target && newSessionSheet(id);
					seg.appendChild(b);
				}
				body.appendChild(seg);
			}
			const folder = el("input");
			folder.value = (fleet.machineOf(S.current) === target && S.agents.get(S.current)?.cwd) || folders[0] || "";
			folder.placeholder = "/path/to/project";
			folder.setAttribute("list", "folders");
			const list = el("datalist");
			list.id = "folders";
			for (const f of folders) {
				const o = el("option");
				o.value = f;
				list.appendChild(o);
			}
			const prompt = el("textarea");
			prompt.rows = 3;
			prompt.placeholder = "What should pi do? (optional)";
			const go = el("button", "btn primary", "Start pi");
			go.onclick = async () => {
				go.disabled = true;
				const spawnId = Math.random().toString(36).slice(2, 10);
				try {
					S.spawning = spawnId;
					await call("spawn", { cwd: folder.value.trim(), prompt: prompt.value, spawnId }, starter);
					closeSheet();
					toast("Starting pi…");
				} catch (e) {
					S.spawning = null;
					go.disabled = false;
					toast(e.message, "error");
				}
			};
			const f1 = el("label", "field");
			f1.append(el("span", "", "Folder"), folder, list);
			const f2 = el("label", "field");
			f2.append(el("span", "", "First prompt"), prompt);
			body.append(f1, f2, go);
		}, { title: "New session", subtitle: `Starts pi in a new herdr tab on ${where}` });
	}

	async function modelSheet() {
		openSheet((body) => body.appendChild(el("p", "note", "Loading models…")), { title: "Model" });
		try {
			S.models = await call("models");
		} catch (e) {
			closeSheet();
			return toast(e.message, "error");
		}
		const m = S.models;
		const info = S.agents.get(S.current);
		openSheet((body) => {
			if (info?.model?.reasoning) {
				section(body, "Thinking");
				const lv = el("div", "chips");
				lv.setAttribute("role", "group");
				lv.setAttribute("aria-label", "Thinking level");
				for (const l of m.levels) {
					const b = el("button", "", l);
					b.setAttribute("aria-pressed", String(l === m.thinking));
					b.onclick = async () => {
						try {
							await call("setThinking", { level: l });
							closeSheet();
						} catch (e) {
							toast(e.message, "error");
						}
					};
					lv.appendChild(b);
				}
				body.appendChild(lv);
			}
			section(body, "Model");
			const g = group(body);
			for (const x of m.models) {
				const active = m.current && x.provider === m.current.provider && x.id === m.current.id;
				row(g, {
					title: x.name,
					sub: `${x.provider} · ${x.id}`,
					cls: `plain${active ? " current" : ""}`,
					trail: active ? icon("check", "check") : undefined,
					label: `${x.name}${active ? ", current" : ""}`,
					onclick: async () => {
						try {
							await call("setModel", { provider: x.provider, id: x.id });
							closeSheet();
							toast(`Switched to ${x.name}`);
						} catch (e) {
							toast(e.message, "error");
						}
					},
				});
			}
		}, { title: "Model", subtitle: info?.name });
	}

	function menuSheet() {
		openSheet((body) => {
			let g;
			const add = (label, fn, cls = "", lead = "chev-right", sub) => row(g, { lead, title: label, sub, cls, onclick: fn });
			const info = S.agents.get(S.current);
			section(body, info ? `Session · ${info.name}` : "Session");
			g = group(body);
			// Narrow screens hide the header's model chip (app.css), so the menu offers it.
			if (info?.model && getComputedStyle($("modelBtn")).display === "none")
				add("Model", modelSheet, "", "chip", `${shortModel(info.model.name || info.model.id)}${info.thinking ? ` · thinking ${info.thinking}` : ""}`);
			if (S.current) {
				add("Compact context", async () => {
					closeSheet();
					try {
						const r = await call("compact", {});
						// A pi that reports compaction shows it in the header and transcript; an older one only here.
						if (!r?.reports) toast("Compacting…");
					} catch (e) {
						toast(e.message, "error");
					}
				}, "", "compact", "Summarise older messages to free context");
			}
			if (canList()) add("Documents", () => documentsSheet(), "", "file", "Markdown files pi wrote in this session");
			add(
				"Reload transcript",
				() => {
					closeSheet();
					loadCurrent();
				},
				"",
				"refresh",
			);
			if (info) {
				add("Rename session", () => sessionSheet(S.current, menuSheet), "", "pencil", info.name);
				const agent = S.current;
				const t = closeText(agent);
				add(t.label, () => closeSession(agent), "danger", t.icon, t.short);
			}
			section(body, "Notifications");
			if (window.PiNative) {
				// The app's own notifications (APNs, native/ios/BRIDGE.md `push.*`): the permission is asked on this tap.
				g = group(body);
				const n = S.push.native;
				if (n?.available === false) body.appendChild(el("p", "note", "Notifications aren't available in this build of the app."));
				else if (n?.on) add("Turn off notifications", () => setNativePush(false), "", "bell", "You get one when pi finishes or asks");
				else add("Turn on notifications", () => setNativePush(true), "", "bell", n?.permission === "denied" ? `Allow them for pi in ${window.PiNative.platform === "android" ? "Android" : "iPhone"} Settings first` : "When pi finishes or needs you");
				if (n?.available !== false) notifyLines(body);
			} else if (!pushSupported()) {
				body.appendChild(el("p", "note", "On iPhone, add this page to your Home Screen (Share → Add to Home Screen) and open pi from there to get lock-screen notifications."));
			} else {
				g = group(body);
				if (pushOn()) add("Turn off notifications", () => setPush(false), "", "bell", "You get one when pi finishes or asks");
				else add("Turn on notifications", () => setPush(true), "", "bell", Notification.permission === "denied" ? "Allow notifications for this site in the browser settings first" : "When pi finishes or needs you");
				notifyLines(body);
			}
			if (window.PiVoice?.sheet) {
				section(body, "Voice");
				g = group(body);
				// The same as the composer's voice button, for when there's text in the composer.
				if (S.agents.get(S.current) && voiceMode(S.current))
					add(
						"Voice mode",
						() => {
							closeSheet();
							$("voiceBtn").click();
						},
						"",
						"wave",
						`Talk with ${agentName(S.current)} hands-free`,
					);
				const p = window.PiVoice.persona();
				add(p ? p.name : "Choose a voice", window.PiVoice.sheet, "", "voice", p ? `${p.blurb} · how pi sounds in voice mode` : "How pi sounds in voice mode");
			}
			if (window.PiNative?.consent) {
				// The app's OK to send your voice (native/ios/BRIDGE.md `consent.*`); the app asks for it itself.
				if (!window.PiVoice?.sheet) {
					section(body, "Voice");
					g = group(body);
				}
				if (S.consent) add("Stop sharing my voice", revokeConsent, "danger", "voice", "Voice goes to OpenAI and your computer; pi asks again next time");
				else body.appendChild(el("p", "note", "pi asks before voice mode or dictation sends your voice anywhere."));
			}
			section(body, "Computers");
			g = group(body);
			for (const m of fleet.machines) {
				const on = m.state === "online";
				row(g, {
					lead: el("span", `lead dot ${on ? "idle" : "gone"}`),
					title: m.name || "Computer",
					sub: on ? `${fleet.agentsOf(m.id).length} session${fleet.agentsOf(m.id).length === 1 ? "" : "s"}` : awayLine(m),
					trail: icon("chev-right", "trail"),
					onclick: () => machineSheet(m.id),
				});
			}
			add("Add a computer", addComputerSheet, "", "plus", "Or run /remote add <host> in pi");
			section(body, several() ? `Devices on ${S.device?.host || "this computer"}` : "Devices");
			g = group(body);
			add("Pair another device", pairSheet, "", "qr");
			add("Manage devices", devicesSheet, "", "phone");
			add(
				"Unpair this device",
				async () => {
					closeSheet();
					try {
						await rpc("revoke", { ids: [S.device.d] });
					} catch {}
					unpaired("You unpaired this device");
				},
				"danger",
				"logout",
			);
			const note = el("p", "note");
			note.append(icon("lock"), "End-to-end encrypted");
			body.appendChild(note);
		}, { title: "pi mobile", subtitle: several() ? `Connected to ${fleet.machines.length} computers` : `Connected to ${S.device?.host || "your computer"}` });
	}

	async function pairSheet() {
		try {
			const r = await rpc("pair", {});
			// Only a secure link: the page's own origin first, else any https one, never a plain-http loopback fallback.
			const secure = r.links.filter((l) => l.url.startsWith("https://"));
			const here = secure.find((l) => l.url.startsWith(`${location.origin}/`)) || secure[0];
			if (!here) return toast("This computer has no secure address yet. Run /remote on it to set one up.", "error");
			openSheet(
				(body) => {
					body.appendChild(el("p", "note", "Single use, valid for 10 minutes. Whoever opens it gets full control of your pi sessions, so send it only to your own devices."));
					body.appendChild(el("div", "linkbox", here.url));
					if (navigator.share) {
						const b = el("button", "btn primary");
						b.append(icon("share"), "Share link");
						b.onclick = () => navigator.share({ url: here.url }).catch(() => {});
						body.appendChild(b);
					}
					if (navigator.clipboard) {
						const b = el("button", "btn");
						b.append(icon("copy"), "Copy link");
						b.onclick = () =>
							navigator.clipboard.writeText(here.url).then(
								() => toast("Link copied"),
								() => toast("Couldn't copy: this browser didn't allow it", "error"),
							);
						body.appendChild(b);
					}
				},
				{ title: "Pair another device" },
			);
		} catch (e) {
			toast(e.message, "error");
		}
	}

	async function devicesSheet() {
		try {
			const list = await rpc("devices");
			openSheet(
				(body) => {
					const g = group(body);
					for (const d of list) {
						const seen = d.lastSeenAt ? new Date(d.lastSeenAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "never";
						const trail = el("span", "ask", "Revoke");
						trail.style.color = "var(--err)";
						row(g, {
							lead: "phone",
							title: `${d.name}${d.id === S.device.d ? " · this device" : ""}`,
							sub: `Last seen ${seen}`,
							trail,
							label: `Revoke ${d.name}`,
							onclick: async () => {
								if (!confirm(`Revoke ${d.name}? It loses access immediately.`)) return;
								await rpc("revoke", { ids: [d.id] }).catch((e) => toast(e.message, "error"));
								if (d.id === S.device.d) return unpaired("You revoked this device");
								devicesSheet();
							},
						});
					}
				},
				{ title: "Devices", subtitle: `Paired with ${S.device?.host || "your computer"}` },
			);
		} catch (e) {
			toast(e.message, "error");
		}
	}

	// ── several sessions ───────────────────────────────────────────────────────────
	function urgency(a) {
		return S.prompts.get(a.agent)?.size || a.status === "waiting" ? 0 : a.status === "working" || a.compacting ? 1 : 2;
	}
	/** A session's status dot: compacting between runs counts as working. */
	function dotState(a) {
		return a.status === "idle" && a.compacting ? "working" : a.status;
	}
	function reachable(agent) {
		const id = fleet.machineOf(agent);
		return !id || fleet.state(id) === "online" || fleet.state(id) === "connecting";
	}
	function sortedAgents() {
		// A computer that can't be reached is one "Offline" row, not a list of sessions that won't answer.
		return [...S.agents.values()].filter((a) => reachable(a.agent)).sort((a, b) => urgency(a) - urgency(b));
	}

	/** A pill for other sessions that are waiting on you; tap to go there. */
	function renderAttention() {
		const others = sortedAgents().filter((a) => a.agent !== S.current && urgency(a) === 0);
		const pill = $("attention");
		$("onboard").classList.toggle("deferred", others.length > 0);
		if (!others.length) {
			pill.hidden = true;
			return;
		}
		const first = others[0];
		const ask = [...(S.prompts.get(first.agent)?.values() || [])][0];
		const what = ask ? `asks: ${ask.title}` : "needs you";
		const text = el("span", "grow");
		const b = el("b", "", first.name);
		const where = several() ? `${machineName(first.agent)} · ` : "";
		text.append(others.length > 1 ? `${others.length} sessions need you · ` : where, b, ` ${what}`);
		pill.replaceChildren(icon("alert"), text, icon("chev-right", "chev"));
		pill.setAttribute("aria-label", others.length === 1 ? `${first.name} ${what}. Open` : `${others.length} sessions need you. Show them`);
		pill.onclick = () => (others.length === 1 ? openAgent(first.agent) : sessionsSheet());
		pill.hidden = false;
	}

	/** Notifications reach this phone from at least one computer (never "on" with nothing registered). */
	function pushOn() {
		if (window.PiNative) return !!S.push.native?.on;
		return S.push.on && [...S.notifyOn.values()].some(Boolean);
	}

	/** Per computer: will it notify this phone, and if not, why (issue #4). */
	function notifyLines(body) {
		if (!fleet.machines.length) return;
		const native = window.PiNative ? S.push.native?.computers || [] : null;
		const on = window.PiNative ? !!S.push.native?.on || native.length > 0 : S.push.on;
		for (const m of fleet.machines) {
			const name = m.name || "Your computer";
			let line;
			if (!on) line = `${name} won't notify this phone: notifications are off.`;
			else if (native) {
				const c = native.find((x) => x.machine === m.id);
				line = c?.notify ? `${name} notifies this phone.` : `${name} won't notify this phone${c?.why ? `: it ${c.why}` : " yet"}.`;
			} else if (S.notifyOn.get(m.id)) line = `${name} notifies this phone.`;
			else line = `${name} won't notify this phone: ${m.state !== "online" ? "it isn't reachable right now" : S.notifyWhy.get(m.id) || "it doesn't have this phone's subscription yet"}.`;
			body.appendChild(el("p", "note notify-line", line));
		}
	}

	/** What the one-time offer should say, or null: only where notifications can work, or how to get there. */
	function onboardKind() {
		if (store.get("pi-mobile-onboarded") || !S.device) return null;
		if (window.PiNative) {
			const n = S.push.native;
			return n && n.available !== false && !n.on && n.permission !== "denied" ? "native" : null;
		}
		if (pushSupported()) return !pushOn() && Notification.permission !== "denied" ? "web" : null;
		// iPhone Safari offers Web Push only to Home Screen apps: lead the user there.
		return /iP(hone|ad|od)/.test(navigator.userAgent) && !navigator.standalone ? "homescreen" : null;
	}

	/** One-time offer, only where notifications can actually work (or the step that makes them work). */
	function maybeOnboard() {
		const box = $("onboard");
		const kind = onboardKind();
		box.hidden = !kind;
		if (!kind) return;
		const text = box.querySelector(".onboard-text");
		if (kind === "homescreen") text.replaceChildren(el("b", "", "Get notified on this iPhone"), el("span", "", "Add pi to your Home Screen first"));
		else text.replaceChildren(el("b", "", "Turn on notifications"), el("span", "", "When pi finishes or needs you"));
		$("onboardYes").onclick = () => {
			store.set("pi-mobile-onboarded", true);
			box.hidden = true;
			if (kind === "native") setNativePush(true);
			else if (kind === "web") setPush(true);
			else toast("In Safari tap Share → Add to Home Screen, open pi from there, then turn notifications on.");
		};
		$("onboardNo").onclick = () => {
			store.set("pi-mobile-onboarded", true);
			box.hidden = true;
		};
	}

	// ── lock-screen notifications ─────────────────────────────────────────────────
	function pushSupported() {
		return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
	}

	/** The app's notification state; iOS Settings can change it any time (inside the app only). */
	function refreshNativePush() {
		if (!window.PiNative) return Promise.resolve();
		const consent = window.PiNative.consent
			? callNative({ type: "consent.status" })
					.then((s) => (S.consent = s?.granted === true))
					.catch(() => {})
			: null;
		return Promise.all([
			callNative({ type: "push.status" })
				.then((s) => {
					S.push.native = s;
					maybeOnboard();
				})
				.catch(() => {}),
			consent,
		]);
	}

	async function revokeConsent() {
		closeSheet();
		try {
			S.consent = (await callNative({ type: "consent.revoke" }))?.granted === true;
			toast("Voice sharing off. pi asks again before voice mode or dictation.");
		} catch (e) {
			toast(e.message, "error");
		}
	}

	async function setNativePush(on) {
		closeSheet();
		try {
			S.push.native = await callNative({ type: "push.enable", on });
			toast(on ? "Notifications on" : "Notifications off");
		} catch (e) {
			toast(`Notifications: ${e.message}`, "error");
			await refreshNativePush();
		}
	}

	async function setPush(on) {
		closeSheet();
		try {
			const reg = await navigator.serviceWorker.register("sw.js");
			await navigator.serviceWorker.ready;
			let sub = await reg.pushManager.getSubscription();
			if (on) {
				if ((await Notification.requestPermission()) !== "granted") throw new Error("notifications are blocked for this site");
				sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(S.push.key) });
				S.push.key = b64u(new Uint8Array(sub.options.applicationServerKey));
				S.push.fromSub = true;
				const ok = await Promise.all(fleet.machines.map((m) => shareSubscription(m.id, sub)));
				// Never "on" with nothing registered: say which computer refused and why.
				if (!ok.some(Boolean)) {
					await sub.unsubscribe().catch(() => {});
					S.push.on = false;
					const why = fleet.machines.map((m) => `${m.name || "your computer"}: ${m.state !== "online" ? "not reachable" : S.notifyWhy.get(m.id) || "no answer"}`);
					throw new Error(`no computer accepted this phone (${why.join("; ")}). Try again when it is online.`);
				}
				S.push.on = true;
				const missed = ok.filter((x) => !x).length;
				toast(missed ? `Notifications on (${missed} computer${missed === 1 ? "" : "s"} not yet: see the menu)` : "Notifications on");
			} else {
				await Promise.all(fleet.machines.map((m) => fleet.rpc(m.id, "push", { subscription: null }).catch(() => {})));
				await sub?.unsubscribe();
				S.push.on = false;
				for (const m of fleet.machines) S.notifyOn.set(m.id, false);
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
			const hub = await fleet.rpc(id, "push", { subscription: sub.toJSON() });
			if (hub?.pushKey && S.push.key && hub.pushKey !== S.push.key) {
				const source = fleet.machines.find((m) => m.id !== id && m.state === "online" && S.pushKeys.get(m.id) === S.push.key);
				if (!source) {
					S.notifyWhy.set(id, "it signs notifications with another key; turn notifications off and on again");
					S.notifyOn.set(id, false);
					return false;
				}
				const vapid = await fleet.rpc(source.id, "vapid", {});
				await fleet.rpc(id, "push", { subscription: sub.toJSON(), vapid });
			}
			S.pushKeys.set(id, S.push.key);
			S.notifyOn.set(id, true);
			S.notifyWhy.delete(id);
			return true;
		} catch (e) {
			S.notifyOn.set(id, false);
			S.notifyWhy.set(id, e.message || "it refused the subscription");
			return false;
		}
	}

	/** Moves every machine to a new signing key, so a removed one can no longer notify this phone. */
	async function rotatePushKey() {
		if (!pushSupported() || !S.push.on) return;
		try {
			const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
			const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
			const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
			const vapid = { publicKey: b64u(raw), privateKey: jwk.d };
			const reg = await navigator.serviceWorker.ready;
			await (await reg.pushManager.getSubscription())?.unsubscribe();
			const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
			S.push.key = vapid.publicKey;
			S.push.fromSub = true;
			await Promise.all(
				fleet.machines.map((m) =>
					fleet
						.rpc(m.id, "push", { subscription: sub.toJSON(), vapid })
						.then(() => S.pushKeys.set(m.id, vapid.publicKey))
						.catch(() => {}),
				),
			);
		} catch {}
	}

	// ── computers ──────────────────────────────────────────────────────────────────
	function awayLine(m) {
		if (m.state === "revoked") return "Removed this phone";
		if (!m.lastSeen) return "Not reached yet";
		const t = new Date(m.lastSeen);
		const today = t.toDateString() === new Date().toDateString();
		return `Offline since ${today ? t.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : t.toLocaleDateString([], { month: "short", day: "numeric" })}`;
	}

	function forgetMachine(id) {
		for (const a of fleet.remove(id)) {
			returned(a);
			S.agents.delete(a);
			S.prompts.delete(a);
		}
		if (!fleet.machines.length) return unpaired("You removed every computer");
		if (!S.agents.has(S.current)) {
			S.current = pickAgent();
			loadCurrent();
		} else setHeader();
		renderAttention();
		sheetLive?.();
		void rotatePushKey();
	}

	/** One computer: where it is, how it's doing, and Remove. */
	function machineSheet(id) {
		const m = fleet.machines.find((x) => x.id === id);
		if (!m) return;
		const sessions = fleet.agentsOf(id).map((a) => S.agents.get(a)).filter(Boolean);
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
						await fleet.rpc(id, "revoke", { ids: [m.d] }).catch(() => {});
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
	function showOffer() {
		const next = S.offers[0];
		if (!next) return;
		const { fromId, offer } = next;
		const done = () => {
			fleet.rpc(fromId, "offerDone", { id: offer.id }).catch(() => {});
			S.offers.shift();
			closeSheet();
			if (S.offers.length) setTimeout(showOffer, 300);
		};
		const add = () => {
			fleet.add({ machine: offer.machine.id, name: offer.machine.name, origin: offer.origin, d: offer.d, k: offer.k });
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
		openSheet(
			(body) => {
				body.appendChild(el("p", "note", `Its pi sessions join your list, next to the others. ${offer.from ? `You asked for this on ${offer.from}.` : ""}`.trim()));
				body.appendChild(el("div", "linkbox", host));
				const yes = el("button", "btn primary", "Add");
				yes.onclick = add;
				const no = el("button", "btn", "Not now");
				no.onclick = async () => {
					// Leave nothing behind there: this phone's key on that computer is revoked.
					await fleet.rpcTo({ origin: offer.origin, d: offer.d, k: offer.k }, "revoke", { ids: [offer.d] }).catch(() => {});
					done();
				};
				body.append(yes, no);
			},
			{ title: `Add ${offer.machine.name}?`, subtitle: offer.from ? `From ${offer.from}` : undefined, unprompted: true },
		);
	}

	/** Another of your computers says this one was removed (`/remote remove`). */
	async function machineRemovedElsewhere(fromId, offer) {
		const m = fleet.byMachine(offer?.machine?.id);
		if (m && !m.primary) {
			await fleet.rpc(m.id, "revoke", { ids: [m.d] }).catch(() => {});
			forgetMachine(m.id);
			toast(`${m.name} removed`);
		}
		fleet.rpc(fromId, "offerDone", { id: offer.id }).catch(() => {});
	}

	/**
	 * Pairs this app with the computer that serves it (while unpaired), or adds another computer, by a
	 * pairing link from `/remote pair` there. `link` comes from a scan: it is filled in and used at once,
	 * exactly as if pasted.
	 */
	function addComputerSheet(link) {
		const first = !S.device;
		openSheet(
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
					scan.onclick = startScan;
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
						closeSheet();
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
	// The iPhone app scans natively (VisionKit, bridge `scan`). A browser uses the camera, with
	// BarcodeDetector where it exists, else the vendored decoder `qr.js` (jsQR), loaded on first use.
	const canScan = () => !!window.PiNative?.scan || !!navigator.mediaDevices?.getUserMedia;

	async function startScan() {
		if (!window.PiNative?.scan) return scanSheet();
		try {
			const r = await callNative({ type: "scan" });
			if (r?.link) addComputerSheet(r.link);
		} catch (e) {
			if (e?.message !== "cancelled") toast(e?.message || "Couldn't scan", "error");
		}
	}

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
		openSheet(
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
		sheetGone = () => {
			alive = false;
			clearTimeout(timer);
			stopStream(stream);
			document.removeEventListener("visibilitychange", hidden);
		};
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
		if (primary) fleet.add({ machine: out.machine?.id, name: out.host, d: out.d, k: out.k, primary: true });
		else fleet.add({ machine: out.machine?.id, name: out.host, origin: url.origin, d: out.d, k: out.k });
		return out.host;
	}

	function openAgent(agent) {
		if (!agent || agent === S.current) return;
		S.current = agent;
		store.set(AGENT_KEY, agent);
		if (S.agents.has(agent)) loadCurrent();
	}

	// ── misc ───────────────────────────────────────────────────────────────────────
	function toast(text, level = "info") {
		const t = el("div", `toast ${level}`);
		if (level !== "info") t.appendChild(icon(level === "error" ? "alert" : "alert"));
		t.appendChild(el("span", "", text));
		t.setAttribute("role", level === "error" ? "alert" : "status");
		$("toasts").appendChild(t);
		setTimeout(() => t.remove(), level === "error" ? 6000 : 3000);
	}
	const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
	function nearBottom() {
		const s = $("scroller");
		return s.scrollHeight - s.scrollTop - s.clientHeight < 120;
	}
	/**
	 * Whether new content should pull the transcript down. It follows the reader, not the distance to the
	 * end: deciding by "near the bottom" on every 80 ms stream tick yanked a slow scroll up back down
	 * before it got 120 px away. Any move up lets go (see `wire()`), and so does opening thinking or a tool
	 * card that then reaches past the screen (it is read from its start); coming back to the very end, or
	 * the jump button, picks it up again. A finger on the transcript holds it still: setting scrollTop
	 * under a drag fights the drag.
	 */
	const follow = { on: true, top: 0, touching: false };
	function following() {
		return follow.on && !follow.touching;
	}
	function scrollToBottom() {
		const s = $("scroller");
		s.scrollTop = s.scrollHeight;
		follow.on = true;
		follow.top = s.scrollTop;
		updateNav();
	}
	/** Room between the transcript's edges and the arrow buttons, and between the top edge and the message the up arrow goes to. */
	const NAV_GAP = 12;
	/**
	 * Your message above the top of the transcript's view, the one going back reaches: the last whose top
	 * is above the view (a long one you are in the middle of counts, it goes to its start). Read from the
	 * DOM each time: a reset replaces every node. Searched from the end, so it stops after a node or two.
	 */
	function previousPrompt() {
		const top = $("scroller").getBoundingClientRect().top + NAV_GAP / 2;
		const list = document.querySelectorAll("#transcript .msg.user");
		for (let i = list.length - 1; i >= 0; i--) if (list[i].getBoundingClientRect().top < top) return list[i];
		return null;
	}
	/** Go back to your previous message, put at the top of the view. Repeated taps step further back. */
	function scrollToPrevious() {
		const n = previousPrompt();
		if (!n) return updateNav();
		const s = $("scroller");
		follow.on = false;
		s.scrollTop += n.getBoundingClientRect().top - s.getBoundingClientRect().top - NAV_GAP;
		follow.top = s.scrollTop;
		updateNav();
	}
	/**
	 * The two floating buttons over the transcript: "your previous message" at the top while one is above
	 * the view, "the end" at the bottom while you are away from it. Rechecked on scroll, on pi's events and
	 * whenever the transcript or its content changes size (cards opening, images loading, the keyboard,
	 * rotating); with no session on screen neither shows. On a transcript too short for both (landscape
	 * with the keyboard up) the up arrow gives way. All reads come before the writes: one layout a frame.
	 */
	let navRaf = 0;
	function updateNav() {
		placeCite(); // what moved the transcript may have moved the selection too
		if (navRaf) return;
		navRaf = requestAnimationFrame(() => {
			navRaf = 0;
			const sc = $("scroller");
			const on = !!S.view;
			const end = on && !nearBottom();
			const prev = on && sc.clientHeight >= 140 && !!previousPrompt();
			const jumpBtn = $("jumpBtn");
			const prevBtn = $("prevBtn");
			// A button that hides itself while focused (the oldest message reached, the end reached) would drop
			// focus to the page: hand it to the other arrow, else, for keyboard use, to the message field.
			const focused = document.activeElement;
			const losing = (focused === jumpBtn && !end) || (focused === prevBtn && !prev);
			const keyboardFocus = losing && focused.matches(":focus-visible");
			jumpBtn.hidden = !end;
			prevBtn.hidden = !prev;
			if (!losing) return;
			const other = focused === jumpBtn ? prevBtn : jumpBtn;
			if (!other.hidden) other.focus({ preventScroll: true });
			else if (keyboardFocus && !$("composer").hidden) $("input").focus({ preventScroll: true });
		});
	}

	// ── wiring ─────────────────────────────────────────────────────────────────────
	function wire() {
		// The composer grows and shrinks (working bar, dictation, attachments); floating controls follow it.
		const composer = $("composer");
		new ResizeObserver(() => document.documentElement.style.setProperty("--composer-h", `${composer.offsetHeight || 0}px`)).observe(composer);
		wireCite();
		$("sessionBtn").onclick = () => S.device && sessionsSheet();
		$("modelBtn").onclick = modelSheet;
		$("menuBtn").onclick = () => {
			if (!S.device) return;
			const before = JSON.stringify([S.push.native, S.consent]);
			menuSheet();
			// Redraw once if the permission changed in Settings since the last look (still the same sheet).
			const title = $("sheetTitle")?.textContent;
			refreshNativePush().then(() => {
				if (JSON.stringify([S.push.native, S.consent]) !== before && !$("sheet").hidden && $("sheetTitle")?.textContent === title) menuSheet();
			});
		};
		$("olderBtn").onclick = loadOlder;
		$("jumpBtn").onclick = () => scrollToBottom(true);
		$("prevBtn").onclick = scrollToPrevious;
		const sc = $("scroller");
		// The top button and the floating connection chip sit just under the transcript's top edge, which moves with
		// the attention bar and the keyboard. offsetTop is the layout position: iOS scrolling the page as the
		// keyboard opens doesn't change it (#app isn't positioned, so it counts from the page's top).
		document.documentElement.style.setProperty("--nav-gap", `${NAV_GAP}px`);
		const navSizes = new ResizeObserver(() => {
			document.documentElement.style.setProperty("--scroller-top", `${sc.offsetTop}px`);
			updateNav();
		});
		// Content growing or shrinking without a scroll (a card opening, an image loading) moves the end too.
		for (const n of [sc, $("transcript"), $("liveTools")]) navSizes.observe(n);
		sc.addEventListener("scroll", () => {
			// At the very end (also when shrinking content clamps scrollTop there) it follows again; any move
			// up, by finger, wheel, keyboard or momentum, lets go. Growing content leaves scrollTop alone.
			if (sc.scrollHeight - sc.scrollTop - sc.clientHeight < 4) follow.on = true;
			else if (sc.scrollTop < follow.top) follow.on = false;
			follow.top = sc.scrollTop;
			updateNav();
		});
		sc.addEventListener("wheel", (e) => e.deltaY < 0 && (follow.on = false), { passive: true });
		// The end of a touch goes to the node it started on, also once that node has left the page, and then
		// it no longer reaches the scroller: streamed text is redrawn every 80 ms and a finished message
		// replaces the streamed one. So the touched node is told too, or the hold would never let go.
		const release = (e) => {
			if (!e.touches.length) follow.touching = false;
		};
		sc.addEventListener(
			"touchstart",
			(e) => {
				follow.touching = true;
				for (const t of ["touchend", "touchcancel"]) e.target.addEventListener(t, release, { once: true, passive: true });
			},
			{ passive: true },
		);
		sc.addEventListener("touchend", release, { passive: true });
		sc.addEventListener("touchcancel", release, { passive: true });
		// Opening thinking or a tool card is for reading it from the start: it lets go, unless what opened
		// still ends on screen. Checked after its own toggle handler, which draws live thinking.
		$("transcript").addEventListener(
			"click",
			(e) => {
				const d = e.target.closest("summary")?.parentElement;
				if (d?.tagName !== "DETAILS" || d.open) return;
				follow.on = false;
				d.addEventListener("toggle", () => requestAnimationFrame(() => sc.scrollHeight - sc.scrollTop - sc.clientHeight < 4 && (follow.on = true)), { once: true });
			},
			true,
		);
		$("sheet").addEventListener("click", (e) => {
			if (e.target.hasAttribute("data-close")) closeSheet();
		});
		$("sendBtn").onclick = send;
		$("stopBtn").onclick = async () => {
			try {
				await call("abort");
			} catch (e) {
				toast(e.message, "error");
			}
		};
		for (const [id, mode] of [
			["modeSteer", "steer"],
			["modeQueue", "followUp"],
		]) {
			$(id).onclick = () => {
				S.mode = mode;
				store.set(MODE_KEY, S.mode);
				updateComposer();
			};
		}
		document.addEventListener("keydown", (e) => {
			if (viewer) {
				if (e.key === "Escape") closeViewer();
				else if (e.key === "ArrowLeft") viewer.step(-1);
				else if (e.key === "ArrowRight") viewer.step(1);
				else if (e.key === "Tab") {
					const f = [...viewer.node.querySelectorAll("button")];
					const i = f.indexOf(document.activeElement);
					e.preventDefault();
					f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length]?.focus();
				}
				return;
			}
			if (e.key !== "Escape" || $("sheet").hidden) return;
			// A popover in the sheet goes first. (The browser would close it too, but only after this.)
			const pop = $("sheet").querySelector("[popover][data-open]");
			if (!pop) return closeSheet();
			e.preventDefault();
			pop.hidePopover();
		});
		const input = $("input");
		input.addEventListener("input", () => {
			autosize();
			updateSend();
			suggest();
		});
		input.addEventListener("keydown", (e) => {
			// Enter sends on a hardware keyboard; on touch keyboards Enter inserts a newline.
			const touch = matchMedia("(pointer: coarse)").matches;
			if (e.key === "Enter" && !e.shiftKey && !e.isComposing && (!touch || e.metaKey || e.ctrlKey)) {
				e.preventDefault();
				send();
			}
		});
		input.addEventListener("paste", (e) => {
			const files = [...(e.clipboardData?.files || [])];
			if (files.length) {
				e.preventDefault();
				if (!S.sending) addFiles(files);
			}
		});
		$("attachBtn").onclick = () => $("fileInput").click();
		$("fileInput").onchange = (e) => {
			addFiles([...e.target.files]);
			e.target.value = "";
		};
	}

	// ── the on-screen keyboard ─────────────────────────────────────────────────────
	// iOS doesn't shrink the layout viewport for the keyboard and keeps env(safe-area-inset-bottom) at 34 px
	// while it is up, so the composer's bottom padding left a gap above the keyboard (its accessory bar) and
	// the page scrolled the header away. While the keyboard is open the app takes the visible height and the
	// composer drops the inset (`html.kb`, `--kb`). Heights come from the iPhone app as the keyboard starts to
	// move (native/ios/BRIDGE.md `keyboard`), else from visualViewport (Safari, Home Screen app).
	let nativeKeyboard = false;
	function keyboard(height, ms = 0) {
		const open = height > 80;
		const root = document.documentElement;
		if (open === root.classList.contains("kb") && (!open || root.style.getPropertyValue("--kb") === `${Math.round(height)}px`)) return;
		root.style.setProperty("--kb", `${open ? Math.round(height) : 0}px`);
		root.style.setProperty("--kb-ms", `${Math.max(0, ms)}ms`);
		root.classList.toggle("kb", open);
		// iOS scrolled the page to show the field; the app now fits above the keyboard, so put it back.
		if (open) {
			requestAnimationFrame(() => window.scrollTo(0, 0));
			// WebKit may reveal the field again once the keyboard has settled.
			setTimeout(() => document.documentElement.classList.contains("kb") && window.scrollTo(0, 0), Math.max(0, ms) + 60);
		}
	}
	function watchKeyboard() {
		// Putting the keyboard away without the accessory bar's Done (the iPhone app hides that bar): a swipe down on
		// the transcript, as in Messages. The page fits above the keyboard and doesn't scroll as a whole, so the
		// web view's own swipe-to-dismiss never fires; the transcript's scroller does it instead.
		let startY = null;
		const scroller = $("scroller");
		scroller.addEventListener("touchstart", (e) => (startY = e.touches.length === 1 ? e.touches[0].clientY : null), { passive: true });
		scroller.addEventListener(
			"touchmove",
			(e) => {
				if (startY === null || !document.documentElement.classList.contains("kb")) return;
				if (e.touches[0].clientY - startY > 24) {
					startY = null;
					document.activeElement?.blur?.();
				}
			},
			{ passive: true },
		);
		const vv = window.visualViewport;
		if (!vv) return;
		const editing = () => document.activeElement?.matches?.("input, textarea, [contenteditable]") ?? false;
		const update = () => {
			if (nativeKeyboard) return;
			// Pinch zoom also shrinks the visual viewport: only a keyboard over a field counts.
			const covered = vv.scale > 1.01 || !editing() ? 0 : window.innerHeight - vv.height;
			keyboard(covered);
		};
		vv.addEventListener("resize", update);
		document.addEventListener("focusout", () => setTimeout(update, 50));
	}

	async function main() {
		wire();
		watchKeyboard();
		if (window.PiNative) {
			// A tapped notification: show that session (native/ios/BRIDGE.md `focus`).
			window.PiNative.focus = (machine, agent) => {
				closeSheet();
				openAgent(String(agent || ""));
			};
			// The keyboard's covered height, as it starts to move (BRIDGE.md `keyboard`).
			window.PiNative.keyboard = ({ height, duration } = {}) => {
				nativeKeyboard = true;
				keyboard(Number(height) || 0, Number(duration) || 0);
			};
			refreshNativePush();
		}
		// Opened from a notification: jump to that session.
		const query = new URLSearchParams(location.search);
		const fromPush = query.get("agent");
		if (fromPush) store.set(AGENT_KEY, fromPush);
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
					S.push.key = b64u(new Uint8Array(k));
					S.push.fromSub = true;
					S.push.on = true;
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

	// What voice.js needs from the app.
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
		machineOf: (agent) => fleet.machineOf(agent),
		voiceMode,
		reachable,
		openAgent,
		autosize,
		updateSend,
		sendText,
		images: composerImages,
		files: composerFiles,
		clearAttachments,
		attachmentsRead,
		mdNode,
		openSheet,
		sessionsSheet,
		loadCurrent,
		statusLine,
		icon,
		input: () => $("input"),
	};

	main();
})();
