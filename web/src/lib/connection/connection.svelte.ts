// The phone's connection to its computers: which there are, whether they can be reached, what each can do, and
// calls to them. The connections themselves are fleet.ts; this makes their state reactive.

import { getContext, setContext } from "svelte";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import type { AgentInfo } from "../../../../src/protocol.ts";
import { store } from "../shared/storage.ts";
import { open, seal, unb64u } from "./crypto.ts";
import { createFleet, Unauthorized, type Machine, type MachineEvent, MachineState, type MachineWithState, type NewMachine } from "./fleet.ts";

/** The computer that serves this app (the first one paired). */
export interface Device {
	d: string;
	k: string;
	role: "control";
	host: string;
	/** Its id in `machines`. */
	id: string;
}

/** What a computer says about itself after every (re)connect (`hub` in src/hub.ts). */
export interface HubReply {
	host: string;
	machine?: { id: string; name: string };
	protocol?: number;
	features?: string[];
	/** Absent from older hubs. */
	voiceMode?: boolean;
	agents: AgentInfo[];
	pushKey: string;
	pushOn?: boolean;
}

/** What a computer's connection reports. `id` is the computer's in `machines`. */
export interface ConnectionListener {
	/** It answered (first connect or a gap it couldn't replay). Its later events wait for the returned promise. */
	hello?(id: string): unknown;
	event?(id: string, ev: MachineEvent): void;
	/** Its `state` changed. */
	state?(id: string): void;
	/** It said what it can do: `features` and `voiceOff` are up to date. */
	hub?(id: string, hub: HubReply): void;
	/** It doesn't accept this phone; it is still in `machines`. `again`: also after a `retry`. */
	refused?(id: string, again: boolean): void;
}

export interface ConnectionStoreInterface {
	readonly machines: ReadonlyArray<Readonly<MachineWithState>>;
	readonly several: boolean;
	readonly device: Readonly<Device> | null;
	/** Whether the computer of the session on screen can be reached (any computer, without a session). */
	readonly online: boolean;
	/** The computer of the session on screen can't be reached: that the app reconnects, in words; else empty. */
	readonly reconnecting: string;
	/** Computers that don't accept this phone: each waits for you to try again or unpair. */
	readonly refused: ReadonlyArray<Readonly<MachineWithState>>;
	/** The session on screen, which calls go to unless they name one. Changed by the sessions store (`show`). */
	readonly onScreen: string | null;
	/** What each computer's hub can do. */
	readonly features: ReadonlyMap<string, ReadonlySet<string>>;
	/** Computers whose voice config turns voice mode off. */
	readonly voiceOff: ReadonlySet<string>;

	primary: () => Readonly<Machine> | undefined;
	get: (id: string | undefined) => Readonly<Machine> | undefined;
	/** The computer with this id of its own (`Machine.machine`). */
	byMachine: (machine: string | undefined) => Readonly<Machine> | undefined;
	state: (id: string) => MachineState;
	/** The computer a session runs on. */
	machineOf: (agent: string | null | undefined) => string | undefined;
	machineName: (agent: string | null | undefined) => string;
	agentsOf: (id: string) => string[];
	/** Whether a session's computer can be reached, as far as the phone knows. */
	reachable: (agent: string) => boolean;
	/** After a request to it failed: whether its computer's connection dropped. That may show a moment after the request. */
	dropped: (agent: string) => Promise<boolean>;

	/** Asks a session. */
	call: (m: string, p?: unknown, agent?: string | null) => Promise<any>;
	/** Asks the computer that serves this app (devices, pairing, unpairing). */
	rpc: (m: string, p?: unknown) => Promise<any>;
	/** Asks one computer. */
	rpcOn: (id: string, m: string, p?: unknown) => Promise<any>;
	/** Asks a computer that isn't in the list. */
	rpcTo: (entry: { origin: string; d: string; k: string }, m: string, p?: unknown) => Promise<any>;
	/** Asks for speech, on whichever computer can do it. */
	speechCall: (m: string, p?: unknown, agent?: string | null) => Promise<any>;

