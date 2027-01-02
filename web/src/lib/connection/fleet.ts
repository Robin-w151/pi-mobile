// The phone's machines: one sealed connection per machine (RPC + event stream), merged into one
// session list. No machine relays for another, so a sleeping laptop or a deleted box only takes its
// own sessions with it (designs/multi-machine.md). No DOM here.

import type { HubEvent } from "../../../../src/protocol.ts";

const MACHINES_KEY = "pilark-machines";
const STALL_MS = 40_000; // the hub pings every 15 s; mobile browsers freeze sockets silently

export class Unauthorized extends Error {}

/**
 * Whether a request that failed may have reached the computer all the same: its answer got lost. Not when the computer
 * answered with an error (`answered`), refused this phone, or nothing was sent (`unsent`). The hub also answers when it
 * lost the pi that had the request, or got nothing from it in time.
 */
export const mayHaveArrived = (error: unknown): boolean => {
	const { answered, unsent } = (error ?? {}) as { answered?: true; unsent?: true };
	const lost = !!answered && /^(link closed|\w+ timed out)$/.test((error as Error).message);
	return (!answered || lost) && !unsent && !(error instanceof Unauthorized);
};
/** Nothing was sent. */
const unsent = (message: string) => Object.assign(new Error(message), { unsent: true });

/** One of this phone's computers, as it is stored. */
export interface Machine {
	/** This phone's own handle; never changes. */
	id: string;
	/** The computer's id, from its hub; empty until the hub has said it. */
	machine: string;
	name: string;
	/** Where it is reached. The primary machine is always reached at the page's own origin. */
	origin?: string;
	/** This phone's device id there. */
	d: string;
	/** The key shared with it (base64url). */
	k: string;
	/** It serves this app. */
	primary?: boolean;
	added: number;
	lastSeen: number;
}

/** Refused: it answered 401, so it may have removed this phone, or a clock is wrong. Only you decide what follows (`retry`, `remove`). */
export const MachineState = { Connecting: "connecting", Online: "online", Offline: "offline", Refused: "refused" } as const;
export type MachineState = (typeof MachineState)[keyof typeof MachineState];
export type MachineWithState = Machine & { state: MachineState };

/** What a pairing gives: the entry for `add`. */
export interface NewMachine {
	d: string;
	k: string;
	machine?: string;
	name?: string;
	origin?: string;
	primary?: boolean;
}

/** The first event of every connection. */
export interface HelloEvent {
	type: "hello";
	hubId: string;
	seq: number;
	/** The hub can't replay what was missed: reload. */
	resync: boolean;
	/** This connection's id there, for `focus`. */
	client: string;
}
/** A hub's word about another computer: one to add, or one removed. */
export const OfferType = { Offer: "machine_offer", Removed: "machine_removed" } as const;
export type OfferType = (typeof OfferType)[keyof typeof OfferType];
export interface OfferEvent {
	type: OfferType;
	offer: unknown;
	agent?: undefined;
	seq?: undefined;
}
export type MachineEvent = HubEvent | OfferEvent;

export interface FleetDeps {
	seal(key: Uint8Array, value: unknown): string;
	/** Throws when `sealed` can't be opened with `key`. */
	open(key: Uint8Array, sealed: string): any;
	unb64u(text: string): Uint8Array;
	fetch: typeof fetch;
	storage: { get(key: string): any; set(key: string, value: unknown): void };
	/** The page's own origin. */
	origin: string;
	onHello?(id: string, ev: HelloEvent): unknown;
	onEvent?(id: string, ev: MachineEvent): void;
	onState?(id: string): void;
	/** It doesn't accept this phone. It stays in the list, unconnected. `again`: also after a `retry`. */
	onRefused?(id: string, again: boolean): void;
	/** The list of machines, what is known about one, or which sessions run where changed. */
	onChange?(): void;
}

/** The runtime state of one machine's connection. */
interface Conn {
	state: MachineState;
	hubId: string | null;
	seq: number;
	clientId: string | null;
	focus: string;
	abort: AbortController | null;
	backoff: number;
	lastData: number;
	stopped: boolean;
	/** You asked to try again after it refused, and it hasn't answered yet. */
	retrying: boolean;
	running?: boolean;
}

export type Fleet = ReturnType<typeof createFleet>;

