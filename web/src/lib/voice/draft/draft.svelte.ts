// Long dictation becomes a draft (designs/voice-modalities.md, "Long-form"). While you dictate in the composer, the
// recording is also cut at pauses into chunks of 10-15 s and sent to the computer, which recognises them and keeps the
// draft with the terminal's drafting engine (pi-speech phone-drafts.ts). Once the dictation is long, or a description,
// the composer grows into the draft sheet (DraftSheet.svelte). Finishing runs one check against everything you said;
// the draft then stays for refining: dictate a change, or edit it as text. Send sends it; Keep as text puts it in the
// message box. Nothing is lost: the transcript stays on the computer, and the whole recording on the phone.

import { flushSync, getContext, setContext } from "svelte";
import { getComposerStore, type ComposerDraft } from "../../composer/composer.svelte.ts";
import { getConnectionStore } from "../../connection/connection.svelte.ts";
import { getSessionsStore } from "../../sessions/sessions.svelte.ts";
import { Capture } from "../audio/capture.ts";
import { draftClock, DraftUplink, markdownBlocks } from "../core.ts";
import { Blocks, type ListedBlock } from "./blocks.svelte.ts";

export const DraftState = {
	Idle: "idle",
	/** Drafted while you talk. */
	Forming: "forming",
	/** You finished: checked against everything you said. */
	Checking: "checking",
	Ready: "ready",
	/** A change by voice is being made. */
	Changing: "changing",
	/** You edit it as text. */
	Text: "text",
} as const;
export type DraftState = (typeof DraftState)[keyof typeof DraftState];

/** What became of it, as the computer is told. */
const Closed = { Sent: "sent", Kept: "kept", Discarded: "discard" } as const;
type Closed = (typeof Closed)[keyof typeof Closed];

/** The draft as the computer sends it (pi-speech phone-drafts.ts `PhoneDraftView`). */
interface View {
	id: string;
	version: number;
	/** Long enough, or a description: the sheet shows it. */
	isDraft: boolean;
	title: string;
	blocks: ListedBlock[];
	markdown: string;
	/** Words heard but not in the draft yet. */
	hearing: string;
	note: string;
	draftAfterMs?: number;
	/** Everything you said, once finished. */
	raw?: string;
}

/** What finishing a recording came to. */
export type Finished =
	/** The draft holds it now. */
	| { kind: "draft" }
	/** You closed the draft meanwhile. */
	| { kind: "closed" }
	/** A request after all, in these words. */
	| { kind: "prompt"; raw: string }
	/** There is no draft: a short dictation, or a computer without drafts. The whole recording is a dictation. */
	| { kind: "none" }
	/** The computer lost the draft, or never took all of it. The whole recording is a dictation, so nothing said is lost. */
	| { kind: "lost" };

/** The time against the limit. */
export interface DraftTime {
	/** "6:42 / 10:00". */
	time: string;
	warn: boolean;
}

export interface DraftListener {
	/** The draft is in the message box now. */
	kept?(): void;
}

export interface DraftStoreInterface extends ComposerDraft {
	/** The sheet is on screen. A function that `test/ui/shots.mjs` replaces, as `window.PiDraft.open`. */
	open: () => boolean;
	readonly state: DraftState;
	readonly title: string;
	readonly blocks: Blocks;
	readonly hearing: string;
	/** The computer lost it: the recording goes on, as an ordinary dictation. */
	readonly lost: boolean;
	/** The warning before the limit while you talk, else the last news. */
	readonly note: string;
	/** `note` is the warning. */
	readonly warns: boolean;
	/** A recording feeds the draft on screen: ✕ keeps it as text. */
	readonly forming: boolean;
	/** A recording now changes the draft on screen. */
	readonly refining: boolean;
	/** It is checked or changed: the mic waits. */
	readonly busy: boolean;

	/** On the field for editing it as text. */
	attach: (field: HTMLTextAreaElement) => () => void;
	/** Starts sending a new recording to the computer, beside the recorder. */
	capture: (stream: MediaStream, context: AudioContext, started: number) => void;
	/** For each frame while recording: the time to show once the draft is on screen, else null. */
	tick: (elapsedMs: number) => DraftTime | null;
	/** The recording ended. `keep`: put it in the message box as it is, without the check. */
	finish: (elapsedMs: number, keep: boolean) => Promise<Finished>;
	/** Throws the recording away if it never became a draft. */
	discard: () => void;
	/** Whether a change is being dictated: Send waits for it. */
	setRecording: (on: boolean) => void;
	/** Makes a change you said out loud ("drop the third point"). */
	change: (audio: string, mime: string) => Promise<void>;
	/** Opens the draft as text. Call it in the tap: it focuses the field. */
	editText: () => void;
	/** Takes the text you edited. */
	saveText: () => Promise<void>;
	/** Puts the draft in the message box, after what is there now. */
	keepAsText: () => void;
	/** You scrolled the draft: it doesn't follow the changes for a while. */
	scrolled: () => void;
	/** Whether the draft may scroll to its latest change. */
	follows: () => boolean;
	/** Calls `listener` for what happens to drafts, in the order listeners were added. Returns how to stop. */
	listen: (listener: DraftListener) => () => void;
}

