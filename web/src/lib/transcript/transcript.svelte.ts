// The transcript of the session on screen: loading it, and keeping it, the list of sessions and the session on
// screen true as pi's events arrive. Which event waits, is dropped or applied is decided in events.ts.

import { flushSync, getContext, setContext } from "svelte";
import type { AgentInfo, CompactReason, HubEvent } from "../../../../src/protocol.ts";
import { getConnectionStore, type HubReply } from "../connection/connection.svelte.ts";
import { Unauthorized } from "../connection/fleet.ts";
import { getSessionsStore } from "../sessions/sessions.svelte.ts";
import { getToastsStore, ToastLevel } from "../shared/toasts/toasts.svelte.ts";
import { afterSnapshot, answerFor, grow, isSessionEvent, route, Route, type RunningTool, type Snapshot, streamOf, toolEnded, toolStarted, writing } from "./events.ts";
import { ItemList, type Page } from "./items.svelte.ts";
import type { LiveMessage } from "./live/live.svelte.ts";
import { tokenCount } from "./messages/words.ts";
import { type Place, Scroll, type ScrollInterface } from "./scroll/scroll.svelte.ts";
import { toolLook } from "./tools/look.ts";
import type { Step } from "./tools/step.svelte.ts";

const PROTOCOL = 1; // src/protocol.ts
/** How many items load at once. */
const PAGE = 120;
/** What pi writes comes about every 60 ms. It is collected for this long, then drawn. */
const COLLECT_MS = 80;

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

/** What stands in the transcript's place. */
export type Empty =
	| { kind: "pairing" }
	/** Not paired: how to do it. `reason`: why it isn't any more, or why pairing failed. */
	| { kind: "unpaired"; reason?: string }
	| { kind: "connecting" }
	/** No computer shares a session. */
	| { kind: "none" }
	| { kind: "loading" }
	| { kind: "failed"; message: string }
	/** The session has no messages yet. */
	| { kind: "new" };

export interface TranscriptView {
	readonly agent: string;
	readonly loading: boolean;
	/** How many older items aren't loaded. */
	readonly start: number;
	readonly total: number;
}

export interface TranscriptStoreInterface {
	/** The transcript on screen. A new object for every load, so compare it after an `await`. */
	readonly view: TranscriptView | null;
	/** What is in it, oldest first. */
	readonly pages: ReadonlyArray<Page>;
	/** Tools that run without a step in it, e.g. because their message isn't loaded. */
	readonly stepless: ReadonlyArray<Step>;
	/** What stands in its place, if anything. */
	readonly empty: Empty | null;
	/** The id of the compaction whose line was just drawn, for a moment. */
	readonly fresh: string | null;
	readonly scroll: ScrollInterface;
	/** A compaction that just finished, until the transcript has loaded again. */
	readonly compacted: Compacted | null;
	/** What pi is doing right now, in one word: the running tool, else what it writes. */
	readonly phase: string;

	/** Loads the session on screen (again). */
	loadCurrent: () => Promise<void>;
	/** Loads the messages before those on screen, which stay where they are. */
	loadOlder: () => Promise<void>;
	openAgent: (agent: string | null | undefined) => void;
	/** For what happens before there are sessions: pairing and connecting. */
	setEmpty: (empty: Empty) => void;
	/** Opens another session when the one on screen is no longer shared; true if it did. */
	leaveMissing: () => boolean;
	/** Forgets all sessions and the transcript (unpaired). */
	clear: () => void;
	/** Calls `listener` for what pi does, in the order listeners were added. Returns how to stop. */
	listen: (listener: TranscriptListener) => () => void;
}

