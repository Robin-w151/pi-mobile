// The pi sessions of all computers, what they ask, and which one is on screen.

import { getContext, setContext } from "svelte";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import type { AgentInfo, Prompt } from "../../../../src/protocol.ts";
import { getConnectionStore } from "../connection/connection.svelte.ts";
import { MachineState } from "../connection/fleet.ts";
import { store } from "../shared/storage.ts";
import { byUrgency, urgency, withoutQuestion, withQuestion, type Questions } from "./rules.ts";

const AGENT_KEY = "pilark-agent";

/**
 * A pi that starts, resumes or reloads a session drops its link and comes back under the same id a
 * moment later. The session on screen waits this long for that before the app opens another one, unless
 * this phone closed it.
 */
const RETURN_MS = 5000;

/** How long the phone waits for a session it asked to resume. Then it is no longer what you are waiting for, or pi didn't start. */
const RESUME_MS = 120_000;

export interface SessionsStoreInterface {
	/** Every session, by its agent id. An info is replaced, never changed. */
	readonly agents: ReadonlyMap<string, Readonly<AgentInfo>>;
	/** The open questions of each session, by their id. Replaced as a whole when one comes or goes. */
	readonly prompts: ReadonlyMap<string, Questions>;
	/** The agent id of the session on screen. */
	readonly current: string | null;
	/** Sessions whose pi went away and may come back at once (a new session). */
	readonly leaving: ReadonlySet<string>;
	/**
	 * Sessions this phone closed (`/close`): once their pi leaves, the app opens another one at once, and doesn't report it
	 * as a surprise. One stays here for a while after it left, as it may come back: the last pi starts a new session.
	 */
	readonly closing: ReadonlySet<string>;
	/** The id of a session this phone asked herdr to start, opened when it arrives. */
	readonly spawning: string | null;
	/** pi's ID of a closed session this phone asked to resume, opened when a pi has it. For two minutes at most. */
	readonly resuming: string | null;
	/** The session on screen. */
	readonly session: Readonly<AgentInfo> | undefined;
	/** Its questions, oldest first. */
	readonly questions: ReadonlyArray<Prompt>;
	/** The sessions on computers that can be reached, those that need you first, then the most recent. */
	readonly sorted: ReadonlyArray<Readonly<AgentInfo>>;
	/** Those of them that need you and aren't on screen. */
	readonly elsewhere: ReadonlyArray<Readonly<AgentInfo>>;

	/** 0: it needs you, 1: it works, 2: it is idle. */
	urgency: (info: AgentInfo) => 0 | 1 | 2;
	/** Why nothing can be asked of a session now, in words; empty while it can. */
	unavailable: (agent: string) => string;
	/** Adds a session, or replaces what is known about it. */
	setAgent: (info: AgentInfo) => void;
	/** Forgets a session. */
	remove: (agent: string) => void;
	clear: () => void;
	setPrompts: (agent: string, prompts: readonly Prompt[]) => void;
	addPrompt: (agent: string, prompt: Prompt) => void;
	endPrompt: (agent: string, id: string) => void;
	clearPrompts: (agent: string) => void;
	/** Puts a session on screen, without loading it (the transcript store's `openAgent` does both), and remembers it. */
	show: (agent: string | null) => void;
	/** The session to open next time the app starts. */
	remember: (agent: string) => void;
	/** Puts the remembered session on screen. */
	restore: () => void;
	/** Puts the remembered session on screen if there is one, else the first of `sorted` that this phone isn't closing. */
	pick: () => void;
	/** Waits for a session to come back; calls `gone` if it doesn't. */
	waitFor: (agent: string, gone: () => void) => void;
	/** Stops waiting for a session; true if the app was. */
	returned: (agent: string) => boolean;
	startClosing: (agent: string) => void;
	/** True if this phone was closing it. */
	stopClosing: (agent: string) => boolean;
	setSpawning: (id: string | null) => void;
	setResuming: (id: string | null) => void;
}

class SessionsStore implements SessionsStoreInterface {
	private readonly connection = getConnectionStore();
	private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