/** How long your scrolling stops the draft following its changes. */
const FOLLOW_AGAIN_MS = 4000;

declare global {
	interface Window {
		/** Set by tests (shared/testing.ts), in ms: how long the chunks are, and how far the clock is ahead. */
		PiDraftDebug?: { minMs?: number; maxMs?: number; elapsedMs?: number };
	}
}
const debug = (): NonNullable<Window["PiDraftDebug"]> => window.PiDraftDebug || {};
/** Whether an error means the computer lost the draft, or can't do drafts (an older pi-mobile). */
const isGone = (e: any): boolean => /unknown request|not available|no longer open|no longer connected|can't listen|unavailable/i.test(String(e?.message || e));

/** One recording's draft. Whatever awaits holds its own, and stops once the store has a new one. */
class Draft {
	/** The session it was started from: its computer has the transcript. */
	readonly agent: string | null;
	readonly started: number;
	id: string | null = null;
	version = 0;
	raw = "";
	uplink?: DraftUplink;
	capture?: Capture;
	following = false;
	finishing = false;
	/** The computer was asked, between two chunks, whether it is a draft by now. */
	asked = false;
	scrolledAt = 0;
	maxMs = 600_000;
	warnMs = 540_000;

	shown = $state(false);
	state = $state<DraftState>(DraftState.Idle);
	note = $state("");
	warning = $state("");
	lost = $state(false);
	recording = $state(false);
	view = $state.raw<View | null>(null);
	/** Markdown you typed: what Send and Keep as text use, verbatim, until the next change by voice. */
	typed = $state<string | null>(null);
	/** What is in the field while you edit it as text. */
	text = $state("");
	readonly blocks = new Blocks();
	/** As it stands, apart from text being edited right now. */
	saved = $derived(this.typed ?? this.view?.markdown ?? "");
	/** What Send and Keep as text use. */
	markdown = $derived(this.state === DraftState.Text ? this.text : this.saved);

	constructor(agent: string | null = null, started = 0) {
		this.agent = agent;
		this.started = started;
	}
	set(state: DraftState, note?: string): void {
		this.state = state;
		this.warning = "";
		if (note !== undefined) this.note = note;
	}
	/** Shows a newer view from the computer. */
	render(view: View | undefined, force = false): void {
		if (!view || view.id !== this.id || (!force && view.version <= this.version)) return;
		this.version = view.version;
		this.view = view;
		if (view.isDraft && this.state === DraftState.Forming) this.shown = true;
		if (this.shown) this.blocks.draw(view.blocks, true);
	}
	/** Stops listening. What was heard and not yet cut stays. */
	stopCapture(): void {
		this.capture?.stop();
	}
	/** It is closed or replaced: nothing of it goes on. */
	stop(): void {
		this.stopCapture();
		this.uplink?.close();
		this.blocks.stop();
	}
}

class DraftStore implements DraftStoreInterface {
	private readonly connection = getConnectionStore();
	private readonly sessions = getSessionsStore();
	private readonly composer = getComposerStore();
	private readonly listeners = new Set<DraftListener>();
	private field?: HTMLTextAreaElement;

	private draft = $state.raw(new Draft());
	state = $derived(this.draft.state);
	title = $derived(this.draft.view?.title || "Untitled draft");
	blocks = $derived(this.draft.blocks);
	hearing = $derived(this.draft.view?.hearing || "");
	lost = $derived(this.draft.lost);
	warns = $derived(!!this.draft.warning);
	note = $derived(this.draft.warning || this.draft.note);
	forming = $derived(this.draft.shown && this.state === DraftState.Forming);
	refining = $derived(this.draft.shown && (this.state === DraftState.Ready || this.state === DraftState.Text));
	busy = $derived(this.draft.shown && (this.state === DraftState.Checking || this.state === DraftState.Changing));

	constructor() {
		this.composer.setDraft(this);
	}

