// One open document: its text, and what became of it since. A change on the computer never moves the text you read; it
// is offered. Document.svelte shows it.

import type { ConnectionStoreInterface } from "../connection/connection.svelte.ts";
import type { SessionsStoreInterface } from "../sessions/sessions.svelte.ts";
import { nameOf } from "./open.ts";
import { goTo, keepTop, type Place, placeOf } from "./place.ts";
import { about, canRetry, documentError, type DocumentRef, documentSub, isLost, NOT_SHARED, read, type Reading } from "./reading.ts";

export class Reader {
	private reading = $state.raw<Reading>({ shown: null, next: null });
	/** Why it couldn't be read. */
	private trouble = $state("");
	/** Whether asking again could help. */
	canRetry = $state(false);
	private now = $state(Date.now());
	/** What the computer is asked with. */
	doc = $state.raw<DocumentRef>()!;
	/** What scrolls the text, while it is on the page, and the place in it when it was last taken away. */
	private view: HTMLElement | null = null;
	private place: Place | null = null;
	private asked = 0;

	shown = $derived(this.reading.shown);
	/** Newer than what is shown. */
	next = $derived(this.reading.next);
	/** What is known about the file. */
	private readonly file: DocumentRef = $derived(this.shown ?? this.doc);
	name = $derived(this.file.name);
	/** What to know about it, over the text. */
	note = $derived(this.trouble || (this.shown ? about(this.shown) : "Loading…"));
	private readonly session: () => string;
	/** Where it is and when pi changed it; the session's name while that isn't known. */
	where = $derived.by(() => documentSub(this.file, this.now) || this.session());

	constructor(
		private readonly connection: ConnectionStoreInterface,
		private readonly sessions: SessionsStoreInterface,
		doc: DocumentRef,
		readonly agent: string,
		/** Called after each answer: only then it is known which file it is. */
		private readonly onread?: (reader: Reader) => void,
	) {
		this.doc = doc;
		this.session = nameOf(sessions, agent);
	}

	/** Asks the computer for it, or for what changed since. Asked again meanwhile, e.g. from its tab, only the last answer counts. */
	load = async (): Promise<void> => {
		this.now = Date.now();
		const asked = ++this.asked;
		if (!this.sessions.agents.has(this.agent)) return this.fail(NOT_SHARED);
		try {
			const { shown, next } = this.reading;
			const answer = await this.connection.call("document", { id: this.doc.id, i: this.doc.i, since: (next ?? shown)?.version }, this.agent);
			if (asked !== this.asked) return;
			this.reading = read(this.reading, answer);
			this.retry();
			this.onread?.(this);
		} catch (e: any) {
			if (asked !== this.asked) return;
			// With the text on screen, only what stopped being true matters; a dropped connection comes back.
			if (!this.shown || isLost(e.message)) this.fail(e.message);
		}
	};
	/** Asks with another tool call from now on: after `/new` the one it was opened from is gone. */
	refer = ({ id, i, name, folder, ts }: DocumentRef): void => {
		this.doc = { id, i, name, folder, ts };
		this.retry();
	};
	/** Document.svelte calls it once the text is on the page: goes back to the place in it. Returns how to let go of it. */
	attach = (view: HTMLElement): (() => void) => {
		this.view = view;
		const text = view.querySelector(".md");
		if (text && this.place) goTo(view, text, this.place);
		return () => {
			if (this.view === view) this.view = null;
		};
	};
	/** Call it before the text leaves the page: remembers the place in it. */
	leave = (): void => {
		const text = this.view?.querySelector(".md");
		if (text) this.place = placeOf(this.view!, text);
	};
	/** Does what `draw` does to the width of the text on the page, as the divider moves: what is at its top stays there. */
	rewrap = (draw: () => void): void => {
		if (this.view) keepTop(this.view, draw, true);
		else draw();
	};
	/** Forgets an error, before asking again. */
	retry = (): void => {
		this.trouble = "";
		this.canRetry = false;
	};
	showLatest = (): void => {
		this.reading = { shown: this.reading.next ?? this.reading.shown, next: null };
	};
	private fail(message: string): void {
		this.trouble = documentError(message);
		this.canRetry = !this.shown && canRetry(message);
	}
}
