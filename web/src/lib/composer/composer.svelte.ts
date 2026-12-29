// The composer: what you write and attach, sending it, the commands `/` offers and your answers to pi's questions. The
// questions themselves are in the sessions store.
//
// The text belongs to its field: the store keeps a copy for what depends on it, and writes it only when you choose a
// command, cite, dictate, keep a draft as text or send.

import { flushSync, getContext, setContext } from "svelte";
import type { Prompt } from "../../../../src/protocol.ts";
import { getConnectionStore } from "../connection/connection.svelte.ts";
import { getSessionsStore } from "../sessions/sessions.svelte.ts";
import { AttachmentList, type SentFile, type SentImage } from "../shared/attachments/attachments.svelte.ts";
import type { Attachment } from "../shared/attachments/files.ts";
import { store } from "../shared/storage.ts";
import { getToastsStore, ToastLevel } from "../shared/toasts/toasts.svelte.ts";
import { appendQuote } from "../shared/cite/cite.ts";
import { getTranscriptStore, type SessionEvent, type TranscriptView } from "../transcript/transcript.svelte.ts";

const MODE_KEY = "pilark-mode";

/** While pi works, a message interrupts it after the current step or waits until it finishes. */
export const Mode = { Steer: "steer", FollowUp: "followUp" } as const;
export type Mode = (typeof Mode)[keyof typeof Mode];
export interface Command {
	name: string;
	description: string;
}

/** A draft (lib/voice/draft/), which is the composer while it is open: Send sends it, and the text field is hidden. */
export interface ComposerDraft {
	open(): boolean;
	/** It can be sent. */
	ready(): boolean;
	send(): Promise<void>;
}
export interface ComposerListener {
	/** You tapped Send: `text` is what is in the field now. Not for a draft. */
	send?(text: string): void;
}

export interface ComposerStoreInterface {
	readonly mode: Mode;
	/**
	 * A message is on its way (large attachments take a while), so what is being sent holds still: the text, the
	 * attachments, + and the mic wait until pi has it, and nothing typed, said or attached meanwhile is lost or sent twice.
	 */
	readonly sending: boolean;
	readonly attachments: AttachmentList;
	/** What pi offers for `/` that matches what you typed; none unless that is all there is. */
	readonly suggestions: ReadonlyArray<Command>;
	/** There is something to send: text, an attachment or a draft. */
	readonly something: boolean;
	/** It can be sent. Only a draft may not be ready yet. */
	readonly ready: boolean;

	/** On the text field. */
	attach: (field: HTMLTextAreaElement) => () => void;
	/** Follows the text in the field, and its height. After any change to it from code. */
	autosize: () => void;
	/** What is in the field now. Not reactive. */
	readonly value: string;
	/** Puts text in the field, in place of what is there. */
	write: (text: string) => void;
	/** Puts the cursor in the field. */
	focus: () => void;
	setMode: (mode: Mode) => void;
	/** Asks for the commands of the session on screen, once for each time it loads. */
	loadCommands: () => Promise<void>;
	/** Puts a command in the field. Call it in the tap: it focuses the field. */
	choose: (command: Command) => void;
	/** Whether a quote can go into the field now. If a draft is in its place, a toast says what to do. */
	canCite: () => boolean;
	/**
	 * Quotes `text` at the end of what you wrote and puts the cursor after it, for your words. `source`: the file it is
	 * from, named above it. Call it in the tap: it focuses the field.
	 */
	cite: (text: string, source?: string) => void;
	/** Sends what is in the composer to the session on screen. */
	send: () => Promise<void>;
	/** Waits for the message on its way, if there is one: whether it got there or not, the field is as you left it. */
	sent: () => Promise<void>;
	/** Sends a message (the composer's, or a draft); true once pi has it. An error is told in a toast. */
	sendText: (text: string, images?: SentImage[], agent?: string | null, files?: SentFile[]) => Promise<boolean>;
	/** Waits, showing Send's spinner, for files still being read. */
	attachmentsRead: () => Promise<void>;
	/** Answers a question (undefined: cancels it); true once pi has the answer. */
	answer: (question: Prompt, value: unknown) => Promise<boolean>;
	/** The draft store gives itself, once: it is created later. */
	setDraft: (draft: ComposerDraft) => void;
	/** Calls `listener` for what you do here, in the order listeners were added. Returns how to stop. */
	listen: (listener: ComposerListener) => () => void;
}