	start: () => void;
	stop: () => void;
	/** Reconnects frozen connections; `foreground`: the app just came back to the screen. */
	watch: (foreground?: boolean) => void;
	/** Connects again to a computer that refused this phone. */
	retry: (id: string) => void;
	add: (entry: NewMachine) => Readonly<Machine>;
	/** Forgets a computer; returns the sessions that went with it. */
	remove: (id: string) => string[];
	/** The sessions a computer reported: they now route there, others of it are gone. */
	adopt: (id: string, agents: readonly string[]) => void;
	/** Detailed events (token stream, tool output) flow only for this session. */
	focus: (agent: string) => Promise<void>;
	setOnScreen: (agent: string | null) => void;
	/** Asks a computer what it is and can do, and remembers it. */
	askHub: (id: string) => Promise<HubReply>;
	/** Calls `listener` for the computers' events, in the order listeners were added. Returns how to stop. */
	listen: (listener: ConnectionListener) => () => void;
}

/** How long after a request failed its computer's event stream may still seem to be there. */
const DROP_MS = 1000;

class ConnectionStore implements ConnectionStoreInterface {
	/** Counts the fleet's changes: its own state is plain, so whoever reads it here reads this too. */
	private changes = $state(0);
	private readonly listeners = new Set<ConnectionListener>();
	private readonly fleet = createFleet({
		seal,
		open,
		unb64u,
		fetch: (...a) => fetch(...a),
		origin: location.origin,
		storage: store,
		onChange: () => this.changes++,
		onHello: (id) => Promise.all([...this.listeners].map((l) => l.hello?.(id))),
		onEvent: (id, ev) => this.tell((l) => l.event?.(id, ev)),
		onState: (id) => {
			this.last = id;
			this.tell((l) => l.state?.(id));
		},
		onRefused: (id, again) => this.tell((l) => l.refused?.(id, again)),
	});

	/** The computer whose state changed last. Until one did, the app is connecting for the first time and says so itself. */
	private last = $state<string>();
	onScreen = $state<string | null>(null);
	features = new SvelteMap<string, ReadonlySet<string>>();
	voiceOff = new SvelteSet<string>();
	machines = $derived.by(() => this.live().machines);
	several = $derived(this.machines.length > 1);
	device = $derived.by((): Device | null => {
		const m = this.machines.find((x) => x.primary) ?? this.machines[0];
		return m ? { d: m.d, k: m.k, role: "control", host: m.name, id: m.id } : null;
	});
	refused = $derived(this.machines.filter((m) => m.state === MachineState.Refused));
	online = $derived.by(() => {
		const id = this.onScreen ? this.machineOf(this.onScreen) : undefined;
		return id ? this.state(id) === MachineState.Online : this.live().anyOnline();
	});

	reconnecting = $derived.by(() => {
		if (!this.device || this.online || !this.get(this.last)) return "";
		// One that refused this phone isn't being reconnected to: `refused` says so.
		const waiting = (id: string | undefined) => (id && this.state(id) !== MachineState.Refused ? this.get(id) : undefined);
		const home = this.machineOf(this.onScreen);
		const machine = home ? waiting(home) : (waiting(this.last) ?? this.machines.find((m) => waiting(m.id)));
		if (!machine) return "";
		const name = this.several && machine.name;
		return name ? `Reconnecting to ${name}…` : "Reconnecting…";
	});

	/** The fleet, for reading: a component or `$derived` that does runs again when the fleet changes. */
	private live() {
		void this.changes;
		return this.fleet;
	}
	private tell(what: (l: ConnectionListener) => void): void {
		for (const l of [...this.listeners]) what(l);
	}

