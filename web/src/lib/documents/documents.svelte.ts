// The documents you read: on a wide window in tabs in a pane beside the chat (pane/Pane.svelte), else one in a sheet over
// it, while the others wait for a wide window. In the pane, one can have the whole window for a while, without the chat.
// Only this store decides which, also when the window changes under them.

import { flushSync, getContext, setContext, tick, untrack } from "svelte";
import { getComposerStore } from "../composer/composer.svelte.ts";
import { getConnectionStore } from "../connection/connection.svelte.ts";
import { getSessionsStore } from "../sessions/sessions.svelte.ts";
import { getSheetStore, type OpenSheet } from "../shared/sheet/sheet.svelte.ts";
import { store } from "../shared/storage.ts";
import { getImagesStore } from "../transcript/images/images.svelte.ts";
import { getTranscriptStore } from "../transcript/transcript.svelte.ts";
import { getDictationStore } from "../voice/dictation/dictation.svelte.ts";
import { getVoiceModeStore } from "../voice/mode/voice-mode.svelte.ts";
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
	/** The open documents, one for each file, all of the session on screen. On a narrow window they wait, but for the one in the sheet. */
	readonly tabs: readonly Reader[];
	/** The one of them in the pane; null while there is no pane. */
	readonly current: Reader | null;
	/** The window's width, and what the pane takes of it, both in pixels. */
	readonly room: number;
	readonly width: number;
	/** The pane has the whole window, and the chat is hidden. `width` stays what the pane takes beside it. */
	readonly full: boolean;

	/** Opens a document of a session to read: in its tab or a new one, or in place of the sheet that is open. */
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
	/** Gives the pane the whole window. Not while the microphone is on: what stops it would be hidden. */
	fill: () => void;
	/** Shows the chat beside it again, with the focus on what `to` finds there, by default on the button that hid it. */
	showChat: (to?: () => HTMLElement | null) => void;

	/** Quotes text you selected in a document at the end of your message. Call it in the tap: it focuses the message box. */
	cite: (reader: Reader, text: string) => void;
}