const COMMAND = /^\/(\S*)$/;

class ComposerStore implements ComposerStoreInterface {
	private readonly toasts = getToastsStore();
	private readonly connection = getConnectionStore();
	private readonly sessions = getSessionsStore();
	private readonly transcript = getTranscriptStore();
	private readonly listeners = new Set<ComposerListener>();
	private field?: HTMLTextAreaElement;
	/** Questions answered here, whose end isn't news. */
	private readonly answered = new Set<string>();

	private text = $state("");
	private draft = $state.raw<ComposerDraft | null>(null);
	private commands = $state.raw<{ view: TranscriptView | null; list: readonly Command[] }>({ view: null, list: [] });
	mode = $state<Mode>(store.get(MODE_KEY) === Mode.FollowUp ? Mode.FollowUp : Mode.Steer);
	sending = $state(false);
	/** The message on its way, until the field is clear of it. */
	private delivery: Promise<void> | null = null;
	readonly attachments = new AttachmentList((why) => this.toasts.show(why, ToastLevel.Error));
	something = $derived(!!this.draft?.open() || !!this.text.trim() || this.attachments.list.length > 0);
	ready = $derived(this.draft?.open() ? this.draft.ready() : this.something);
	suggestions = $derived.by((): readonly Command[] => {
		const typed = COMMAND.exec(this.text)?.[1].toLowerCase();
		// Loaded again, the session may offer others.
		if (typed === undefined || this.commands.view !== this.transcript.view) return [];
		return this.commands.list.filter((c) => c.name.toLowerCase().includes(typed)).slice(0, 30);
	});

	constructor() {
		this.transcript.listen({ event: (ev) => this.onEvent(ev) });
	}

	setDraft = (draft: ComposerDraft): void => {
		this.draft = draft;
	};
	listen = (listener: ComposerListener): (() => void) => {
		this.listeners.add(listener);
		return () => void this.listeners.delete(listener);
	};
	/** The field's width when it last got its height. */
	private width = 0;
	attach = (field: HTMLTextAreaElement): (() => void) => {
		this.field = field;
		// Not `oninput`, which Svelte hears only when the event bubbles: test/ui/shots.mjs sends ones that don't.
		field.addEventListener("input", this.autosize);
		// Its lines wrap differently in another window. Not with a ResizeObserver: the transcript has one, which scrolls to
		// its end, and that comes after this event. When a document changes the width, the documents store says so.
		const onresize = () => {
			// Not while it is hidden, or when only the height changes, as with a keyboard.
			if (field.clientWidth && field.clientWidth !== this.width) this.autosize();
		};
		window.addEventListener("resize", onresize);
		return () => {
			window.removeEventListener("resize", onresize);
			field.removeEventListener("input", this.autosize);
			this.field = undefined;
		};
	};

	autosize = (): void => {
		const t = this.field;
		if (!t) return;
		// Its row stays as high while the text is measured. Else the transcript is higher for that moment, and the browser
		// moves one that is at its end: with each key, it went up by the height of the text.
		const row = t.parentElement!;
		row.style.minHeight = `${row.offsetHeight}px`;
		t.style.height = "auto";
		t.style.height = `${Math.min(t.scrollHeight, window.innerHeight * 0.4)}px`;
		row.style.minHeight = "";
		this.width = t.clientWidth;
		this.text = t.value;
		flushSync();
	};
	get value(): string {
		return this.field?.value ?? "";
	}
	write = (text: string): void => {
		if (this.field) this.field.value = text;
		this.autosize();
	};
	focus = (): void => this.field?.focus({ preventScroll: true });

	setMode = (mode: Mode): void => {
		this.mode = mode;
		store.set(MODE_KEY, mode);
	};

	loadCommands = async (): Promise<void> => {
		const { view } = this.transcript;
		if (!view || this.commands.view === view || !COMMAND.test(this.text)) return;
		this.commands = { view, list: [] };
		const list: Command[] = await this.connection.call("commands", {}, view.agent).catch(() => []);
		if (this.commands.view === view) this.commands = { view, list };
	};
	choose = ({ name }: Command): void => {
		this.write(`/${name} `);
		this.field?.focus();
	};