// Kept as it is ($state.raw below), so `view === this.view` tells whether it is still on screen. What components
// show of it is reactive by field.
class View implements TranscriptView {
	loading = $state(true);
	start = $state(0);
	total = $state(0);
	/** The message pi is writing. */
	live: LiveMessage | null = null;
	writing = $state(writing(null));
	running = $state.raw<readonly RunningTool[]>([]);
	/** The last event in the snapshot. */
	n = 0;
	/** pi's session in the snapshot: after /new or /resume the same agent has another one. */
	sessionId = "";
	/** Events that arrived before the snapshot. */
	pending: HubEvent[] = [];
	readonly agent: string;

	constructor(agent: string) {
		this.agent = agent;
	}
}

class TranscriptStore implements TranscriptStoreInterface {
	private readonly toasts = getToastsStore();
	private readonly connection = getConnectionStore();
	private readonly sessions = getSessionsStore();
	private readonly listeners = new Set<TranscriptListener>();

	private readonly list = new ItemList();
	/** The timer that draws what pi wrote. */
	private collecting: ReturnType<typeof setTimeout> | undefined;
	/** The key of the last message that left the screen while pi was writing it. */
	private dropped?: string;

	/** Where you were reading when the connection was lost, until the transcript has loaded again; the rest as in the view. */
	private reading: { place: Place; start: number; sessionId: string } | null = null;

	view = $state.raw<View | null>(null);
	empty = $state.raw<Empty | null>(null);
	fresh = $state<string | null>(null);
	readonly scroll: ScrollInterface = new Scroll(() => !!this.view);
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

	get pages(): readonly Page[] {
		return this.list.pages;
	}
	get stepless(): readonly Step[] {
		return this.list.stepless;
	}

	listen = (listener: TranscriptListener): (() => void) => {
		this.listeners.add(listener);
		return () => void this.listeners.delete(listener);
	};
	private tell(ev: SessionEvent): void {
		for (const l of [...this.listeners]) l.event?.(ev);
	}

	loadCurrent = (): Promise<void> => this.load(false);

	/** `reconnected`: the same session after a gap, so you stay where you were reading. Otherwise it opens at its end. */
	private async load(reconnected: boolean): Promise<void> {
		const agent = this.sessions.current;
		const old = this.view;
		if (!old || old.agent !== agent) this.reading = null;
		else if (!old.loading) {
			const place = reconnected ? this.scroll.place() : null;
			this.reading = place && { place, start: old.start, sessionId: old.sessionId };
		} // else a load that failed or was overtaken: the place is still to be restored
		if (this.compacted && this.compacted.agent !== agent) this.compacted = null; // you moved on: not news here
		const view = agent ? new View(agent) : null;
		this.clean(view, { kind: agent ? "loading" : "none" });
		if (!agent || !view) return;
		const online = this.connection.reachable(agent);
		try {
			await this.connection.focus(agent);
			const snap = await answerFor<View, Snapshot>(view, () => this.view, () => this.connection.call("snapshot", { limit: PAGE }, agent));
			if (!snap) return;
			// Another session (/new, /resume) opens at its end.
			const reading = this.reading?.sessionId === snap.info.sessionId ? this.reading : null;
			// You had loaded earlier messages, or many came since: what you were reading is before these.
			if (reading && reading.start < snap.start) {
				const earlier = await answerFor<View, Snapshot>(view, () => this.view, () => this.connection.call("snapshot", { limit: snap.start - reading.start, before: snap.start }, agent));
				if (!earlier) return;
				snap.items = [...earlier.items, ...snap.items];
				snap.start = earlier.start;
			}
			view.n = snap.n || 0;
			view.sessionId = snap.info.sessionId;
			view.start = snap.start;
			view.total = snap.total;
			view.running = snap.tools;
			const { session, apply, again } = afterSnapshot(view.pending, view.n);
			this.sessions.setAgent(snap.info);
			this.sessions.setPrompts(agent, snap.prompts);
			for (const ev of session) this.applySessionEvent(ev);
			this.list.reset(snap.items);
			this.setLive(view, snap.streaming ? this.list.stream(streamOf(snap.streaming)) : null);
			for (const t of snap.tools) {
				this.list.start({ ...t, args: "" });
				if (t.output) this.list.say(t.id, t.output);
			}
			this.empty = null;
			view.loading = false;
			view.pending = [];
			flushSync(); // what follows measures the page
			for (const ev of apply) this.applyAgentEvent(ev);
			// A reset among them is loading the transcript again.
			if (this.view !== view) return void this.view?.pending.push(...again);
			const compacted = this.compacted;
			this.compacted = null;
			this.reading = null;
			if (!reading || !this.scroll.restore(reading.place)) this.scroll.toEnd();
			if (compacted) this.showCompacted(compacted);
			if (this.list.isEmpty) this.empty = { kind: "new" };
		} catch (e: any) {
			if (e instanceof Unauthorized) return; // Refused.svelte says so; trying again loads this again
			// The connection dropped meanwhile, e.g. the pi that served it was closed and another one takes over: its
			// hello loads this again. Not when the computer answered with an error.
			const dropped = online && !e.answered && (await this.connection.dropped(agent));
			if (dropped || this.view !== view) return;
			this.empty = { kind: "failed", message: e.message };
		}
	}

