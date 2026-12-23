// The transcript of the session on screen: loading it, and keeping it, the list of sessions and the session on
// screen true as pi's events arrive. Which event waits, is dropped or applied is decided in events.ts.

import { getContext, setContext } from "svelte";
import type { CompactReason, HubEvent } from "../../../../src/protocol.ts";
import { getConnectionStore, type HubReply } from "../connection/connection.svelte.ts";
import { Unauthorized } from "../connection/fleet.ts";
import { getSessionsStore } from "../sessions/sessions.svelte.ts";
import { afterSnapshot, answerFor, isSessionEvent, route, streamed, streamOf, toolEnded, toolStarted, writing, type RunningTool, type Snapshot, type Stream } from "./events.ts";
import { toolLook } from "./tools/look.ts";

const PROTOCOL = 1; // src/protocol.ts
/** How many items load at once. */
const PAGE = 120;

export type NoticeLevel = "info" | "warning" | "error";
/** The events that change a session on screen, as they are drawn. */
export type DrawnEvent = Extract<HubEvent, { type: "stream_start" | "stream" | "item" | "tool_start" | "tool_update" | "tool_end" }>;
/** A compaction that just finished. */
export interface Compacted {
	agent: string;
	id: string;
	tokensBefore: number;
	reason: CompactReason;
}

/**
 * What pi did, for stores created later. pi's events as they come, except that a session's leaving is told only
 * once it is for good, as `gone`; one that came back with a new session is `renewed`, in place of its `info`.
 */
export type SessionEvent = HubEvent | { type: "renewed"; agent: string; info: Extract<HubEvent, { type: "info" }>["info"] | undefined } | { type: "gone"; agent: string };
export interface TranscriptListener {
	event?(ev: SessionEvent): void;
	/** A computer's sessions were taken afresh, after every (re)connect. */
	synced?(id: string, hub: HubReply): void;
}

/** The drawing the old scripts do for the store. Each hook goes when its part of the page moves to Svelte. */
export interface TranscriptHooks {
	/** The transcript is about to load: empty it. Without `agent` there is no session to show. */
	cleared(agent: string | null): void;
	/** Draw what loaded. Events that arrived meanwhile follow as `event`. */
	drawn(snap: Snapshot): void;
	/** All is drawn. `compacted`: it was loaded because of this compaction. */
	loaded(snap: Snapshot, compacted: Compacted | null): void;
	failed(message: string): void;
	/** Draw older messages before the others. */
	older(snap: Snapshot): void;
	/** Draw one event; the store's state has it already. */
	event(ev: DrawnEvent): void;
	/** A session's info or questions changed, or it left (`gone`). Without `ev`, any of them may have. */
	sessionsChanged(ev?: HubEvent | { type: "gone"; agent: string }): void;
	notice(text: string, level?: NoticeLevel): void;
}

export interface TranscriptView {
	readonly agent: string;
	readonly loading: boolean;
	/** How many older items aren't loaded. */
	readonly start: number;
	readonly total: number;
	/** The message pi is writing. Which one is reactive, its text isn't: it grows in place. */
	readonly stream: Stream | null;
}

export interface TranscriptStoreInterface {
	/** The transcript on screen. A new object for every load, so compare it after an `await`. */
	readonly view: TranscriptView | null;
	/** A compaction that just finished, until the transcript has loaded again. */
	readonly compacted: Compacted | null;
	/** What pi is doing right now, in one word: the running tool, else what it writes. */
	readonly phase: string;

	/** Loads the session on screen (again). */
	loadCurrent: () => Promise<void>;
	/** Loads the messages before those on screen. */
	loadOlder: () => Promise<void>;
	openAgent: (agent: string | null | undefined) => void;
	/** Opens another session when the one on screen is no longer shared; true if it did. */
	leaveMissing: () => boolean;
	/** Forgets all sessions and the transcript (unpaired). */
	clear: () => void;
	/** Calls `listener` for what pi does, in the order listeners were added. Returns how to stop. */
	listen: (listener: TranscriptListener) => () => void;
	setHooks: (hooks: Partial<TranscriptHooks>) => void;
}

// Kept as it is ($state.raw below), so `view === this.view` tells whether it is still on screen. What components
// show of it is reactive by field.
class View implements TranscriptView {
	loading = $state(true);
	start = $state(0);
	total = $state(0);
	stream = $state.raw<Stream | null>(null);
	writing = $state(writing(null));
	running = $state.raw<readonly RunningTool[]>([]);
	/** The last event in the snapshot. */
	n = 0;
	/** Events that arrived before the snapshot. */
	pending: HubEvent[] = [];
	readonly agent: string;

	constructor(agent: string) {
		this.agent = agent;
	}
}

