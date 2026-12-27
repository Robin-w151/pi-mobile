// The documents you read: on a wide window in tabs in a pane beside the chat (pane/Pane.svelte), else one in a sheet over
// it. Only this store decides which.

import { flushSync, getContext, setContext, tick, untrack } from "svelte";
import { getComposerStore } from "../composer/composer.svelte.ts";
import { getConnectionStore } from "../connection/connection.svelte.ts";
import { getSessionsStore } from "../sessions/sessions.svelte.ts";
import { getSheetStore } from "../shared/sheet/sheet.svelte.ts";
import { store } from "../shared/storage.ts";
import { getTranscriptStore } from "../transcript/transcript.svelte.ts";
import Document from "./Document.svelte";
import { fit, HALF, shareFrom } from "./pane/width.ts";
import { Reader } from "./reader.svelte.ts";
import type { DocumentRef } from "./reading.ts";
import { findTab, nextAfter, twinOf } from "./tabs.ts";

/** From this width on, chat and document fit beside each other. The only place that knows it: CSS goes by `--pane`. */
const WIDE = "(min-width: 1000px)";
const WIDTH_KEY = "pi-mobile-document-width";

export interface DocumentsStoreInterface {
	/** The window has room for a pane beside the chat. */
	readonly wide: boolean;
	/** The documents in the pane, one for each file, all of the session on screen. */
	readonly tabs: readonly Reader[];
	/** The one of them on screen; null while there is no pane. */
	readonly current: Reader | null;
	/** The window's width, and what the pane takes of it, both in pixels. */
	readonly room: number;
	readonly width: number;

	/** Opens a document of a session to read: in its tab, in a new one, or in place of the sheet that is open. */
	open: (doc: DocumentRef, agent: string) => void;
	/** Goes to an open document, with the focus on its tab. */
	show: (reader: Reader) => void;
	/** Closes a document, by default the one on screen. After the last one, the focus goes back to what opened it. */
	close: (reader?: Reader) => void;
	closeAll: () => void;
	/** Gives the pane another width, within the limits, and remembers it. Chat and document stay where you read them. */
	resize: (width: number) => void;
	/** Gives chat and document half the window each. */
	halve: () => void;
}

const pane = () => document.getElementById("docPane");
const focusTab = () => document.getElementById("docTab")?.focus({ preventScroll: true });
const windowWidth = () => document.documentElement.clientWidth; // unlike innerWidth, the same when you zoom in with two fingers
/** Whether the focus goes with what is in the pane. Safari doesn't focus a button you click: then nothing has it. */
function focusInPane(): boolean {
	const focused = document.activeElement;
	return !focused || focused === document.body || !!pane()?.contains(focused);
}

class DocumentsStore implements DocumentsStoreInterface {
	private readonly sheets = getSheetStore();
	private readonly connection = getConnectionStore();
	private readonly sessions = getSessionsStore();
	private readonly transcript = getTranscriptStore();
	private readonly composer = getComposerStore();
	private readonly query = matchMedia(WIDE);
	/** What had the focus when the document was opened. */
	private opener: Element | null = null;
	/** The share of the window you gave the pane. The limits may leave it less or more: `width` is what it takes. */
	private share = $state(shareFrom(store.get(WIDTH_KEY)));

	wide = $state(this.query.matches);
	tabs = $state.raw<readonly Reader[]>([]);
	current = $state.raw<Reader | null>(null);
	room = $state(windowWidth());
	width = $derived(fit(this.share * this.room, this.room));

	constructor() {
		// For as long as the app is open.
		window.addEventListener("resize", () => (this.room = windowWidth()));
		this.query.addEventListener("change", ({ matches }) => {
			this.wide = matches;
			if (!matches) this.closeAll();
		});
		// Another session came on screen, whatever the reason. The chat loads anew then: no place in it to keep.
		$effect(() => {
			const agent = this.sessions.current;
			untrack(() => {
				if (!this.current || this.current.agent === agent) return;
				const back = this.focusBack();
				this.tabs = [];
				this.current = null;
				void tick().then(back);
			});
		});
	}