export function createFleet(deps: FleetDeps) {
	const conns = new Map<string, Conn>(); // id -> runtime state
	const agentMachine = new Map<string, string>(); // agent -> machine id
	const actionKeys = new Map<string, { k: string; at: number }>(); // agent+method+params -> { k, at }: idempotency keys of actions with an unknown outcome
	let machines = load();
	let running = false;

	function load(): Machine[] {
		const list = deps.storage.get(MACHINES_KEY);
		return Array.isArray(list) ? list : [];
	}
	function save() {
		deps.storage.set(MACHINES_KEY, machines);
	}
	const byId = (id: string | undefined) => machines.find((m) => m.id === id);
	const originOf = (m: Machine) => (m.primary ? deps.origin : m.origin);
	function conn(id: string): Conn {
		let c = conns.get(id);
		if (!c) {
			c = { state: MachineState.Connecting, hubId: null, seq: 0, clientId: null, focus: "", abort: null, backoff: 500, lastData: 0, stopped: false, retrying: false };
			conns.set(id, c);
		}
		return c;
	}
	function setState(id: string, state: MachineState): void {
		const c = conn(id);
		if (c.state === state) return;
		c.state = state;
		if (state === MachineState.Online) {
			const m = byId(id);
			if (m) {
				m.lastSeen = Date.now();
				save();
			}
		}
		deps.onChange?.();
		deps.onState?.(id);
	}

	async function rpc(id: string, m: string, p?: unknown): Promise<any> {
		const mc = byId(id);
		if (!mc) throw unsent("that computer is no longer in your list");
		const key = deps.unb64u(mc.k);
		const res = await deps.fetch(`${originOf(mc)}/api/rpc`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ d: mc.d, b: deps.seal(key, { t: Date.now(), m, p }) }),
		});
		if (res.status === 401) {
			refused(id);
			throw refusal(mc);
		}
		const body = await res.json();
		if (!body.b) throw new Error(body.error || `HTTP ${res.status}`);
		const out = deps.open(key, body.b);
		if (out.e !== undefined) throw Object.assign(new Error(out.e), { answered: true });
		return out.r;
	}

	/** One call to a computer that isn't in the list (yet): declining an offer revokes its key there. */
	async function rpcTo(entry: { origin: string; d: string; k: string }, m: string, p?: unknown): Promise<any> {
		const key = deps.unb64u(entry.k);
		const res = await deps.fetch(`${entry.origin}/api/rpc`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ d: entry.d, b: deps.seal(key, { t: Date.now(), m, p }) }),
		});
		const body = await res.json();
		if (!body.b) throw new Error(body.error || `HTTP ${res.status}`);
		const out = deps.open(key, body.b);
		if (out.e !== undefined) throw new Error(out.e);
		return out.r;
	}

	function machineOf(agent: string | null | undefined): string | undefined {
		return agentMachine.get(agent as string);
	}
	async function call(agent: string | null, m: string, p?: unknown): Promise<any> {
		const id = machineOf(agent);
		if (!id) throw unsent("that pi session is no longer connected");
		if (conn(id).state === MachineState.Refused) throw refusal(byId(id));
		if (conn(id).state === MachineState.Offline) throw unsent(`${byId(id)?.name || "That computer"} is offline`);
		if (!ACTIONS.has(m)) return rpc(id, "agent", { agent, m, p: p || {} });
		// An action whose reply was lost may have reached pi: repeating it with the same params reuses its key,
		// so pi performs it once and answers with the first result. Changed params (an edited composer) are a new action.
		const now = Date.now();
		for (const [s, v] of actionKeys) if (now - v.at > ACTION_KEY_MS) actionKeys.delete(s);
		const sig = `${agent}\n${m}\n${JSON.stringify(p || {})}`;
		const k = actionKeys.get(sig)?.k ?? actionKey();
		actionKeys.set(sig, { k, at: actionKeys.get(sig)?.at ?? now });
		try {
			const r = await rpc(id, "agent", { agent, m, p: p || {}, k });
			actionKeys.delete(sig);
			return r;
		} catch (e: any) {
			// The computer answered (an error from pi or the hub): the outcome is known, the next attempt is new.
			if (e instanceof Unauthorized || e?.answered) actionKeys.delete(sig);
			throw e;
		}
	}
	/** The sessions a machine reported (after a resync): they now route there, others of it are gone. */
	function adopt(id: string, agents: readonly string[]): void {
		for (const [a, mid] of agentMachine) if (mid === id && !agents.includes(a)) agentMachine.delete(a);
		for (const a of agents) agentMachine.set(a, id);
		deps.onChange?.();
	}
	function agentsOf(id: string): string[] {
		return [...agentMachine].filter(([, mid]) => mid === id).map(([a]) => a);
	}

	/** Detailed events (token stream, tool output) flow only for the session on screen. */
	async function focus(agent: string): Promise<void> {
		const target = machineOf(agent);
		await Promise.all(
			machines.map(async (m) => {
				const c = conn(m.id);
				const want = m.id === target ? agent : "";
				if (!c.clientId || c.focus === want) return;
				c.focus = want;
				await rpc(m.id, "focus", { client: c.clientId, agent: want }).catch(() => {});
			}),
		);
	}

	async function loop(id: string): Promise<void> {
		const c = conn(id);
		while (running && !c.stopped && byId(id)) {
			const mc = byId(id)!;
			const key = deps.unb64u(mc.k);
			const ctrl = new AbortController();
			c.abort = ctrl;
			try {
				const b = deps.seal(key, { t: Date.now(), hub: c.hubId, since: c.seq, focus: c.focus || undefined });
				const res = await deps.fetch(`${originOf(mc)}/api/stream?d=${encodeURIComponent(mc.d)}&b=${b}`, { signal: ctrl.signal, cache: "no-store" });
				if (res.status === 401) return refused(id);
				if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
				const reader = res.body.getReader();
				const dec = new TextDecoder();
				let buf = "";
				c.lastData = Date.now();
				for (;;) {
					const { value, done } = await reader.read();
					if (done) break;
					c.lastData = Date.now();
					buf += dec.decode(value, { stream: true });
					let i = buf.indexOf("\n\n");
					while (i >= 0) {
						const frame = buf.slice(0, i);
						buf = buf.slice(i + 2);
						const data = frame
							.split("\n")
							.filter((l) => l.startsWith("data: "))
							.map((l) => l.slice(6))
							.join("");
						if (data) await batch(id, deps.open(key, data));
						i = buf.indexOf("\n\n");
					}
				}
			} catch (e) {
				if (e instanceof Unauthorized) return;
			}
			if (!running || c.stopped) return;
			c.clientId = null;
			setState(id, MachineState.Offline);
			await new Promise((r) => setTimeout(r, c.backoff));
			c.backoff = Math.min(c.backoff * 2, 5000);
		}
	}

	async function batch(id: string, events: (HelloEvent | MachineEvent)[]): Promise<void> {
		const c = conn(id);
		for (const ev of events) {
			if (ev.type === "hello") {
				c.backoff = 500;
				c.retrying = false;
				c.hubId = ev.hubId;
				c.seq = ev.seq;
				c.clientId = ev.client;
				c.focus = "";
				setState(id, MachineState.Online);
				await deps.onHello?.(id, ev);
				continue;
			}
			if (ev.seq) c.seq = Math.max(c.seq, ev.seq);
			if (ev.agent) {
				const was = agentMachine.get(ev.agent);
				if (ev.type === "gone") agentMachine.delete(ev.agent);
				else if (ev.type === "info") agentMachine.set(ev.agent, id);
				if (agentMachine.get(ev.agent) !== was) deps.onChange?.();
			}
			deps.onEvent?.(id, ev);
		}
	}

	const refusal = (m: Machine | undefined) => new Unauthorized(`${m?.name || "That computer"} refused this phone`);
	/** A 401 can also mean a wrong clock or a lost device list, so the pairing stays until you remove it. */
	function refused(id: string): void {
		const c = conn(id);
		if (!byId(id) || c.state === MachineState.Refused) return;
		const again = c.retrying;
		c.retrying = false;
		c.stopped = true;
		c.clientId = null;
		c.abort?.abort();
		setState(id, MachineState.Refused);
		deps.onRefused?.(id, again);
	}
	/** Connects again to a computer that refused this phone. */
	function retry(id: string): void {
		const c = conn(id);
		if (!byId(id) || c.state !== MachineState.Refused) return;
		c.retrying = true;
		c.stopped = false;
		c.backoff = 500;
		setState(id, MachineState.Connecting);
		if (running) startOne(id);
	}

	function start(): void {
		running = true;
		for (const m of machines) startOne(m.id);
	}
	function startOne(id: string): void {
		const c = conn(id);
		if (c.running) return;
		c.running = true;
		c.stopped = false;
		loop(id).finally(() => (c.running = false));
	}
	function stop(): void {
		running = false;
		for (const c of conns.values()) c.abort?.abort();
	}

	/** Adds a computer, replacing an entry for the same computer, then connects to it. */
	function add(entry: NewMachine): Machine {
		const old = entry.machine ? machines.find((x) => x.machine === entry.machine) : undefined;
		if (old) remove(old.id);
		const m: Machine = {
			id: localId(),
			machine: entry.machine || "",
			name: entry.name || "",
			origin: String(entry.origin || "").replace(/\/+$/, ""),
			d: entry.d,
			k: entry.k,
			primary: !!(entry.primary || old?.primary),
			added: Date.now(),
			lastSeen: 0,
		};
		machines = [...machines, m];
		save();
		deps.onChange?.();
		if (running) startOne(m.id);
		return m;
	}
	const byMachine = (machine: string | undefined) => machines.find((m) => m.machine === machine);
	/** Forgets a machine: its connection closes and its sessions leave the list. */
	function remove(id: string): string[] {
		const c = conns.get(id);
		if (c) {
			c.stopped = true;
			c.abort?.abort();
			conns.delete(id);
		}
		const gone = agentsOf(id);
		for (const a of gone) agentMachine.delete(a);
		machines = machines.filter((m) => m.id !== id);
		save();
		deps.onChange?.();
		return gone;
	}
	/** The hub said who it is (name changes; a pairing without its computer's id learns it). */
	function identify(id: string, machine: { id: string; name: string } | undefined): void {
		const m = byId(id);
		if (!m || !machine?.id) return;
		if (m.name === machine.name && m.machine === machine.id) return;
		const dup = machines.find((x) => x !== m && x.machine === machine.id);
		if (dup) remove(dup.id); // the same computer twice: keep the connection we have
		m.name = machine.name;
		m.machine = machine.id;
		save();
		deps.onChange?.();
	}

	// Watchdog for frozen sockets, and a quick reconnect when the app comes back to the foreground.
	function watch(now = Date.now(), foreground = false): void {
		for (const c of conns.values()) {
			if (!c.abort) continue;
			if (c.state === MachineState.Online && now - c.lastData > STALL_MS) c.abort.abort();
			else if (foreground && now - c.lastData > 20_000) {
				c.backoff = 200;
				c.abort.abort();
			}
		}
	}

	return {
		Unauthorized,
		get machines(): MachineWithState[] {
			return machines.map((m) => ({ ...m, state: conn(m.id).state }));
		},
		primary: () => machines.find((m) => m.primary),
		get: byId,
		byMachine,
		state: (id: string) => conn(id).state,
		anyOnline: () => machines.some((m) => conn(m.id).state === MachineState.Online),
		rpc,
		rpcTo,
		call,
		machineOf,
		adopt,
		agentsOf,
		focus,
		retry,
		add,
		remove,
		identify,
		start,
		stop,
		watch,
	};
}
/** Phone actions that change a session: each carries an idempotency key (issue #1). */
const ACTIONS = new Set(["send", "answer", "abort", "setModel", "setThinking", "setWebSearch", "compact", "spawn", "rename", "close", "redo", "resume"]);
/** Pi remembers a key for 15 minutes; the phone reuses one for 10. */
const ACTION_KEY_MS = 10 * 60_000;
function actionKey(): string {
	const b = new Uint8Array(12);
	globalThis.crypto.getRandomValues(b);
	return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}
function localId(): string {
	const b = new Uint8Array(6);
	globalThis.crypto.getRandomValues(b);
	return `m${[...b].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}

/** The pairing code in a link from `/remote` or `/remote pair` (`https://host/#p=<id>.<key>`), or null. */
export function pairingLink(text: string): { url: URL; id: string; key: string } | null {
	let url: URL;
	try {
		url = new URL(String(text).trim());
	} catch {
		return null;
	}
	const m = /[#&]p=([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)/.exec(url.hash);
	return m ? { url, id: m[1], key: m[2] } : null;
}
