// One open document: its text, and what became of it since. A change on the computer never moves the text you read; it
// is offered. Document.svelte shows it.

import type { ConnectionStoreInterface } from "../connection/connection.svelte.ts";
import type { SessionsStoreInterface } from "../sessions/sessions.svelte.ts";
import { nameOf } from "./open.ts";
import { goTo, type Place, placeOf } from "../shared/place.ts";
import { about, canRetry, documentError, type DocumentRef, documentSub, isLost, NOT_SHARED, pathOf, read, type Reading } from "./reading.ts";

/** How long after you scroll your place is noted, at the latest. */
const MARK_MS = 100;

export class Reader {
	private reading = $state.raw<Reading>({ shown: null, next: null });
	/** Why it couldn't be read. */
	private trouble = $state("");
	/** Whether asking again could help. */
	canRetry = $state(false);
	private now = $state(Date.now());
	/**
	 * Its code in colours: HTML of a source file, or of each block of a Markdown file as far as they are coloured, and the
	 * text it belongs to, which may be an older one by now. Undefined for what stays plain. Kept for coming back to its tab.
	 */
	coloured = $state.raw<{ readonly text: string; readonly html: (string | undefined)[] } | null>(null);
	/** What the computer is asked with. */
	doc = $state.raw<DocumentRef>()!;
	/** What scrolls the text, while it is on the page. */
	private view: HTMLElement | null = null;
	/** Your place in the text, kept while you don't scroll, so several changes of the width don't add up. */
	private place: Place | null = null;
	/** The width at which that was noted, or gone back to, and how far the text was scrolled then. */
	private width = 0;
	private scrolled = 0;
	private marking: ReturnType<typeof setTimeout> | undefined;
	private asked = 0;

	shown = $derived(this.reading.shown);
	/** Newer than what is shown. */
	next = $derived(this.reading.next);
	/** What is known about the file. */
	private readonly file: DocumentRef = $derived(this.shown ?? this.doc);
	name = $derived(this.file.name);
	/** The file as pi knows it, from the session's folder. */
	path = $derived(pathOf(this.file));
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
	/**
	 * Document.svelte calls it once the text is on the page: goes back to your place in it, now and whenever its width
	 * changes. Returns how to let go of it.
	 */
	attach = (view: HTMLElement): (() => void) => {
		this.view = view;
		this.goBack();
		const sizes = new ResizeObserver(() => {
			if (view.clientWidth !== this.width) this.goBack();
		});
		sizes.observe(view);
		view.addEventListener("scroll", this.markSoon, { passive: true });
		return () => {
			sizes.disconnect();
			view.removeEventListener("scroll", this.markSoon);
			this.stopMarking();
			if (this.view === view) this.view = null;
		};
	};
	/** Call it before the text leaves the page: remembers your place in it. */
	leave = (): void => this.mark();
	/** Does what `draw` does to the width of the text on the page, as the divider moves: what is at its top stays there. */
	rewrap = (draw: () => void): void => {
		this.mark();
		draw();
		this.goBack();
	};
	/** Does what `draw` does to the height of `node` in the text on the page: what you read below it stays there. */
	resize = (node: HTMLElement, draw: () => void): void => {
		const { view } = this;
		if (!view?.contains(node)) return draw();
		const fromEnd = view.scrollHeight - view.scrollTop;
		const above = node.getBoundingClientRect().bottom <= view.getBoundingClientRect().top;
		draw();
		if (above) view.scrollTop = view.scrollHeight - fromEnd;
		// Your place counts characters, and a diagram has none.
		this.place = null;
		this.mark();
	};
	/**
	 * Notes your place. When the window changes, the text may be laid out anew before anything here hears of it, and what
	 * is at the top now isn't what you read. So it is noted as you scroll, and stays as it was once the width is another.
	 */
	private mark = (): void => {
		this.stopMarking();
		const { view } = this;
		const text = view?.querySelector(".doc-text");
		if (!view || !text || view.clientWidth !== this.width) return;
		if (this.place && Math.abs(view.scrollTop - this.scrolled) < 1) return;
		this.place = placeOf(view, text);
		this.scrolled = view.scrollTop;
	};
	private markSoon = (): void => {
		this.marking ??= setTimeout(this.mark, MARK_MS);
	};
	private stopMarking(): void {
		clearTimeout(this.marking);
		this.marking = undefined;
	}
	private goBack(): void {
		const { view, place } = this;
		if (!view) return;
		const text = view.querySelector(".doc-text");
		if (text && place) goTo(view, text, place);
		this.width = view.clientWidth;
		this.scrolled = view.scrollTop;
	}
	/** Forgets an error, before asking again. */
	retry = (): void => {
		this.trouble = "";
		this.canRetry = false;
	};
	showLatest = (): void => {
		this.reading = { shown: this.reading.next ?? this.reading.shown, next: null };
		this.place = null; // it was one in the text before
		this.markSoon();
	};
	private fail(message: string): void {
		this.trouble = documentError(message);
		this.canRetry = !this.shown && canRetry(message);
	}
}
