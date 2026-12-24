// What voice mode's parts share: its states and settings, what the screen is told, and what the engine is given.

import type { Prompt } from "../../../../../../src/protocol.ts";
import type { ConnectionStoreInterface } from "../../../connection/connection.svelte.ts";
import type { SessionsStoreInterface } from "../../../sessions/sessions.svelte.ts";
import type { TranscriptStoreInterface } from "../../../transcript/transcript.svelte.ts";
import type { VoicesStoreInterface } from "../../settings/voices.svelte.ts";

/** What the screen shows as `data-state`, with its colours in app.css. */
export const VoiceState = {
	Connecting: "connecting",
	Listening: "listening",
	/** You talk. */
	Hearing: "hearing",
	/** It has what you said. */
	Thinking: "thinking",
	/** pi works. */
	Working: "working",
	/** pi talks. */
	Speaking: "speaking",
	/** pi waits for your answer. */
	Asking: "asking",
	/** The microphone isn't listening: muted, push to talk, or there is none. */
	Paused: "paused",
	Offline: "offline",
} as const;
export type VoiceState = (typeof VoiceState)[keyof typeof VoiceState];

/** How much pi says. */
export const Attention = { EyesBusy: "eyes-busy", Glance: "glance" } as const;
export type Attention = (typeof Attention)[keyof typeof Attention];

/** Who says when it's your turn: pi notices, or you with the circle (push to talk). */
export const Turns = { Open: "open", Tap: "tap" } as const;
export type Turns = (typeof Turns)[keyof typeof Turns];

/** What talks: the realtime model, or basic voice. */
export const EngineKind = { Realtime: "realtime", Cascade: "cascade" } as const;
export type EngineKind = (typeof EngineKind)[keyof typeof EngineKind];

declare global {
	interface Window {
		/** Tests and the console: set to [] to record the realtime events with timestamps, and to show any state (`preview`). */
		PiVoiceDebug?: { type: string; _t: number; [key: string]: unknown }[];
	}
}

/** The undo window: how long you have to stop what you asked for by name. */
export const GRACE_MS = 4000;
/** Voiced speech over pi that takes the turn. Hume's default is 800 ms; pi ducks at once meanwhile. */
export const BARGE_MS = 800;
/** Turns shorter than this (server-measured, including its end-of-speech wait) wait for their words. */
export const SHORT_TURN_MS = 1300;

/** What the screen shows, as it was at `at`. A new one whenever the engine draws. */
export interface VoiceView {
	readonly at: number;
	readonly state: VoiceState;
	/** null while it connects, or without a microphone. */
	readonly engine: EngineKind | null;
	/** The session it talks about. */
	readonly agent: string | null;
	readonly attention: Attention;
	readonly turns: Turns;
	readonly muted: boolean;
	/** Push to talk: it is your turn. */
	readonly talking: boolean;
	/** ...with a finger on the circle. */
	readonly holding: boolean;
	/** When pi started working; 0: it doesn't. */
	readonly workingSince: number;
	/** How often voice mode was used. */
	readonly uses: number;
	/** Why it is basic voice; empty when it isn't, or unknown. */
	readonly basicReason: string;
	/** The undo window that runs: the question's id, and when pi goes ahead. */
	readonly grace: { readonly id: string; readonly until: number } | null;
}

/** What the engine tells the screen. */
export interface VoiceReport {
	show: (view: VoiceView) => void;
	/** Your words; `live`: as they are recognised. */
	heard: (text: string, live: boolean) => void;
	/** pi's words; `live`: as they are spoken. */
	said: (text: string, live: boolean) => void;
	/** A line under them; empty: none. */
	note: (text: string) => void;
	/** Voice mode is over, and has let go of everything. */
	ended: () => void;
}

/** What the engine is given: get…Store() doesn't work in its callbacks. */
export interface VoiceDeps {
	connection: Pick<ConnectionStoreInterface, "several" | "machineName" | "reachable" | "call" | "speechCall">;
	sessions: Pick<SessionsStoreInterface, "agents" | "prompts" | "current">;
	transcript: Pick<TranscriptStoreInterface, "openAgent">;
	voices: Pick<VoicesStoreInterface, "picked" | "current">;
	/** The page's element for pi's realtime voice. */
	remote: () => HTMLAudioElement | undefined;
	report: VoiceReport;
}

/** pi's oldest open question in a session. */
export const firstQuestion = (deps: Pick<VoiceDeps, "sessions">, agent: string | null): Prompt | undefined =>
	agent === null ? undefined : deps.sessions.prompts.get(agent)?.values().next().value;