	/** Leaves nothing of the transcript on screen, for `view` to load. */
	private clean(view: View | null, empty: Empty): void {
		this.drop(view);
		this.empty = empty;
	}

	/** Takes the transcript off the screen, with what waits to be drawn. */
	private drop(next: View | null): void {
		clearTimeout(this.collecting);
		this.collecting = undefined;
		this.dropped = this.view?.live?.key ?? this.dropped;
		this.view = next;
		this.list.clear();
	}

	/**
	 * A compaction of the session on screen just finished and the transcript loaded again: says so and lights up the new
	 * line. Only one you asked for moves the view there: pi compacts by itself right after a run, while you read its
	 * answer, or in the middle of one, which it goes straight on with.
	 */
	private showCompacted({ id, tokensBefore, reason }: Compacted): void {
		this.toasts.show(tokensBefore ? `Context compacted · was ${tokenCount(tokensBefore)} tokens` : "Context compacted");
		this.fresh = id;
		setTimeout(() => this.fresh === id && (this.fresh = null), 1200);
		if (reason === "manual") this.scroll.holdOn(`i-${id}`);
	}

	loadOlder = async (): Promise<void> => {
		const view = this.view;
		if (!view || view.start === 0) return;
		const snap = await answerFor<View, Snapshot>(view, () => this.view, () => this.connection.call("snapshot", { limit: PAGE, before: view.start }));
		if (!snap) return;
		this.scroll.keepPlace(() => {
			view.start = snap.start;
			this.list.prepend(snap.items);
			flushSync();
		});
	};

	openAgent = (agent: string | null | undefined): void => {
		if (!agent) return;
		// Opening the one on screen again is a way out when it couldn't be loaded.
		if (agent === this.sessions.current && this.empty?.kind !== "failed") return;
		this.sessions.show(agent);
		if (this.sessions.agents.has(agent)) void this.loadCurrent();
		else this.clean(null, { kind: "loading" }); // e.g. from a notification: `arrived` loads it
	};

	setEmpty = (empty: Empty): void => {
		this.empty = empty;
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
		this.drop(null);
	};