	agents = new SvelteMap<string, AgentInfo>();
	prompts = new SvelteMap<string, Questions>();
	leaving = new SvelteSet<string>();
	closing = new SvelteSet<string>();
	spawning = $state<string | null>(null);
	resuming = $state<string | null>(null);
	private resumeTimer: ReturnType<typeof setTimeout> | undefined;
	// Kept in the connection store, which calls it by default and can't read this one.
	current = $derived(this.connection.onScreen);
	session = $derived(this.current === null ? undefined : this.agents.get(this.current));
	questions = $derived([...((this.current !== null && this.prompts.get(this.current)?.values()) || [])]);
	// A computer that can't be reached is one "Offline" row, not a list of sessions that won't answer.
	sorted = $derived(byUrgency([...this.agents.values()].filter((a) => this.connection.reachable(a.agent)), this.prompts));
	elsewhere = $derived(this.sorted.filter((a) => a.agent !== this.current && this.urgency(a) === 0));

	urgency = (info: AgentInfo) => urgency(info, this.prompts.get(info.agent));
	unavailable = (agent: string): string => {
		if (!this.agents.has(agent)) return "This session is no longer shared.";
		if (this.closing.has(agent)) return "This session is closing.";
		if (this.leaving.has(agent)) return "Reconnecting…";
		if (this.connection.state(this.connection.machineOf(agent) ?? "") === MachineState.Refused) return `${this.connection.machineName(agent) || "Its computer"} refused this phone.`;
		return this.connection.reachable(agent) ? "" : `${this.connection.machineName(agent) || "Its computer"} can't be reached right now.`;
	};

	setAgent = (info: AgentInfo): void => {
		this.agents.set(info.agent, info);
	};
	remove = (agent: string): void => {
		this.returned(agent);
		this.agents.delete(agent);
		this.prompts.delete(agent);
	};
	clear = (): void => {
		for (const agent of [...this.leaving]) this.returned(agent);
		this.agents.clear();
		this.prompts.clear();
		this.show(null);
	};

	setPrompts = (agent: string, prompts: readonly Prompt[]): void => {
		this.prompts.set(agent, new Map(prompts.map((p) => [p.id, p])));
	};
	addPrompt = (agent: string, prompt: Prompt): void => {
		this.prompts.set(agent, withQuestion(this.prompts.get(agent), prompt));
	};
	endPrompt = (agent: string, id: string): void => {
		this.prompts.set(agent, withoutQuestion(this.prompts.get(agent), id));
	};
	clearPrompts = (agent: string): void => {
		this.prompts.delete(agent);
	};

	show = (agent: string | null): void => {
		this.connection.setOnScreen(agent);
		if (agent) this.remember(agent);
	};
	remember = (agent: string): void => store.set(AGENT_KEY, agent);
	restore = (): void => this.show(store.get(AGENT_KEY));
	pick = (): void => {
		const saved = store.get(AGENT_KEY);
		if (saved && this.agents.has(saved)) return this.show(saved);
		const next = this.sorted.find((a) => !this.closing.has(a.agent)) ?? this.sorted[0];
		this.show(next?.agent ?? null);
	};

	waitFor = (agent: string, gone: () => void): void => {
		this.returned(agent);
		this.timers.set(agent, setTimeout(gone, RETURN_MS));
		this.leaving.add(agent);
	};
	returned = (agent: string): boolean => {
		clearTimeout(this.timers.get(agent));
		this.timers.delete(agent);
		return this.leaving.delete(agent);
	};

	startClosing = (agent: string): void => {
		this.closing.add(agent);
	};
	stopClosing = (agent: string): boolean => this.closing.delete(agent);
	setSpawning = (id: string | null): void => {
		this.spawning = id;
	};
	setResuming = (id: string | null): void => {
		clearTimeout(this.resumeTimer);
		this.resuming = id;
		if (id) this.resumeTimer = setTimeout(() => (this.resuming = null), RESUME_MS);
	};
}

const DEFAULT_KEY = Symbol("root_sessions_store");

export function getSessionsStore(key: symbol = DEFAULT_KEY): SessionsStoreInterface {
	return getContext(key);
}

export function setSessionsStore(key: symbol = DEFAULT_KEY): SessionsStoreInterface {
	return setContext(key, new SessionsStore());
}