	open = (): boolean => this.draft.shown;
	ready = (): boolean => this.refining && !this.draft.recording && !!this.draft.markdown.trim();
	listen = (listener: DraftListener): (() => void) => {
		this.listeners.add(listener);
		return () => void this.listeners.delete(listener);
	};
	attach = (field: HTMLTextAreaElement): (() => void) => {
		this.field = field;
		const typed = () => (this.draft.text = field.value);
		// Not `oninput`: see `attach` in composer.svelte.ts.
		field.addEventListener("input", typed);
		return () => {
			field.removeEventListener("input", typed);
			this.field = undefined;
		};
	};

	private call(draft: Draft, m: string, p: Record<string, unknown>): Promise<any> {
		return this.connection.call(m, p, draft.agent);
	}

	// ── while you talk ──
	capture = (stream: MediaStream, context: AudioContext, started: number): void => {
		this.reset();
		const draft = (this.draft = new Draft(this.sessions.current, started));
		draft.set(DraftState.Forming);
		const uplink = new DraftUplink({
			call: (m, p) => this.call(draft, m, p),
			gone: isGone,
			params: () => ({ elapsedMs: Date.now() - started, since: draft.version }),
			shown: () => draft.shown,
			onStart: (s) => {
				draft.id = s.id;
				draft.maxMs = s.maxMs || draft.maxMs;
				draft.warnMs = s.warnMs || draft.warnMs;
			},
			onView: (view) => {
				if (this.draft !== draft) return;
				if (draft.state === DraftState.Forming) draft.render(view);
				void this.follow(draft);
			},
			// No drafts here, or the computer lost this one: nothing more is kept; the recording itself is the fallback.
			onOff: () => {
				draft.stopCapture();
				draft.capture = undefined;
				draft.lost = true;
				if (this.draft === draft && draft.shown) draft.set(draft.state, "The computer lost this draft. Keep talking: when you finish, the whole recording becomes an ordinary dictation.");
			},
		});
		try {
			draft.capture = new Capture({ stream, context, ...debug(), oncut: (audio) => uplink.add(audio) });
			draft.uplink = uplink;
		} catch {
			uplink.close();
		}
	};
	/** While the draft forms: each change as soon as the computer has made it. */
	private async follow(draft: Draft): Promise<void> {
		if (draft.following || !draft.id) return;
		draft.following = true;
		const live = () => this.isForming(draft);
		try {
			while (live()) {
				const view = await this.call(draft, "draftState", { id: draft.id, since: draft.version, wait: true });
				if (live()) draft.render(view);
			}
		} catch {
			// A dropped connection: the next chunk's answer catches up.
		} finally {
			draft.following = false;
		}
	}
	private isForming(draft: Draft): boolean {
		return this.draft === draft && draft.state === DraftState.Forming && !draft.finishing;
	}

	tick = (elapsedMs: number): DraftTime | null => {
		const { draft } = this;
		const { view } = draft;
		// Long enough now, between two chunks: ask once whether it is a draft yet (the computer decides).
		if (draft.id && !draft.shown && !draft.asked && draft.uplink?.live && view && this.isForming(draft) && elapsedMs >= (view.draftAfterMs ?? 30_000)) {
			draft.asked = true;
			this.call(draft, "draftState", { id: draft.id, since: draft.version, elapsedMs })
				.then((v) => this.isForming(draft) && draft.render(v))
				.catch(() => {});
		}
		if (!this.forming) return null;
		const { time, warn, left } = draftClock(elapsedMs, draft.maxMs, draft.warnMs);
		draft.warning = left;
		return { time, warn };
	};

	scrolled = (): void => {
		this.draft.scrolledAt = Date.now();
	};
	follows = (): boolean => Date.now() - this.draft.scrolledAt > FOLLOW_AGAIN_MS;

	// ── finishing ──
	finish = async (elapsedMs: number, keep: boolean): Promise<Finished> => {
		const { draft } = this;
		const { uplink } = draft;
		draft.stopCapture();
		if (!uplink?.live || !uplink.started) {
			this.reset();
			return { kind: uplink?.lost ? "lost" : "none" };
		}
		draft.finishing = true;
		if (draft.shown) draft.set(DraftState.Checking, keep ? "" : "Checking the draft against everything you said…");
		const end = await uplink.finish(draft.capture?.take(), { elapsedMs, since: draft.version, draft: draft.shown || keep, check: !keep });
		if (this.draft !== draft || end.closed) return { kind: "closed" };
		if (!end.view) {
			const lost = !!end.lost || draft.shown;
			this.reset();
			return { kind: lost ? "lost" : "none" };
		}
		const view: View = end.view;
		if (!view.isDraft) {
			this.reset();
			return { kind: "prompt", raw: view.raw || "" };
		}
		draft.raw = view.raw || "";
		draft.finishing = false;
		draft.shown = true;
		draft.render(view, true);
		draft.set(DraftState.Ready, view.note || "");
		if (keep) this.keepAsText();
		return { kind: "draft" };
	};
	discard = (): void => {
		const { draft } = this;
		if (draft.shown) return;
		this.reset();
		if (draft.id) this.call(draft, "draftClose", { id: draft.id, how: Closed.Discarded }).catch(() => {});
	};

