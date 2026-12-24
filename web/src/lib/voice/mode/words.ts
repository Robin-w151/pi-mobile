// What the voice screen says, from what the engine reports. No runes, so tests can import it.

import { Turns, VoiceState, type VoiceView } from "./engine/types.ts";

const LABEL: Record<VoiceState, string> = {
	connecting: "Connecting…",
	listening: "Listening",
	hearing: "Listening…",
	thinking: "Got it",
	working: "pi is on it",
	speaking: "",
	asking: "pi needs you",
	paused: "Mic off",
	offline: "Reconnecting…",
};
const TRY = ["Try “what's it doing?”", "Try “stop” — it works any time", "Try “tell me more”", "Try “switch to another session”", "Try “say that again”"];
/** After that many times you know the example commands. */
const LEARNED = 6;

export function stateLabel({ state, muted, turns }: Pick<VoiceView, "state" | "muted" | "turns">): string {
	if (state === VoiceState.Paused) return muted ? "Mic off" : turns === Turns.Tap ? "Push to talk" : "Paused";
	return LABEL[state];
}

/** One line under the state: what you can do now. Example commands fade out once you know them. */
export function hint({ state, at, uses, workingSince, muted, turns, holding }: Pick<VoiceView, "state" | "at" | "uses" | "workingSince" | "muted" | "turns" | "holding">): string {
	switch (state) {
		case VoiceState.Listening:
			if (uses > LEARNED) return "";
			return uses <= 1 ? "Just talk — say “stop” any time" : TRY[Math.floor(at / 8000) % TRY.length];
		case VoiceState.Working: {
			const s = workingSince ? Math.floor((at - workingSince) / 1000) : 0;
			return `${s >= 60 ? `${Math.floor(s / 60)} min ` : ""}${s % 60}s · ask “what's it doing?” any time`;
		}
		case VoiceState.Speaking:
			return "Talk or tap to interrupt";
		case VoiceState.Asking:
			return "Answer out loud, or tap below";
		case VoiceState.Paused:
			return muted ? "Tap to unmute" : turns === Turns.Tap ? "Hold while you talk, or tap to start and stop" : "Tap to resume";
		case VoiceState.Hearing:
			return turns !== Turns.Tap ? "" : holding ? "Let go when you're done" : "Tap when you're done";
		default:
			return "";
	}
}

/** What the circle does now. */
export function circleAction({ engine, state, muted, turns, talking }: Pick<VoiceView, "engine" | "state" | "muted" | "turns" | "talking">): string {
	if (!engine) return "Retry the microphone";
	if (state === VoiceState.Speaking) return "Interrupt";
	if (muted) return "Unmute";
	if (turns === Turns.Tap) return talking ? "Done talking" : "Talk";
	return "Listening";
}
