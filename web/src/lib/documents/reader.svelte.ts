// One open document: its text, and what became of it since. A change on the computer never moves the text you read; it
// is offered. Document.svelte shows it.

import type { ConnectionStoreInterface } from "../connection/connection.svelte.ts";
import type { SessionsStoreInterface } from "../sessions/sessions.svelte.ts";
import { nameOf } from "./open.ts";
import { about, canRetry, documentError, type DocumentRef, documentSub, isLost, NOT_SHARED, read, type Reading } from "./reading.ts";

export class Reader {
	private reading = $state.raw<Reading>({ shown: null, next: null });
	/** Why it couldn't be read. */
	private trouble = $state("");
	/** Whether asking again could help. */
	canRetry = $state(false);
	private now = $state(Date.now());

	shown = $derived(this.reading.shown);
	/** Newer than what is shown. */
	next = $derived(this.reading.next);
	/** What to know about it, over the text. */
	note = $derived(this.trouble || (this.shown ? about(this.shown) : "Loading…"));
	private readonly session: () => string;
	/** Where it is and when pi changed it; the session's name while that isn't known. */
	where = $derived.by(() => documentSub(this.shown ?? this.doc, this.now) || this.session());

	constructor(
		private readonly connection: ConnectionStoreInterface,
		private readonly sessions: SessionsStoreInterface,
		private readonly doc: DocumentRef,
		readonly agent: string,
	) {
		this.session = nameOf(sessions, agent);
	}

	get name(): string {
		return this.doc.name;
	}

	/** Asks the computer for it, or for what changed since. */
	load = async (): Promise<void> => {
		this.now = Date.now();
		if (!this.sessions.agents.has(this.agent)) return this.fail(NOT_SHARED);
		try {
			const { shown, next } = this.reading;
			const answer = await this.connection.call("document", { id: this.doc.id, i: this.doc.i, since: (next ?? shown)?.version }, this.agent);
			this.reading = read(this.reading, answer);
			this.trouble = "";
			this.canRetry = false;
		} catch (e: any) {
			// With the text on screen, only what stopped being true matters; a dropped connection comes back.
			if (!this.shown || isLost(e.message)) this.fail(e.message);
		}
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