	// ── refining ──
	setRecording = (on: boolean): void => {
		this.draft.recording = on;
	};
	change = async (audio: string, mime: string): Promise<void> => {
		const { draft } = this;
		if (!draft.shown || !draft.id) return;
		if (draft.state === DraftState.Text && draft.text !== draft.saved) draft.typed = draft.text;
		// What you typed goes first, so the change applies to it.
		const markdown = draft.typed ?? undefined;
		draft.set(DraftState.Changing, "");
		try {
			const r = await this.call(draft, "draftEdit", { id: draft.id, audio, mime, markdown, since: draft.version });
			if (this.draft !== draft) return;
			// Changed by voice: from now on the computer's draft is the one to send.
			if (r.heard) draft.typed = null;
			draft.render(r);
			draft.set(DraftState.Ready, r.note || "");
		} catch (e: any) {
			if (this.draft !== draft) return;
			draft.set(DraftState.Ready, isGone(e) ? "The computer lost this draft. Keep as text keeps what is here." : `Couldn't apply the change (${e.message}).`);
		}
	};
	editText = (): void => {
		const { draft, field } = this;
		if (!field || !draft.shown || draft.state !== DraftState.Ready) return;
		field.value = draft.text = draft.markdown;
		draft.set(DraftState.Text, "");
		// iOS raises the keyboard only for a field that is there and focused inside the tap.
		flushSync();
		field.focus({ preventScroll: true });
	};
	/** Kept as you typed it, and sent to the computer so later changes by voice start from it. It never glows. */
	saveText = async (): Promise<void> => {
		const { draft } = this;
		const { text, view } = draft;
		if (draft.state !== DraftState.Text || !view) return;
		if (text === draft.saved) return draft.set(DraftState.Ready);
		draft.typed = text;
		// Until the computer answers: the same blocks as it keeps.
		const blocks = markdownBlocks(text).map(({ kind, src }, i) => ({ id: `t${i}`, kind, src }));
		draft.view = { ...view, markdown: text, blocks };
		draft.blocks.draw(blocks, false);
		draft.set(DraftState.Ready, "");
		try {
			const r = await this.call(draft, "draftEdit", { id: draft.id, markdown: text, since: draft.version });
			if (this.draft === draft) draft.render(r);
		} catch {}
	};

	// ── sending and keeping ──
	/**
	 * Sends the draft to the session on screen when you tap it, as the composer always does (the sheet is the composer,
	 * which stays as it is when you switch sessions), with what is attached in it.
	 */
	send = async (): Promise<void> => {
		const { draft, composer } = this;
		if (!this.ready()) return;
		const agent = this.sessions.current;
		// A file picked a moment ago may still be reading: it goes with the draft.
		await composer.attachmentsRead();
		if (this.draft !== draft || !this.ready()) return;
		const { attachments } = composer;
		const sent = attachments.list;
		if (!(await composer.sendText(draft.markdown, attachments.images, agent, attachments.files))) return;
		attachments.remove(sent);
		if (this.draft === draft) this.close(Closed.Sent);
	};
	keepAsText = (): void => {
		const { draft, composer } = this;
		if (!draft.shown) return;
		const markdown = draft.markdown.trim() ? draft.markdown : draft.raw;
		const before = composer.value;
		this.close(Closed.Kept);
		// The message box is back before it is measured.
		flushSync();
		composer.write(before.trim() ? `${before.replace(/\s+$/, "")}\n\n${markdown}` : markdown);
		for (const l of [...this.listeners]) l.kept?.();
	};
	private close(how: Closed): void {
		const { draft } = this;
		if (draft.id) this.call(draft, "draftClose", { id: draft.id, how }).catch(() => {});
		this.reset();
	}
	private reset(): void {
		this.draft.stop();
		this.draft = new Draft();
	}
}

const DEFAULT_KEY = Symbol("root_draft_store");

export function getDraftStore(key: symbol = DEFAULT_KEY): DraftStoreInterface {
	return getContext(key);
}

export function setDraftStore(key: symbol = DEFAULT_KEY): DraftStoreInterface {
	return setContext(key, new DraftStore());
}
