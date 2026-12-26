// The document you read: on a wide window in a pane beside the chat (pane/Pane.svelte), else in a sheet over it. Only
// this store decides which.

import { flushSync, getContext, setContext, tick, untrack } from "svelte";
import { getComposerStore } from "../composer/composer.svelte.ts";
import { getConnectionStore } from "../connection/connection.svelte.ts";
import { getSessionsStore } from "../sessions/sessions.svelte.ts";
import { getSheetStore } from "../shared/sheet/sheet.svelte.ts";
import { getTranscriptStore } from "../transcript/transcript.svelte.ts";
import Document from "./Document.svelte";
import { Reader } from "./reader.svelte.ts";
import type { DocumentRef } from "./reading.ts";

/** From this width on, chat and document fit beside each other. The only place that knows it: CSS goes by `--pane`. */
const WIDE = "(min-width: 1000px)";

export interface DocumentsStoreInterface {
	/** The window has room for a pane beside the chat. */
	readonly wide: boolean;
	/** The document in the pane; null while there is no pane. It is always one of the session on screen. */
	readonly current: Reader | null;

	/** Opens a document of a session to read, in place of the one in the pane or of the sheet that is open. */
	open: (doc: DocumentRef, agent: string) => void;
	/** Closes the pane. If the focus was in it, it goes back to what opened the document. */
	close: () => void;
}

const pane = () => document.getElementById("docPane");

class DocumentsStore implements DocumentsStoreInterface {
	private readonly sheets = getSheetStore();
	private readonly connection = getConnectionStore();
	private readonly sessions = getSessionsStore();
	private readonly transcript = getTranscriptStore();
	private readonly composer = getComposerStore();
	private readonly room = matchMedia(WIDE);
	/** What had the focus when the document was opened. */
	private opener: Element | null = null;

	wide = $state(this.room.matches);
	current = $state.raw<Reader | null>(null);

	constructor() {
		// For as long as the app is open.
		this.room.addEventListener("change", ({ matches }) => {
			this.wide = matches;
			if (!matches) this.close();
		});
		// Another session came on screen, whatever the reason. The chat loads anew then: no place in it to keep.
		$effect(() => {
			const agent = this.sessions.current;
			untrack(() => {
				if (!this.current || this.current.agent === agent) return;
				const back = this.focusBack();
				this.current = null;
				void tick().then(back);
			});
		});
	}

	open = (doc: DocumentRef, agent: string): void => {
		const reader = new Reader(this.connection, this.sessions, doc, agent);
		// The list of documents can outlast its session on screen.
		if (!this.wide || agent !== this.sessions.current) return this.openSheet(reader);
		this.sheets.close(); // the list it was chosen from
		const from = document.activeElement;
		if (!pane()?.contains(from)) this.opener = from;
		this.draw(reader);
	};
	close = (): void => {
		if (!this.current) return;
		const back = this.focusBack();
		this.draw(null);
		back();
	};

	private openSheet(reader: Reader): void {
		const title = () => document.getElementById("sheetTitle")!;
		this.sheets.open(Document, { reader, title }, { title: reader.name, subtitle: () => reader.where, cls: "col doc doc-frame", focusTitle: true });
	}
	/** Draws the pane, or takes it away, at once. That changes the chat's width, but not what you read in it. */
	private draw(reader: Reader | null): void {
		this.transcript.scroll.rewrap(() => {
			this.current = reader;
			flushSync();
			this.composer.autosize(); // your text wraps differently too
		});
	}
	/** Call it before the pane goes: how to give the focus back afterwards, if it goes with the pane. */
	private focusBack(): () => void {
		const { opener } = this;
		const focused = document.activeElement;
		this.opener = null;
		// Safari doesn't focus a button you click: then nothing has the focus.
		if (focused && focused !== document.body && !pane()?.contains(focused)) return () => {};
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
