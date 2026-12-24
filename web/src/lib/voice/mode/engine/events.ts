// What pi does while you talk with it, and how you hear of it.

import type { SessionEvent } from "../../../transcript/transcript.svelte.ts";
import { isSignificant } from "../../core.ts";
import type { Conversation } from "./conversation.ts";
import { EngineKind, VoiceState } from "./types.ts";

export class PiEvents {
	private readonly voice: Conversation;
	/** Each session's status, as heard last. */
	private readonly statusOf = new Map<string, string | undefined>();
	/** Significant tool calls that run. */
	private readonly significant = new Map<string, string>();
	private lastTick = 0;
	/** What else pi can tell about its last run. */
	more: string[] = [];

	constructor(voice: Conversation) {
		this.voice = voice;
	}

	/** Takes the sessions as they are. */
	watch(): void {
		for (const a of this.voice.deps.sessions.agents.values()) this.statusOf.set(a.agent, a.status);
	}

	onEvent(ev: SessionEvent): void {
		const { voice } = this;
		const { realtime, questions } = voice;
		if (voice.closed) return;
		// By now another session took its place on screen.
		const stopped = ev.type === "gone" && ev.agent === voice.agent;
		const { current } = voice.deps.sessions;
		if (current !== voice.agent) this.follow(current);
		if (stopped) voice.tell("That session stopped.", "[PI] The session the developer was following stopped.");
		if (ev.type === "renewed") {
			// Its pi started a new session (/new, /resume, a reload): the old one's questions and actions are gone.
			this.statusOf.set(ev.agent, ev.info?.status);
			if (ev.agent !== voice.agent) return;
			questions.dropGrace();
			this.significant.clear();
			voice.workingSince = ev.info?.status === "working" ? Date.now() : 0;
			questions.draw();
			if (voice.state === VoiceState.Asking) voice.setState(voice.listenState());
			return voice.tell("pi started a new session.", "[PI] The session the developer was following started a new session; what happened before is no longer in it. Tell the developer briefly.");
		}
		if (ev.type === "info") {
			const prev = this.statusOf.get(ev.agent);
			this.statusOf.set(ev.agent, ev.info.status);
			if (ev.agent !== voice.agent) return;
			if (ev.info.status === "working" && prev !== "working") voice.workingSince = Date.now();
			if (ev.info.status === "idle" && prev && prev !== "idle") void this.settled();
			return;
		}
		if (ev.type === "prompt") {
			voice.sound("attention");
			if (ev.agent === voice.agent) return questions.ask(ev.prompt);
			const name = voice.labelOf(ev.agent);
			return voice.tell(`${name} needs you: ${ev.prompt.title}. Say "switch to ${name}" to answer it.`, `[PI] Another session, "${name}", asks: ${ev.prompt.title}. Tell the developer briefly; they can say "switch to ${name}".`);
		}
		if (ev.type === "prompt_end" && ev.agent === voice.agent) {
			questions.dropGrace(ev.id);
			if (ev.by === "terminal" && voice.engine === EngineKind.Realtime) realtime.inject("[PI] That question was answered in the terminal.", false);
			questions.draw();
			if (voice.state === VoiceState.Asking) voice.setState(voice.listenState());
			return;
		}
		// Tool calls are pi's business, except significant ones: the voice knows when one runs, and
		// the developer hears about it when one fails.
		if (ev.agent !== voice.agent) return;
		if (ev.type === "tool_start" && isSignificant(ev.title)) {
			this.significant.set(ev.id, ev.title);
			if (voice.engine === EngineKind.Realtime) realtime.inject(`[PI] pi is running a significant action: ${ev.title}`, false);
		}
		if (ev.type === "tool_end" && this.significant.has(ev.id)) {
			const title = this.significant.get(ev.id);
			this.significant.delete(ev.id);
			if (ev.isError) {
				voice.sound("failed");
				voice.tell("Heads-up: a significant action pi ran just failed.", `[PI] A significant action FAILED: ${title}. Tell the developer in one sentence what kind of action failed (no command text); pi is still working.`);
			}
		}
	}

	/** Another session is on screen: voice mode goes with it. */
	private follow(agent: string | null): void {
		const { voice } = this;
		if (voice.agent) voice.deps.connection.call("voiceState", { on: false }, voice.agent).catch(() => {});
		// Its question stays open there. Nothing goes ahead that you no longer see.
		voice.questions.dropGrace();
		voice.agent = agent;
		voice.heartbeat(true);
		voice.questions.draw();
		if (voice.state === VoiceState.Asking && !voice.questions.any()) voice.setState(voice.listenState());
		if (voice.engine === EngineKind.Realtime) voice.realtime.inject(`[PI] Now following the session "${voice.nameOf(agent)}". ${this.statusLine()}`, false);
	}

	/** The session's status, for the realtime voice. */
	statusLine(): string {
		const info = this.info();
		return info ? `Status: ${info.compacting ? "compacting context" : info.status}.${info.task ? ` Its task: ${info.task}.` : ""}${info.last ? ` Its latest reply begins: ${info.last}` : ""}` : "";
	}
	private info() {
		const { agent, deps } = this.voice;
		return agent === null ? undefined : deps.sessions.agents.get(agent);
	}

	/** Soft working tick every few seconds while pi works and nobody talks: "still on it", eyes-free. */
	tick(): void {
		const { voice } = this;
		// The session can also change from the session list.
		const { current } = voice.deps.sessions;
		if (current && current !== voice.agent) this.follow(current);
		if (this.info()?.status !== "working") {
			if (voice.state === VoiceState.Working) voice.setState(voice.listenState());
			else if (voice.state === VoiceState.Listening) voice.render(); // the next example command
			return;
		}
		if (voice.state === VoiceState.Listening || (voice.state === VoiceState.Paused && !voice.muted)) voice.setState(VoiceState.Working);
		if (voice.state === VoiceState.Working) {
			voice.render(); // the seconds
			if (Date.now() - this.lastTick > 6000) {
				this.lastTick = Date.now();
				voice.sound("working");
			}
		}
	}

	/** pi finished: a sound, and what it did in a sentence. */
	private async settled(): Promise<void> {
		const { voice } = this;
		let b: any;
		try {
			b = await voice.deps.connection.call("brief", { mode: voice.attention }, voice.agent);
		} catch (e: any) {
			if (voice.closed) return;
			return voice.tell("pi finished, but I couldn't get the summary.", `[PI] pi finished but the summary failed: ${e.message}`);
		}
		if (voice.closed) return;
		const failed = /SIGNIFICANT ACTION FAILED|^ERROR:/m.test(b.report || "");
		voice.sound(failed ? "failed" : "done");
		this.more = b.more || [];
		const offer = this.more.length && voice.engine === EngineKind.Cascade ? ` Want ${this.more[0]}?` : "";
		voice.tell(
			b.speech + offer,
			`[PI] pi finished.\nSPOKEN BRIEF: ${b.speech}\n${this.more.length ? `MORE AVAILABLE: ${this.more.join("; ")} (offer at most one, briefly)\n` : ""}REPORT (for follow-up questions, do not read out):\n${b.report}`,
		);
	}
}
