// pi's questions, answered by voice or on the card. What can't be undone needs its action named.

import type { Prompt } from "../../../../../../src/protocol.ts";
import { isDestructive, requestNames, speakPrompt } from "../../core.ts";
import type { Conversation } from "./conversation.ts";
import { EngineKind, firstQuestion, GRACE_MS, VoiceState, type VoiceView } from "./types.ts";

interface Heard {
	text: string;
	at: number;
	/** The microphone picked up pi's own voice. */
	echo: boolean;
}
interface Grace {
	prompt: Prompt;
	until: number;
	timer: ReturnType<typeof setTimeout>;
}

export class Questions {
	private readonly voice: Conversation;
	private recentHeard: Heard[] = [];
	/** What was heard last was pi's own voice. */
	lastHeardEcho = false;
	/** The undo window that runs. */
	grace: Grace | null = null;
	/** The one on the card: it stays there until pi has the answer. */
	shown: VoiceView["grace"] = null;
	/** Which options are read out next, two at a time. */
	optionPage = 0;

	constructor(voice: Conversation) {
		this.voice = voice;
	}

	/** The session's open questions, oldest first. */
	all(): Prompt[] {
		const { agent, deps } = this.voice;
		return [...((agent !== null && deps.sessions.prompts.get(agent)?.values()) || [])];
	}
	any(): boolean {
		return !!firstQuestion(this.voice.deps, this.voice.agent);
	}
	/** Asks the one that was open already when voice mode started. */
	askOpen(): void {
		const open = firstQuestion(this.voice.deps, this.voice.agent);
		if (open) this.ask(open);
	}

	/** Shows the undo window on the card, or takes it away. */
	draw(): void {
		this.shown = this.grace && { id: this.grace.prompt.id, until: this.grace.until };
		this.voice.render();
	}

	/** An answer on the card; false if it didn't get there. */
	async answer(p: Prompt, value: string | boolean | undefined, label: string): Promise<boolean> {
		const { voice } = this;
		try {
			await voice.deps.connection.call("answer", { id: p.id, value }, voice.agent);
			if (voice.closed) return true;
			if (voice.engine === EngineKind.Realtime) voice.realtime.inject(`[PI] The developer answered on screen: ${label}. Do not ask again.`, false);
			voice.speech.silence();
			if (voice.engine === EngineKind.Realtime) voice.realtime.send({ type: "response.cancel" });
			else if (voice.state === VoiceState.Speaking) voice.setState(voice.yieldState());
			voice.sound("heard");
			return true;
		} catch (e: any) {
			voice.note(e.message);
			return false;
		}
	}

	/** What the developer said lately (both engines), to check an earlier request really named an action. */
	rememberHeard(text: string, echo = false): void {
		if (!text) return;
		const now = Date.now();
		this.lastHeardEcho = echo;
		this.recentHeard = [...this.recentHeard.filter((h) => now - h.at < 180_000), { text, at: now, echo }].slice(-12);
	}

	/** The claim that an earlier request named this action must hold for something actually heard. */
	namedEarlier(prompt: Prompt, claimed?: string): boolean {
		if (!isDestructive(prompt)) return false;
		const heard = this.recentHeard.filter((h) => !h.echo).map((h) => h.text);
		return (!claimed || requestNames(prompt, claimed)) && heard.some((t) => requestNames(prompt, t));
	}

	/**
	 * The undo window: you asked for this irreversible action by name, pi asks to confirm it, and
	 * instead of asking you a second time it goes ahead after a few seconds unless you say stop or
	 * tap cancel.
	 */
	startGrace(prompt: Prompt): void {
		// The phone started it, and the voice model asks for it too: cancelling it would answer no.
		if (this.grace?.prompt.id === prompt.id) return;
		this.cancelGrace(true);
		this.grace = { prompt, until: Date.now() + GRACE_MS, timer: setTimeout(() => this.finishGrace(true), GRACE_MS) };
		this.voice.sound("attention");
		this.draw();
	}

	/** Forgets the undo window without answering (answered elsewhere, or voice mode ended). `id`: only that question's. */
	dropGrace(id?: string): void {
		if (!this.grace || (id !== undefined && this.grace.prompt.id !== id)) return;
		clearTimeout(this.grace.timer);
		this.grace = null;
	}

	async finishGrace(value: boolean): Promise<void> {
		const { voice, grace } = this;
		if (!grace) return;
		clearTimeout(grace.timer);
		this.grace = null;
		try {
			await voice.deps.connection.call("answer", { id: grace.prompt.id, value }, voice.agent);
			voice.sound(value ? "heard" : "off");
		} catch (e: any) {
			voice.note(e.message);
		}
		this.draw();
	}

	/** Cancels the undo window: pi's question is answered no. `quiet` skips the spoken confirmation. */
	cancelGrace(quiet = false): void {
		if (!this.grace) return;
		const { title } = this.grace.prompt;
		void this.finishGrace(false);
		if (quiet) return;
		this.voice.speech.silence();
		this.voice.tell("Cancelled.", `[PI] The developer cancelled: ${title}. Say "Cancelled" and nothing else.`);
	}

	ask(prompt: Prompt): void {
		const { voice } = this;
		this.optionPage = 0;
		this.draw();
		// You just asked for exactly this by name: go ahead with an undo window instead of asking again.
		// Decided here, from what the phone heard you say, not left to the voice model.
		if (this.namedEarlier(prompt)) {
			this.startGrace(prompt);
			const what = prompt.title.replace(/\?\s*$/, "");
			return voice.tell(
				`${what}: going ahead in a few seconds. Say stop to cancel.`,
				`[PI] pi asks to confirm "${prompt.title}". The developer already asked for exactly this, so the phone confirms it in ${GRACE_MS / 1000} seconds unless they say stop. Say only, in a few words: "${what}, say stop to cancel." Do not call answer_question.`,
			);
		}
		const destructive = isDestructive(prompt);
		const opts = prompt.options?.length ? `\nOptions: ${prompt.options.map((o, i) => `${i + 1}. ${o}`).join("; ")}` : "";
		voice.tell(
			speakPrompt(prompt),
			`[PI] QUESTION (id ${prompt.id}, ${prompt.kind}${destructive ? ", DESTRUCTIVE: needs explicit confirmation naming the action" : ""}): ${prompt.title}${prompt.message ? ` — ${prompt.message}` : ""}${opts}`,
			VoiceState.Asking,
		);
	}
}
