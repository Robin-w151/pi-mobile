// What voice.js and draft.js need of the app, as `window.PiMobile`, and what the stores tell them.
import { openSessions } from "../lib/sessions/list/open.ts";
import { statusLine as statusOf } from "../lib/sessions/status.ts";
import { chat } from "../lib/shared/markdown/md.ts";
import { scrollable } from "../lib/shared/markdown/scrollable.ts";
import OldSheet from "./OldSheet.svelte";
import { S, stores } from "./state.svelte.ts";

(() => {
	const $ = (id) => document.getElementById(id);

	// ── state ──────────────────────────────────────────────────────────────────────
	// Shared with Svelte: the stores hold it. `S` reads them under the names used here (state.svelte.ts).
	const { sheets, connection, sessions, transcript, composer } = stores;
	const toast = stores.toasts.show;
	const { call, rpc, speechCall, machineName, reachable } = connection;
	const { loadCurrent, openAgent } = transcript;
	const several = () => connection.several;

	// ── machines and their events ──────────────────────────────────────────────────
	connection.listen({ state: machineStateChanged });
	transcript.listen({ event: (ev) => window.PiVoice?.onEvent(ev) });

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
		startVoiceMode: () => $("voiceBtn").click(),
		voiceSheet: () => window.PiVoice.sheet(),
		loadCurrent,
		statusLine,
		icon,
		input: () => $("input"),
	};
})();