	open = (doc: DocumentRef, agent: string): void => {
		// The list of documents can outlast its session on screen.
		if (!this.wide || agent !== this.sessions.current) return this.openSheet(new Reader(this.connection, this.sessions, doc, agent));
		this.sheets.close(); // the list it was chosen from
		const from = document.activeElement;
		if (!pane()?.contains(from)) this.opener = from;
		const tab = findTab(this.tabs, doc);
		if (tab) this.goBackTo(tab, doc);
		else {
			const reader = new Reader(this.connection, this.sessions, doc, agent, this.identify);
			this.draw(reader, [...this.tabs, reader]);
		}
		focusTab();
	};
	show = (reader: Reader): void => {
		if (!this.tabs.includes(reader)) return;
		if (reader !== this.current) this.draw(reader);
		focusTab();
	};
	close = (reader = this.current ?? undefined): void => {
		if (!reader || !this.tabs.includes(reader)) return;
		const next = reader === this.current ? nextAfter(this.tabs, reader) : this.current;
		if (!next) return this.closeAll();
		const focused = focusInPane();
		this.draw(next, this.tabs.filter((t) => t !== reader));
		if (focused) focusTab();
	};
	closeAll = (): void => {
		if (!this.current) return;
		const back = this.focusBack();
		this.draw(null, []);
		back();
	};

	resize = (width: number): void => {
		const to = fit(width, this.room);
		// At a limit already: what you chose for a larger window stays.
		if (to !== this.width) this.divide(to / this.room);
	};
	halve = (): void => this.divide(HALF);

	/** Lays chat and document out anew, at once. */
	private divide(share: number): void {
		store.set(WIDTH_KEY, share);
		const change = () => {
			this.share = share;
			flushSync();
		};
		if (!this.current || fit(share * this.room, this.room) === this.width) return change();
		// A popover is placed once, where its button was.
		pane()?.querySelector<HTMLElement>("[popover][data-open]")?.hidePopover();
		this.current.rewrap(() => this.rewrap(change, true));
	}
	/** Brings a tab to the front, or lets it stay there, and looks for a newer text with the call it was opened from now. */
	private goBackTo(tab: Reader, doc: DocumentRef): void {
		tab.refer(doc);
		if (tab === this.current) void tab.load();
		else this.draw(tab); // which loads it
	}
	/**
	 * A document has loaded, so its file is known now. If that is open in another tab, this one goes. What is on screen
	 * changes only if this one is.
	 */
	private identify = (reader: Reader): void => {
		const twin = this.tabs.includes(reader) && reader.shown && twinOf(this.tabs, reader);
		if (!twin) return;
		const tabs = this.tabs.filter((t) => t !== reader);
		if (reader === this.current) {
			const focused = focusInPane();
			twin.refer(reader.shown!);
			this.draw(twin, tabs);
			if (focused) focusTab();
		} else {
			this.draw(this.current, tabs);
			if (twin === this.current) this.goBackTo(twin, reader.shown!);
			else twin.refer(reader.shown!);
		}
	};

	private openSheet(reader: Reader): void {
		const title = () => document.getElementById("sheetTitle")!;
		this.sheets.open(Document, { reader, title }, { title: reader.name, subtitle: () => reader.where, cls: "col doc doc-frame", focusTitle: true });
	}
	/** Draws the pane with a document on screen, or takes it away, at once. */
	private draw(reader: Reader | null, tabs = this.tabs): void {
		const change = () => {
			this.tabs = tabs;
			this.current = reader;
			flushSync();
		};
		if (reader !== this.current) this.current?.leave();
		if (reader && this.current) return change();
		this.rewrap(change); // the pane comes or goes
	}
	/** Does what `change` does to the chat's width. What you read in it stays; with `on`, also over several changes. */
	private rewrap(change: () => void, on = false): void {
		this.transcript.scroll.rewrap(() => {
			change();
			this.composer.autosize(); // your text wraps differently too
		}, on);
	}
	/** Call it before the pane goes: how to give the focus back afterwards, if it goes with the pane. */
	private focusBack(): () => void {
		const { opener } = this;
		this.opener = null;
		if (!focusInPane()) return () => {};
		return () => {
			(opener as HTMLElement | null)?.focus?.({ preventScroll: true });
			// The step may have been drawn again, or its session has left.
			if (document.activeElement === document.body) document.getElementById("sessionBtn")?.focus({ preventScroll: true });
		};
	}
}

const DEFAULT_KEY = Symbol("root_documents_store");

export function getDocumentsStore(key: symbol = DEFAULT_KEY): DocumentsStoreInterface {
	return getContext(key);
}

export function setDocumentsStore(key: symbol = DEFAULT_KEY): DocumentsStoreInterface {
	return setContext(key, new DocumentsStore());
}