	/** A computer said hello (first connect, or after a gap it couldn't replay): take its sessions fresh. */
	private resync = async (id: string): Promise<void> => {
		const { connection, sessions } = this;
		try {
			const hub = await connection.askHub(id);
			if (hub.protocol !== undefined && hub.protocol !== PROTOCOL) {
				const why = `${hub.host} runs a different Pilark version; update it to use it here`;
				this.toasts.show(why, ToastLevel.Warning);
				this.stopLoading(id, why);
				return;
			}
			const mine = new Set(hub.agents.map((a) => a.agent));
			for (const a of connection.agentsOf(id)) if (!mine.has(a)) sessions.remove(a);
			connection.adopt(id, [...mine]);
			// Paired again, a computer is a new one here: what ended meanwhile belongs to none.
			for (const a of [...sessions.agents.keys()]) if (!connection.machineOf(a) && !sessions.leaving.has(a)) sessions.remove(a);
			for (const a of hub.agents) {
				this.checkClosing(a);
				sessions.setAgent(a);
			}
			// A session the app was waiting for is back without an info event of its own (the gap wasn't replayed).
			for (const a of hub.agents) {
				if (!sessions.returned(a.agent)) continue;
				sessions.clearPrompts(a.agent);
				this.tell({ type: "renewed", agent: a.agent, info: a });
			}
			for (const l of [...this.listeners]) l.synced?.(id, hub);
			// One that started during the gap has no info event either.
			const started = hub.agents.find((a) => this.awaited(a));
			if (started) sessions.show(started.agent);
			if (!sessions.current || !sessions.agents.has(sessions.current)) sessions.pick();
			const { current } = sessions;
			// Not when another computer's session is on screen and loaded: it goes on undisturbed.
			if (!current || connection.machineOf(current) === id || this.view?.agent !== current) await this.load(true);
		} catch (e: any) {
			if (e instanceof Unauthorized) return;
			this.toasts.show(`Sync failed: ${e.message}`, ToastLevel.Error);
			this.stopLoading(id, e.message);
		}
	};

	/** The sync that a dropped load waits for (`loadCurrent`) failed: say so, with a way to try again. */
	private stopLoading(id: string, message: string): void {
		const { view } = this;
		if (view?.loading && this.connection.machineOf(view.agent) === id) this.empty = { kind: "failed", message };
	}

	/** Whether a session this phone closed goes on after all. Call it before its new info is set. */
	private checkClosing(info: AgentInfo): void {
		const { sessions } = this;
		const known = sessions.agents.get(info.agent);
		// It left and is back: pi found it was the last one on its computer.
		if (!known && sessions.stopClosing(info.agent)) this.toasts.show(`${info.name} started a new session: it's the last pi there`);
		// It works on something new, so it didn't quit. Not one that still says "working": that is the run closing it stops.
		else if (known?.status === "idle" && info.status === "working") sessions.stopClosing(info.agent);
	}

	/** A session is gone for good: forget it, and open another one if it was on screen. */
	private left(agent: string): void {
		this.tell({ type: "gone", agent });
		this.sessions.remove(agent);
		const closed = this.sessions.closing.has(agent);
		if (agent === this.sessions.current) {
			if (!closed) this.toasts.show("That pi session stopped sharing", ToastLevel.Warning);
			this.leaveMissing();
		}
	}

	private handleEvent(ev: HubEvent): void {
		const { sessions } = this;
		const { agent } = ev;
		if (ev.type === "info" && sessions.leaving.has(agent)) this.tell({ type: "renewed", agent, info: ev.info });
		else if (ev.type !== "gone") this.tell(ev);

		if (ev.type === "gone") {
			// Nothing to wait for when it isn't on screen, or when this phone closed it.
			if (agent !== sessions.current || sessions.closing.has(agent)) return this.left(agent);
			sessions.waitFor(agent, () => this.left(agent));
			return;
		}
		if (isSessionEvent(ev)) {
			if (ev.type === "info") this.checkClosing(ev.info);
			this.applySessionEvent(ev);
			// The snapshot on its way may be older than this.
			if (this.view?.loading && this.view.agent === agent) this.view.pending.push(ev);
			if (ev.type === "info") this.arrived(ev.info);
			return;
		}
		if (ev.type === "reset" && ev.compacted && agent === sessions.current) this.compacted = { agent, ...ev.compacted };
		switch (route(ev, sessions.current, this.view)) {
			case Route.Other:
				if (ev.type === "notice" && ev.level !== ToastLevel.Info) this.toasts.show(`${sessions.agents.get(agent)?.name || "pi"}: ${ev.text}`, ev.level);
				return;
			case Route.Queue:
				this.view?.pending.push(ev);
				return;
			case Route.Apply:
				this.applyAgentEvent(ev);
		}
	}