const pane = () => document.getElementById("docPane");
const focusTab = () => focus(document.getElementById("docTab"));
const windowWidth = () => document.documentElement.clientWidth; // unlike innerWidth, the same when you zoom in with two fingers
const focus = (node: HTMLElement | null) => node?.focus({ preventScroll: true });
/** Closes one in the pane: it is placed once, where its button was. */
const closePopover = () => pane()?.querySelector<HTMLElement>("[popover][data-open]")?.hidePopover();
/** Whether what has the focus is for writing. The pane has nothing of the kind. */
const isWriting = () => !!document.activeElement?.matches("input, textarea");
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
	private readonly images = getImagesStore();
	private readonly composer = getComposerStore();
	private readonly dictation = getDictationStore();
	private readonly voiceMode = getVoiceModeStore();
	private readonly query = matchMedia(WIDE);
	/** What had the focus when the document was opened. */
	private opener: Element | null = null;
	/** The sheet with a document. A document of another session's is none of the tabs. */
	private sheet: { readonly reader: Reader; readonly it: OpenSheet } | null = null;
	/** The share of the window you gave the pane. The limits may leave it less or more: `width` is what it takes. */
	private share = $state(shareFrom(store.get(WIDTH_KEY)));

	wide = $state(this.query.matches);
	tabs = $state.raw<readonly Reader[]>([]);
	/** The tab you read, or would if it didn't wait; null when there are no tabs. */
	private front = $state.raw<Reader | null>(null);
	current = $derived(this.wide ? this.front : null);
	room = $state(windowWidth());
	width = $derived(fit(this.share * this.room, this.room));
	full = $state(false);

	constructor() {
		// For as long as the app is open.
		window.addEventListener("resize", () => (this.room = windowWidth()));
		// Not in an effect: the sheet draws at once.
		this.query.addEventListener("change", ({ matches }) => {
			if (matches === this.wide) return;
			if (matches) this.widen();
			else this.narrow();
		});
		// Another session came on screen, whatever the reason. The chat loads anew then: no place in it to keep.
		$effect(() => {
			const agent = this.sessions.current;
			untrack(() => {
				if (!this.front || this.front.agent === agent) return;
				const back = this.current && this.focusBack();
				const { full } = this;
				this.tabs = [];
				this.front = null;
				this.full = false;
				void tick().then(() => {
					if (full) this.transcript.scroll.show(this.composer.autosize);
					back?.();
				});
			});
		});
		// The microphone came on after all, e.g. because the browser asked first. Not here: `showChat` draws at once.
		$effect(() => {
			if (this.full && this.dictation.recording) void tick().then(() => this.showChat());
		});
	}

	open = (doc: DocumentRef, agent: string): void => {
		// The list of documents can outlast its session on screen.
		if (agent !== this.sessions.current) return this.openSheet(this.read(doc, agent));
		const tab = findTab(this.tabs, doc);
		if (!this.wide) {
			const reader = tab ?? this.read(doc, agent);
			tab?.refer(doc);
			this.draw(reader, tab ? this.tabs : [...this.tabs, reader]);
			return this.openSheet(reader);
		}
		this.sheets.close(); // the list it was chosen from
		const from = document.activeElement;
		if (!pane()?.contains(from)) this.opener = from;
		if (tab) this.goBackTo(tab, doc);
		else {
			const reader = this.read(doc, agent);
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
	fill = (): void => {
		if (!this.current || this.full || this.dictation.recording) return;
		closePopover();
		this.draw(this.front, this.tabs, this.wide, true);
		focus(document.getElementById("docFull")); // Safari doesn't by itself
	};
	showChat = (to?: () => HTMLElement | null): void => {
		if (!this.full) return;
		this.uncover();
		focus(to?.() ?? document.getElementById("docFull"));
	};

	cite = (reader: Reader, text: string): void => {
		if (!this.composer.canCite()) return; // what you read stays
		// First what hides the message box goes: a sheet that closes gives the focus back, so it can't come after.
		if (this.sheet?.reader === reader) this.sheet.it.close();
		this.uncover();
		this.composer.cite(text, reader.path);
	};

	private uncover(): void {
		if (!this.full) return;
		closePopover();
		this.draw(this.front, this.tabs, this.wide, false);
	}
	/** Lays chat and document out anew, at once. */
	private divide(share: number): void {
		store.set(WIDTH_KEY, share);
		const change = () => {
			this.share = share;
			flushSync();
		};
		if (!this.current || fit(share * this.room, this.room) === this.width) return change();
		closePopover();
		this.current.rewrap(() => this.rewrap(change, true));
	}

	/** The window has room for the pane: the document in the sheet goes there, with the tabs that waited. */
	private widen(): void {
		const { sheet } = this;
		if (!sheet || sheet.reader.agent !== this.sessions.current) return this.draw(this.front, this.tabs, true);
		const { reader, it } = sheet;
		reader.leave();
		this.sheet = null; // it moves: that doesn't close it
		it.close();
		if (document.activeElement !== document.body) this.opener = document.activeElement;
		this.draw(reader, this.tabs.includes(reader) ? this.tabs : [...this.tabs, reader], true);
		focusTab();
	}
	/** It has no room any more: the document on screen goes into the sheet. Where that would cover what you do, all tabs wait. */
	private narrow(): void {
		const reader = this.current;
		const waits = !!this.sheets.current || !!this.images.viewing || !!this.voiceMode.view || this.dictation.recording || isWriting();
		const goes = focusInPane();
		const held = !!pane()?.contains(document.activeElement);
		this.draw(this.front, this.tabs, false);
		if (!reader) return;
		if (waits) return void (held && this.focusOpener());
		if (goes) this.focusOpener(); // which gets it back from the sheet
		this.openSheet(reader);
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
		twin.refer(reader.shown!);
		if (reader === this.front) {
			const focused = focusInPane();
			this.draw(twin, tabs);
			if (this.sheet?.reader === reader) this.openSheet(twin);
			else if (focused) focusTab();
		} else {
			this.draw(this.front, tabs);
			if (twin === (this.current ?? this.sheet?.reader)) void twin.load();
		}
	};
	private read(doc: DocumentRef, agent: string): Reader {
		return new Reader(this.connection, this.sessions, doc, agent, this.identify);
	}

	/** Closing it, or going from it to another sheet, closes the tabs that wait. */
	private openSheet(reader: Reader): void {
		const title = () => document.getElementById("sheetTitle")!;
		this.sheet = null; // the one it replaces isn't closed
		const it = this.sheets.open(Document, { reader, title }, { title: reader.name, subtitle: () => reader.where, cls: "col doc doc-frame", focusTitle: true });
		this.sheet = { reader, it };
		it.onGone(() => {
			if (this.sheet?.it !== it) return;
			this.sheet = null;
			if (!this.tabs.includes(reader)) return;
			this.opener = null;
			this.draw(null, []);
		});
	}
	/**
	 * Draws the pane with a document on screen, or takes it away, at once. On a narrow window there is none, whatever
	 * `front` is. `full` ends with the pane: opened again, it is beside the chat.
	 */
	private draw(front: Reader | null, tabs = this.tabs, wide = this.wide, full = this.full): void {
		const { current } = this;
		const { scroll } = this.transcript;
		const next = wide ? front : null;
		const before = this.full;
		const after = full && !!next;
		const change = () => {
			this.tabs = tabs;
			this.front = front;
			this.wide = wide;
			this.full = after;
			flushSync();
		};
		if (next !== current) current?.leave();
		const drawChat = () => {
			if (after) before ? change() : scroll.hide(change);
			else if (before) scroll.show(() => this.withText(change));
			else if (!next === !current) change();
			else this.rewrap(change); // the pane comes or goes
		};
		if (next && next === current && after !== before) next.rewrap(drawChat);
		else drawChat();
	}
	/** Does what `change` does to the chat's width. What you read in it stays; with `on`, also over several changes. */
	private rewrap(change: () => void, on = false): void {
		this.transcript.scroll.rewrap(() => this.withText(change), on);
	}
	/** Your text in the message box wraps differently too. */
	private withText(change: () => void): void {
		change();
		this.composer.autosize();
	}
	/** Call it before the pane goes: how to give the focus back afterwards, if it goes with the pane. */
	private focusBack(): () => void {
		const goes = focusInPane();
		return () => {
			if (goes) this.focusOpener();
			this.opener = null;
		};
	}
	private focusOpener(): void {
		(this.opener as HTMLElement | null)?.focus?.({ preventScroll: true });
		// The step may have been drawn again, or its session has left.
		if (document.activeElement === document.body) document.getElementById("sessionBtn")?.focus({ preventScroll: true });
	}
}

const DEFAULT_KEY = Symbol("root_documents_store");

export function getDocumentsStore(key: symbol = DEFAULT_KEY): DocumentsStoreInterface {
	return getContext(key);
}

export function setDocumentsStore(key: symbol = DEFAULT_KEY): DocumentsStoreInterface {
	return setContext(key, new DocumentsStore());
}