	canCite = (): boolean => {
		if (!this.field || !this.sessions.session) return false;
		// A draft is the composer while it is open: the field is hidden under it.
		if (!this.draft?.open()) return true;
		this.toasts.show("Send the draft or keep it as text first, then cite", ToastLevel.Warning);
		return false;
	};
	cite = (text: string, source?: string): void => {
		const { field } = this;
		if (!this.canCite() || !field) return;
		const quoted = appendQuote(field.value, text, source);
		if (quoted === field.value) return;
		getSelection()?.removeAllRanges();
		this.write(quoted);
		field.focus({ preventScroll: true });
		field.setSelectionRange(quoted.length, quoted.length);
		field.scrollTop = field.scrollHeight;
	};

	send = async (): Promise<void> => {
		if (this.sending || this.delivery) return;
		this.delivery = this.deliver();
		try {
			await this.delivery;
		} finally {
			this.delivery = null;
		}
	};
	sent = async (): Promise<void> => {
		await this.delivery?.catch(() => {});
	};
	private async deliver(): Promise<void> {
		const { field, attachments, draft } = this;
		if (!field) return;
		if (draft?.open()) return draft.send();
		if (!field.value.trim() && !attachments.list.length && !attachments.isReading) return;
		// Where you tapped Send: you may open another session while it waits below.
		const agent = this.sessions.current;
		// Send turns the mic off: what is in the box is what goes.
		for (const l of [...this.listeners]) l.send?.(field.value);
		// A file picked a moment ago may still be reading: it goes with the message, not after it.
		await this.attachmentsRead();
		const text = field.value;
		const sent = attachments.list;
		if (!text.trim() && !sent.length) return;
		if (!(await this.sendText(text, attachments.images, agent, attachments.files))) return;
		attachments.remove(sent);
		// A quote cited meanwhile stays.
		if (field.value.startsWith(text)) this.write(field.value.slice(text.length).trimStart());
		else this.autosize();
	}

	sendText = async (text: string, images: SentImage[] = [], agent: string | null = this.sessions.current, files: SentFile[] = []): Promise<boolean> => {
		const { connection, sessions, toasts } = this;
		// Enter gets here also while Send is disabled.
		if (agent && sessions.closing.has(agent)) {
			toasts.show(sessions.unavailable(agent), ToastLevel.Warning);
			return false;
		}
		// An older Pilark ignores files: say so rather than send the message without them.
		const machine = connection.machineOf(agent);
		if (files.length && machine && !connection.features.get(machine)?.has("files")) {
			toasts.show(`${connection.get(machine)?.name || "That computer"} runs an older Pilark; update it to send files`, ToastLevel.Error);
			return false;
		}
		this.sending = true;
		try {
			const r = await connection.call("send", { text, images, files, mode: this.mode }, agent);
			if (r.delivered === Mode.Steer) toasts.show("Steering message queued");
			else if (r.delivered === Mode.FollowUp) toasts.show("Follow-up queued");
			else if (r.delivered === "command") toasts.show("Command sent");
			return true;
		} catch (e: any) {
			toasts.show(e.message, ToastLevel.Error);
			return false;
		} finally {
			this.sending = false;
		}
	};
	attachmentsRead = async (): Promise<void> => {
		if (!this.attachments.isReading) return;
		this.sending = true;
		try {
			await this.attachments.settled();
		} finally {
			this.sending = false;
		}
	};

	answer = async ({ id }: Prompt, value: unknown): Promise<boolean> => {
		this.answered.add(id);
		try {
			await this.connection.call("answer", { id, value });
			return true;
		} catch (e: any) {
			this.answered.delete(id);
			this.toasts.show(e.message, ToastLevel.Error);
			return false;
		}
	};
	private onEvent(ev: SessionEvent): void {
		if (ev.type === "prompt") navigator.vibrate?.(200);
		if (ev.type !== "prompt_end" || ev.agent !== this.sessions.current) return;
		if (!this.answered.delete(ev.id) && ev.by === "terminal") this.toasts.show("Answered in the terminal");
	}
}

const DEFAULT_KEY = Symbol("root_composer_store");

export function getComposerStore(key: symbol = DEFAULT_KEY): ComposerStoreInterface {
	return getContext(key);
}

export function setComposerStore(key: symbol = DEFAULT_KEY): ComposerStoreInterface {
	return setContext(key, new ComposerStore());
}
