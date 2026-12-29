// Scrolling the transcript: it follows new content at the end, stays put while you read, and its two arrows go to your
// previous message and to the end.
//
// It follows the reader, not the distance to the end: deciding by "near the end" on every 80 ms stream tick yanked a
// slow scroll up back down before it got 120 px away. Any move up lets go, and so does opening thinking or a tool card
// that then reaches past the screen (it is read from its start); coming back to the very end, or the arrow down, picks
// it up again. A finger on the transcript holds it still: setting scrollTop under a drag fights the drag.
//
// When its width changes, the lines wrap differently: it stays at its end if it follows, else the text at the top of the
// view stays there. When the window changes, the page is laid out anew before anything here hears of it, and what is at
// the top then isn't what you read. So that text is noted while you read (`note`), with the width it was at, and at
// another width nothing counts before the view is back there (`goBack`), also no scroll the browser made by itself.
// A text that got shorter may end on screen then: what is new is followed from there (`ended`).
//
// While a document has the whole window, the transcript is hidden and has no size (`hide`, `show`). It goes on: what
// would scroll it then is remembered instead, and done once it shows again.

import { goBack, keep, type Kept, moved } from "../../shared/place.ts";

/** Room between the transcript's edges and the arrows, and between the top edge and the message the up arrow goes to. */
const NAV_GAP = 12;
/** The least height of the transcript that has room for the arrow down. */
const ROOM_DOWN = NAV_GAP + 44;
/** ...and for both arrows. */
const ROOM_BOTH = 140;
/** How long after you scroll the text at the top is looked for, at the latest. Until then, the one from before says where you are. */
const KEEP_MS = 100;

/** A message, step or part of pi's message, found again after the transcript has loaded again. */
interface Mark {
	/** The element of the message or step. */
	id: string;
	/** A live message's id is temporary; its timestamp still finds it. */
	ts?: string;
	/** Which part of pi's message. */
	part?: number;
	/** Where it was, from the top of the view. */
	top: number;
	bottom: number;
}
/** What the reader was looking at: what is at the top of the view, then what is above it, nearest first. */
export type Place = readonly Mark[];

export interface ScrollInterface {
	/** Away from the end, with room for the arrow down: it shows. */
	readonly awayFromEnd: boolean;
	/** One of your messages is above the view: the arrow up shows. */
	readonly hasPrevious: boolean;
	/** Whether new content should pull the transcript down now. */
	readonly following: boolean;

	/** On the scroller. The lists in it must be there already. */
	attach: (scroller: HTMLElement) => () => void;
	toEnd: () => void;
	/** Goes back to your previous message, put at the top of the view. Repeated taps step further back. */
	toPrevious: () => void;
	/** After something new was drawn: shows the end if it follows, else looks at the arrows again. */
	follow: () => void;
	/** Puts an element in the middle and stays there: content that loads late would otherwise pull the view down. */
	holdOn: (id: string) => void;
	/** Does what `draw` does above the view; what is on screen stays in place. */
	keepPlace: (draw: () => void) => void;
	/** Does what `draw` does to the view's width: the text at its top stays there, or its end in view if it follows. With `on` it goes on from the time before, unless you scrolled. The window's width it notices by itself. */
	rewrap: (draw: () => void, on?: boolean) => void;
	/** Does what `draw` does, which hides the transcript. */
	hide: (draw: () => void) => void;
	/** Does what `draw` does, which shows it again: at its end if it follows, else where you were, or where it was to go meanwhile. */
	show: (draw: () => void) => void;
	/** Draws something that may change the size of `node`: the end stays in view if it follows, and so does what you read below it. */
	resize: (node: HTMLElement, draw: () => void) => void;
	/** Where the reader is, to go back to with `restore`; null when the view follows the end. */
	place: () => Place | null;
	/** Goes back to `place` in a transcript that loaded again; false when nothing of it is there any more. */
	restore: (place: Place) => boolean;
	/** The connection chip came or went over the top edge. The page passes it on from Banner.svelte. */
	underChip: (shown: boolean) => void;
	/** Calls `listener` whenever what is on screen may have moved, often several times a frame. Returns how to stop. */
	listen: (listener: () => void) => () => void;
}