class TranscriptStore implements TranscriptStoreInterface {
	private readonly connection = getConnectionStore();
	private readonly sessions = getSessionsStore();
	private readonly listeners = new Set<TranscriptListener>();
	private hooks: Partial<TranscriptHooks> = {};

	view = $state.raw<View | null>(null);
	compacted = $state.raw<Compacted | null>(null);
	phase = $derived.by(() => {
		const tool = this.view?.running[0];
		return tool ? toolLook(tool.name).doing : (this.view?.writing ?? writing(null));
	});

	constructor() {
		this.connection.listen({
			hello: (id) => this.resync(id),
			event: (_id, ev) => {
				if (!("offer" in ev)) this.handleEvent(ev);
			},
		});
	}

	setHooks = (hooks: Partial<TranscriptHooks>): void => {
		this.hooks = hooks;
	};
	listen = (listener: TranscriptListener): (() => void) => {
		this.listeners.add(listener);
		return () => void this.listeners.delete(listener);
	};
	private tell(ev: SessionEvent): void {
		for (const l of [...this.listeners]) l.event?.(ev);
	}

	loadCurrent = async (): Promise<void> => {
		const agent = this.sessions.current;
		if (this.compacted && this.compacted.agent !== agent) this.compacted = null; // you moved on: not news here
		this.hooks.cleared?.(agent);
		if (!agent) return;
		const view = new View(agent);
		this.view = view;
		try {
			await this.connection.focus(agent);
			const snap = await answerFor<View, Snapshot>(view, () => this.view, () => this.connection.call("snapshot", { limit: PAGE }, agent));
			if (!snap) return;
			view.n = snap.n || 0;
			view.start = snap.start;
			view.total = snap.total;
			view.stream = snap.streaming ? streamOf(snap.streaming) : null;
			view.writing = writing(view.stream);
			view.running = snap.tools;
			const { session, apply, again } = afterSnapshot(view.pending, view.n);
			this.sessions.setAgent(snap.info);
			this.sessions.setPrompts(agent, snap.prompts);
			for (const ev of session) this.applySessionEvent(ev);
			this.hooks.drawn?.(snap);
			view.loading = false;
			view.pending = [];
			for (const ev of apply) this.applyAgentEvent(ev);
			// A reset among them is loading the transcript again.
			if (this.view !== view) return void this.view?.pending.push(...again);
			const compacted = this.compacted;
			this.compacted = null;
			this.hooks.loaded?.(snap, compacted);
		} catch (e: any) {
			if (e instanceof Unauthorized) return; // the connection's `revoked` handles it
			if (this.view === view) this.hooks.failed?.(e.message);
		}
	};

	loadOlder = async (): Promise<void> => {
		const view = this.view;
		if (!view || view.start === 0) return;
		const snap = await answerFor<View, Snapshot>(view, () => this.view, () => this.connection.call("snapshot", { limit: PAGE, before: view.start }));
		if (!snap) return;
		view.start = snap.start;
		this.hooks.older?.(snap);
	};

	openAgent = (agent: string | null | undefined): void => {
		if (!agent || agent === this.sessions.current) return;
		this.sessions.show(agent);
		if (this.sessions.agents.has(agent)) void this.loadCurrent();
	};

	leaveMissing = (): boolean => {
		const { current, agents } = this.sessions;
		if (current && agents.has(current)) return false;
		this.sessions.pick();
		void this.loadCurrent();
		return true;
	};

	clear = (): void => {
		this.sessions.clear();
		this.view = null;
	};

	/** A computer said hello (first connect, or after a gap it couldn't replay): take its sessions fresh. */
	private resync = async (id: string): Promise<void> => {
		const { connection, sessions } = this;
		try {
			const hub = await connection.askHub(id);
			if (hub.protocol !== undefined && hub.protocol !== PROTOCOL) {
				this.hooks.notice?.(`${hub.host} runs a different pi-mobile version; update it to use it here`, "warning");
				return;
			}
			const mine = new Set(hub.agents.map((a) => a.agent));
			for (const a of connection.agentsOf(id)) if (!mine.has(a)) sessions.remove(a);
			connection.adopt(id, [...mine]);
			for (const a of hub.agents) sessions.setAgent(a);
			// A session the app was waiting for is back without an info event of its own (the gap wasn't replayed).
			for (const a of hub.agents) {
				if (!sessions.returned(a.agent)) continue;
				sessions.clearPrompts(a.agent);
				this.tell({ type: "renewed", agent: a.agent, info: a });
			}
			for (const l of [...this.listeners]) l.synced?.(id, hub);
			if (!sessions.current || !sessions.agents.has(sessions.current)) sessions.pick();
			const { current } = sessions;
			// Not when another computer's session is on screen and loaded: it goes on undisturbed.
			if (!current || connection.machineOf(current) === id || this.view?.agent !== current) await this.loadCurrent();
			this.hooks.sessionsChanged?.();
		} catch (e: any) {
			if (e instanceof Unauthorized) return;
			this.hooks.notice?.(`Sync failed: ${e.message}`, "error");
		}
	};