	primary = () => this.live().primary();
	get = (id: string | undefined) => this.live().get(id);
	byMachine = (machine: string | undefined) => this.live().byMachine(machine);
	state = (id: string) => this.live().state(id);
	machineOf = (agent: string | null | undefined) => this.live().machineOf(agent);
	machineName = (agent: string | null | undefined) => this.get(this.machineOf(agent))?.name || "";
	agentsOf = (id: string) => this.live().agentsOf(id);
	reachable = (agent: string): boolean => {
		const id = this.machineOf(agent);
		return !id || this.state(id) === MachineState.Online || this.state(id) === MachineState.Connecting;
	};

	dropped = (agent: string): Promise<boolean> => {
		if (!this.reachable(agent)) return Promise.resolve(true);
		return new Promise((resolve) => {
			const end = (dropped: boolean): void => {
				clearTimeout(timer);
				stop();
				resolve(dropped);
			};
			const timer = setTimeout(end, DROP_MS, false);
			const stop = this.listen({ state: () => !this.reachable(agent) && end(true) });
		});
	};

	call = (m: string, p?: unknown, agent: string | null = this.onScreen): Promise<any> => this.fleet.call(agent, m, p || {});

	rpc = async (m: string, p?: unknown): Promise<any> => {
		const primary = this.fleet.primary();
		if (!primary) throw new Unauthorized("not paired");
		return this.fleet.rpc(primary.id, m, p);
	};
	rpcOn = (id: string, m: string, p?: unknown): Promise<any> => this.fleet.rpc(id, m, p);
	rpcTo = (entry: { origin: string; d: string; k: string }, m: string, p?: unknown): Promise<any> => this.fleet.rpcTo(entry, m, p);

	/**
	 * Speech (realtime calls, speech, recognition, voices) runs where the credentials are: the
	 * session's own computer first, then any other online computer that can, through one of its sessions.
	 */
	speechCall = async (m: string, p?: unknown, agent: string | null = this.onScreen): Promise<any> => {
		const home = this.machineOf(agent);
		const others = this.machines.filter((x) => x.id !== home && x.state === MachineState.Online).map((x) => this.agentsOf(x.id)[0]);
		const tries = [agent, ...others].filter(Boolean) as string[];
		let last: unknown;
		for (const a of tries) {
			try {
				return await this.fleet.call(a, m, p || {});
			} catch (e: any) {
				last = e;
				// Only "this computer can't do speech" moves on; anything else is a real answer.
				if (!/unavailable|not set up|no speech|no recogni|api key|sign.?in/i.test(String(e?.message))) throw e;
			}
		}
		throw last || new Error("no computer can do speech");
	};

	start = () => this.fleet.start();
	stop = () => this.fleet.stop();
	watch = (foreground = false) => this.fleet.watch(Date.now(), foreground);
	retry = (id: string) => this.fleet.retry(id);
	add = (entry: NewMachine) => this.fleet.add(entry);
	remove = (id: string) => this.fleet.remove(id);
	adopt = (id: string, agents: readonly string[]) => this.fleet.adopt(id, agents);
	focus = (agent: string) => this.fleet.focus(agent);
	setOnScreen = (agent: string | null): void => {
		this.onScreen = agent;
	};

	askHub = async (id: string): Promise<HubReply> => {
		const hub: HubReply = await this.fleet.rpc(id, "hub");
		this.fleet.identify(id, hub.machine);
		this.features.set(id, new Set(hub.features || []));
		// Older hubs don't say; voice mode stays available there.
		if (hub.voiceMode === false) this.voiceOff.add(id);
		else this.voiceOff.delete(id);
		this.tell((l) => l.hub?.(id, hub));
		return hub;
	};

	listen = (listener: ConnectionListener): (() => void) => {
		this.listeners.add(listener);
		return () => void this.listeners.delete(listener);
	};
}

const DEFAULT_KEY = Symbol("root_connection_store");

export function getConnectionStore(key: symbol = DEFAULT_KEY): ConnectionStoreInterface {
	return getContext(key);
}

export function setConnectionStore(key: symbol = DEFAULT_KEY): ConnectionStoreInterface {
	return setContext(key, new ConnectionStore());
}