export class Scroll implements ScrollInterface {
	awayFromEnd = $state(false);
	hasPrevious = $state(false);
	private scroller?: HTMLElement;
	private on = true;
	private top = 0;
	/** Its height, as `sizes` last heard. */
	private height = 0;
	private touching = false;
	private frame = 0;
	/** The text at the top of the view, or the last one that was and where it is now; null while it follows the end. */
	private kept: Kept | null = null;
	/** The width at which `kept` was noted, or gone back to. */
	private width = 0;
	private keeping: ReturnType<typeof setTimeout> | undefined;
	/** How far it was scrolled after its width changed, until you scroll: at the end of a shorter text, that isn't where you went. */
	private wrapped = -1;
	/** That is its end. The old width still brings you back to where you were, but once something new comes, it follows. */
	private ended = false;
	/** While it is hidden: where you were (`place`), and how to go back there. That it follows the end is in `on`, as always. */
	private away: { readonly place: Place | null; readonly back: () => void } | null = null;
	private readonly listeners = new Set<() => void>();
	/** Whether a session is on screen; without one no arrow shows. */
	private readonly inUse: () => boolean;

	constructor(inUse: () => boolean) {
		this.inUse = inUse;
	}

	listen = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => void this.listeners.delete(listener);
	};
	private moved(): void {
		for (const l of this.listeners) l();
	}

	get following(): boolean {
		return (this.on || this.ended) && !this.touching;
	}

	toEnd = (): void => {
		const s = this.scroller;
		if (!s) return;
		s.scrollTop = s.scrollHeight;
		this.on = true;
		this.landed();
	};
	toPrevious = (): void => {
		const s = this.scroller;
		const message = this.previous();
		if (!s || !message) return this.look();
		this.on = false;
		s.scrollTop += message.getBoundingClientRect().top - s.getBoundingClientRect().top - NAV_GAP;
		this.landed();
	};
	follow = (): void => {
		if (this.following) this.toEnd();
		else this.look();
	};
	holdOn = (id: string): void => {
		const s = this.scroller;
		const node = document.getElementById(id);
		if (!s || !node) return;
		this.on = false;
		if (this.away) return void (this.away = { place: null, back: () => this.holdOn(id) });
		node.scrollIntoView({ block: "center" });
		this.landed();
	};
	keepPlace = (draw: () => void): void => {
		const s = this.scroller;
		if (!s) return draw();
		const fromEnd = s.scrollHeight - s.scrollTop;
		draw();
		s.scrollTop = s.scrollHeight - fromEnd;
		this.look();
	};
	rewrap = (draw: () => void, on = false): void => {
		if (!this.scroller) return draw();
		if (!on || this.keeping || !this.kept) this.keepNow();
		draw();
		this.wrap();
	};
	hide = (draw: () => void): void => {
		if (this.scroller && !this.away) {
			if (this.keeping || !this.kept) this.keepNow();
			const place = this.place();
			this.away = { place, back: () => void (this.goBack() || (place && this.restore(place))) };
		}
		draw();
	};
	show = (draw: () => void): void => {
		draw();
		const { away } = this;
		if (!away || !this.scroller) return;
		this.away = null;
		if (this.on) return this.toEnd();
		away.back();
		this.look();
	};
	resize = (node: HTMLElement, draw: () => void): void => {
		const s = this.scroller;
		if (!s?.contains(node)) return draw();
		if (this.following) {
			draw();
			this.toEnd();
		} else if (node.getBoundingClientRect().bottom <= s.getBoundingClientRect().top) this.keepPlace(draw);
		else draw();
	};
	place = (): Place | null => {
		const s = this.scroller;
		if (!s || this.on || this.ended) return null;
		if (this.away) return this.away.place;
		const from = s.getBoundingClientRect().top;
		const marks: Mark[] = [];
		for (const node of s.querySelector("#transcript")!.children as HTMLCollectionOf<HTMLElement>) {
			const parts = node.matches(".assistant") && node.children.length ? [...node.children] : [node];
			for (const [i, n] of parts.entries()) {
				const { top, bottom } = n.getBoundingClientRect();
				marks.unshift({ id: node.id, ts: node.dataset.ts, part: n === node ? undefined : i, top: top - from, bottom: bottom - from });
				if (bottom > from) return marks;
			}
		}
		return marks.length ? marks : null;
	};
	/**
	 * What was at the top of the view may be gone or have another id (pi finished it meanwhile): then what was above it
	 * says where it is. Steps are closed again, so what ended above the view is put there by its end.
	 */
	restore = (place: Place): boolean => {
		const s = this.scroller;
		if (!s) return false;
		for (const { id, ts, part, top, bottom } of place) {
			const message = document.getElementById(id) ?? (ts ? s.querySelector(`#transcript > .assistant[data-ts="${ts}"], #transcript > .user[data-ts="${ts}"]`) : null);
			const node = part === undefined ? message : message?.children[part];
			if (!node) continue;
			if (this.away) {
				this.away = { place, back: () => void this.restore(place) };
				this.on = false;
				return true;
			}
			const now = node.getBoundingClientRect();
			// An opened step you were in the middle of: not further than its end.
			const move = bottom > 0 ? now.top - Math.max(top, -now.height) : now.bottom - bottom;
			s.scrollTop += move - s.getBoundingClientRect().top;
			this.on = false;
			this.landed();
			return true;
		}
		return false;
	};
	/** At the very top nothing is kept in place: there, the room for the chip is the point. */
	underChip = (shown: boolean): void => {
		const s = this.scroller;
		if (!s) return;
		const pad = () => parseFloat(getComputedStyle(s).paddingTop);
		const before = pad();
		const top = s.scrollTop;
		s.classList.toggle("under-chip", shown);
		if (top > 0) s.scrollTop = top + pad() - before;
		this.moved();
	};

	/** After it was scrolled somewhere else from here: only that counts. */
	private landed(): void {
		const s = this.scroller!;
		this.top = s.scrollTop;
		this.width = s.clientWidth;
		this.leaveWrapped();
		this.kept = null;
		this.look();
	}
	private leaveWrapped(): void {
		this.wrapped = -1;
		this.ended = false;
	}
	/** Its width changed. */
	private wrap(): void {
		if (this.away) return;
		if (this.on) return this.toEnd();
		this.goBack();
		this.look();
	}
	/** Scrolls to the text it noted; false when that has left the page. */
	private goBack(): boolean {
		const s = this.scroller!;
		this.stopKeeping();
		this.kept &&= goBack(s, this.kept);
		this.top = this.wrapped = s.scrollTop;
		this.ended = !this.on && this.atEnd();
		this.width = s.clientWidth;
		return !!this.kept;
	}
	/**
	 * Notes where you are, whenever something may have moved. Looking for the text at the top takes a while in a long
	 * transcript, so mostly it only looks where the one from before went: that is true at once.
	 */
	private note(): void {
		const s = this.scroller;
		if (!s || this.away || s.clientWidth !== this.width) return; // what is noted is from the width before
		if (this.on) {
			this.stopKeeping();
			this.kept = null;
			return;
		}
		const now = this.kept && moved(s, this.kept);
		if (now && now === this.kept) return;
		this.kept = now;
		// Far away, too much between them would wrap differently.
		if (!now || Math.abs(now.at) > s.clientHeight) this.keepNow();
		else this.keeping ??= setTimeout(this.keepNow, KEEP_MS);
	}
	private keepNow = (): void => {
		this.stopKeeping();
		const s = this.scroller;
		if (s && !this.on && !this.away && s.clientWidth === this.width) this.kept = keep(s);
	};
	private stopKeeping(): void {
		clearTimeout(this.keeping);
		this.keeping = undefined;
	}

	/**
	 * Your message above the top of the view: the last whose top is above it (a long one you are in the middle of
	 * counts, it goes to its start). Walks back from the end, so there it stops after a node or two.
	 */
	private previous(): Element | null {
		const top = this.scroller!.getBoundingClientRect().top + NAV_GAP / 2;
		let node = this.scroller!.querySelector("#transcript")!.lastElementChild;
		while (node && !(node.matches(".msg.user") && node.getBoundingClientRect().top < top)) node = node.previousElementSibling;
		return node;
	}
	/**
	 * Which arrows show, once a frame: after scrolling, pi's events, and whenever the transcript or its content changes
	 * size (cards opening, images loading, the keyboard, rotating). On a transcript too short for both (landscape with
	 * the keyboard up) the up arrow gives way, and where pi's questions leave hardly any of it, so does the other.
	 */
	private look(): void {
		this.note();
		this.moved();
		this.frame ||= requestAnimationFrame(() => {
			this.frame = 0;
			const s = this.scroller;
			if (!s) return;
			const inUse = this.inUse();
			this.awayFromEnd = inUse && s.clientHeight >= ROOM_DOWN && s.scrollHeight - s.scrollTop - s.clientHeight >= 120;
			this.hasPrevious = inUse && s.clientHeight >= ROOM_BOTH && !!this.previous();
		});
	}
	private atEnd(): boolean {
		const s = this.scroller!;
		return s.scrollHeight - s.scrollTop - s.clientHeight < 4;
	}

	attach = (s: HTMLElement): (() => void) => {
		this.scroller = s;
		this.width = s.clientWidth;
		this.height = s.clientHeight;
		const gone = new AbortController();
		const on = <K extends keyof HTMLElementEventMap>(node: Element, type: K, listener: (e: HTMLElementEventMap[K]) => void, options: AddEventListenerOptions = {}) =>
			node.addEventListener(type, listener as EventListener, { signal: gone.signal, passive: true, ...options });

		// The top arrow and the connection chip sit just under the scroller's top edge, which moves with the attention
		// bar and the keyboard. offsetTop is the layout position: iOS scrolling the page as the keyboard opens doesn't
		// change it (#app isn't positioned, so it counts from the page's top).
		const root = document.documentElement.style;
		root.setProperty("--nav-gap", `${NAV_GAP}px`);
		const sizes = new ResizeObserver(() => {
			root.setProperty("--scroller-top", `${s.offsetTop}px`);
			const lower = s.clientHeight < this.height;
			this.height = s.clientHeight;
			if (s.clientWidth !== this.width) this.wrap();
			// The message box grew, or the keyboard opened: they would hide the end.
			else if (lower && this.on && !this.touching) this.toEnd();
			else this.look();
		});
		// Content growing or shrinking without a scroll (a card opening, an image loading) moves the end too.
		for (const n of [s, ...s.querySelectorAll("#transcript, #liveTools")]) sizes.observe(n);

		on(s, "scroll", () => {
			if (this.away) return; // one from before it was hidden
			// The browser moved it by itself at a new width, which `sizes` hears of only later.
			if (s.clientWidth !== this.width) return this.wrap();
			// Heard of only now: where `goBack` scrolled to.
			if (s.scrollTop === this.wrapped) return;
			this.leaveWrapped();
			// At the very end (also when shrinking content clamps scrollTop there) it follows again; any move up, by
			// finger, wheel, keyboard or momentum, lets go. Growing content leaves scrollTop alone. Shrinking content may
			// have moved it to the end just before the room below got higher, such as the message box: that isn't you.
			if (this.atEnd()) this.on = true;
			else if (s.scrollTop < this.top && Math.abs(s.scrollHeight - s.scrollTop - this.height) >= 4) this.on = false;
			this.top = s.scrollTop;
			this.look();
		});
		on(s, "wheel", (e) => {
			if (e.deltaY < 0) this.on = this.ended = false;
		});
		// The end of a touch goes to the node it started on, also once that node has left the page, and then it no
		// longer reaches the scroller: streamed text is redrawn every 80 ms and a step replaces the call pi was
		// writing. So the touched node is told too, or the hold would never let go.
		const release = (e: TouchEvent) => {
			if (!e.touches.length) this.touching = false;
		};
		on(s, "touchstart", (e) => {
			this.touching = true;
			for (const type of ["touchend", "touchcancel"] as const) on(e.target as Element, type, release, { once: true });
		});
		on(s, "touchend", release);
		on(s, "touchcancel", release);
		// Opening thinking or a tool card is for reading it from the start: it lets go, unless what opened still ends on
		// screen. Checked after its own toggle handler, which draws live thinking.
		on(
			s.querySelector("#transcript")!,
			"click",
			(e) => {
				const d = (e.target as Element).closest("summary")?.parentElement as HTMLDetailsElement | undefined;
				if (d?.tagName !== "DETAILS" || d.open) return;
				this.on = this.ended = false;
				on(d, "toggle", () => requestAnimationFrame(() => this.atEnd() && (this.on = true)), { once: true });
			},
			{ capture: true },
		);
		return () => {
			gone.abort();
			sizes.disconnect();
			this.stopKeeping();
			cancelAnimationFrame(this.frame);
			this.frame = 0;
			this.scroller = undefined;
		};
	};
}