	private applySessionEvent(ev: HubEvent): void {
		if (ev.type === "info") this.sessions.setAgent(ev.info);
		else if (ev.type === "prompt") this.sessions.addPrompt(ev.agent, ev.prompt);
		else if (ev.type === "prompt_end") this.sessions.endPrompt(ev.agent, ev.id);
	}

	/** Whether this is the session this phone asked to start or to resume. It has arrived then, so the phone stops waiting. */
	private awaited({ spawn, sessionId }: AgentInfo): boolean {
		const { sessions } = this;
		const started = !!sessions.spawning && spawn === sessions.spawning;
		const resumed = !!sessions.resuming && sessionId === sessions.resuming;
		if (started) sessions.setSpawning(null);
		if (resumed) sessions.setResuming(null);
		return started || resumed;
	}

	/** An info came: open its session if this phone was waiting for it. */
	private arrived(info: AgentInfo): void {
		const { sessions } = this;
		const { agent } = info;
		if (this.awaited(info)) this.openAgent(agent);
		if (!sessions.current) {
			sessions.show(agent);
			void this.loadCurrent();
		} else if (sessions.returned(agent)) {
			sessions.clearPrompts(agent); // questions of the session it left
			if (agent === sessions.current) void this.load(true); // its pi left and came back, maybe with another session
		} else if (agent === sessions.current && !this.view) void this.loadCurrent(); // it was opened before it was known
	}

	private applyAgentEvent(ev: HubEvent): void {
		const view = this.view;
		if (!view) return;
		switch (ev.type) {
			case "reset":
				void this.loadCurrent();
				return;
			case "notice":
				this.toasts.show(ev.text, ev.level);
				return;
			case "stream_start":
				this.setLive(view, this.list.stream({ key: ev.key, blocks: [] }));
				this.empty = null;
				break;
			case "stream":
				if (!grow(view.live?.stream, ev)) return;
				view.writing = writing(view.live?.stream);
				this.collecting ??= setTimeout(this.drawLive, COLLECT_MS);
				return;
			case "item":
				if (ev.replaces !== undefined && view.live?.key === ev.replaces) this.setLive(view, null);
				else if (ev.replaces !== undefined && ev.replaces === this.dropped) return; // it went with a reset
				if (ev.item.k === "tool") view.running = toolEnded(view.running, ev.item.id);
				this.list.add(ev.item, ev.replaces);
				this.empty = null;
				break;
			case "tool_start":
				view.running = toolStarted(view.running, ev.id, ev.name);
				this.list.start({ id: ev.id, name: ev.name, title: ev.title, args: "" });
				break;
			case "tool_update":
				this.list.say(ev.id, ev.output);
				break;
			case "tool_end":
				view.running = toolEnded(view.running, ev.id);
				this.list.end(ev.id, ev.isError);
				break;
			default:
				return;
		}
		flushSync(); // what follows measures the page
		this.scroll.follow();
	}

	private setLive(view: View, live: LiveMessage | null): void {
		view.live = live;
		view.writing = writing(live?.stream);
	}
	/** Draws what pi wrote since the last time. Nothing waits for a message that is finished: that drew all of it. */
	private drawLive = (): void => {
		this.collecting = undefined;
		const live = this.view?.live;
		if (!live) return;
		live.draw();
		flushSync(); // what follows measures the page
		this.scroll.follow();
	};
}

const DEFAULT_KEY = Symbol("root_transcript_store");

export function getTranscriptStore(key: symbol = DEFAULT_KEY): TranscriptStoreInterface {
	return getContext(key);
}

export function setTranscriptStore(key: symbol = DEFAULT_KEY): TranscriptStoreInterface {
	return setContext(key, new TranscriptStore());
}