	/** A session is gone for good: forget it, and open another one if it was on screen. */
	private left(agent: string): void {
		this.tell({ type: "gone", agent });
		this.sessions.remove(agent);
		const closed = this.sessions.stopClosing(agent);
		if (agent === this.sessions.current) {
			if (!closed) this.hooks.notice?.("That pi session stopped sharing", "warning");
			this.leaveMissing();
		}
		this.hooks.sessionsChanged?.({ type: "gone", agent });
	}

	private handleEvent(ev: HubEvent): void {
		const { sessions } = this;
		const { agent } = ev;
		if (ev.type === "info" && sessions.leaving.has(agent)) this.tell({ type: "renewed", agent, info: ev.info });
		else if (ev.type !== "gone") this.tell(ev);

		if (ev.type === "gone") {
			if (agent !== sessions.current) return this.left(agent);
			sessions.waitFor(agent, () => this.left(agent));
			this.hooks.sessionsChanged?.(ev);
			return;
		}
		if (isSessionEvent(ev)) {
			this.applySessionEvent(ev);
			// The snapshot on its way may be older than this.
			if (this.view?.loading && this.view.agent === agent) this.view.pending.push(ev);
			if (ev.type === "info") this.arrived(agent, ev.info.spawn);
			this.hooks.sessionsChanged?.(ev);
			return;
		}
		if (ev.type === "reset") {
			if (ev.compacted && agent === sessions.current) this.compacted = { agent, ...ev.compacted };
			// A session this phone closed that starts afresh instead: pi found it was the last one on its computer.
			if (sessions.stopClosing(agent)) this.hooks.notice?.(`${sessions.agents.get(agent)?.name || "pi"} started a new session: it's the last pi there`);
		}
		switch (route(ev, sessions.current, this.view)) {
			case "other":
				if (ev.type === "notice" && ev.level !== "info") this.hooks.notice?.(`${sessions.agents.get(agent)?.name || "pi"}: ${ev.text}`, ev.level);
				return;
			case "queue":
				this.view?.pending.push(ev);
				return;
			case "apply":
				this.applyAgentEvent(ev);
		}
	}

	private applySessionEvent(ev: HubEvent): void {
		if (ev.type === "info") this.sessions.setAgent(ev.info);
		else if (ev.type === "prompt") this.sessions.addPrompt(ev.agent, ev.prompt);
		else if (ev.type === "prompt_end") this.sessions.endPrompt(ev.agent, ev.id);
	}

	/** An info came: open its session if this phone was waiting for it. */
	private arrived(agent: string, spawn: string | undefined): void {
		const { sessions } = this;
		// A session this phone asked herdr to start has arrived: open it.
		if (sessions.spawning && spawn === sessions.spawning) {
			sessions.setSpawning(null);
			this.openAgent(agent);
		}
		if (!sessions.current) {
			sessions.show(agent);
			void this.loadCurrent();
		} else if (sessions.returned(agent)) {
			sessions.clearPrompts(agent); // questions of the session it left
			if (agent === sessions.current) void this.loadCurrent();
		}
	}

	private applyAgentEvent(ev: HubEvent): void {
		const view = this.view;
		if (!view) return;
		switch (ev.type) {
			case "reset":
				void this.loadCurrent();
				return;
			case "notice":
				this.hooks.notice?.(ev.text, ev.level);
				return;
			case "stream_start":
				this.setStream(view, { key: ev.key, blocks: [] });
				break;
			case "stream":
				this.setStream(view, streamed(view.stream, ev));
				break;
			case "item":
				if (ev.replaces && view.stream?.key === ev.replaces) this.setStream(view, null);
				if (ev.item.k === "tool") view.running = toolEnded(view.running, ev.item.id);
				break;
			case "tool_start":
				view.running = toolStarted(view.running, ev.id, ev.name);
				break;
			case "tool_end":
				view.running = toolEnded(view.running, ev.id);
				break;
			case "tool_update":
				break;
			default:
				return;
		}
		this.hooks.event?.(ev);
	}

	private setStream(view: View, stream: Stream | null): void {
		view.stream = stream;
		view.writing = writing(stream);
	}
}

const DEFAULT_KEY = Symbol("root_transcript_store");

export function getTranscriptStore(key: symbol = DEFAULT_KEY): TranscriptStoreInterface {
	return getContext(key);
}

export function setTranscriptStore(key: symbol = DEFAULT_KEY): TranscriptStoreInterface {
	return setContext(key, new TranscriptStore());
}
