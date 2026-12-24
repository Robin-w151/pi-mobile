// A draft's blocks (its headings, paragraphs and points) on screen. Each keeps its element while the draft changes, so
// what your dictation changed can glow and fade, and what it removed stays struck through for a moment.

import type { BlockKind } from "../core.ts";
import { GLOW_MS, merge } from "./blocks.ts";

/** A block as the computer lists it (pi-speech phone-drafts.ts). */
export interface ListedBlock {
	id: string | number;
	kind: BlockKind;
	/** Its Markdown. */
	src: string;
	/** Changed, or removed, by dictation since the version this phone last saw. */
	changed?: boolean;
	removed?: boolean;
}

/** The tint of a dictated change; the CSS fades it. */
export const Tint = { None: "", Glow: "glow", Fade: "fade" } as const;
export type Tint = (typeof Tint)[keyof typeof Tint];

export class Block {
	readonly id: string;
	src = $state("");
	kind = $state<BlockKind>("para");
	removed = $state(false);
	tint = $state<Tint>(Tint.None);
	/** Without motion: a mark in the margin instead of the tint. */
	marked = $state(false);

	constructor(id: string) {
		this.id = id;
	}
	/** New text starts plain. */
	write({ src, kind }: ListedBlock): void {
		if (src === this.src) return;
		Object.assign(this, { src, kind, removed: false, tint: Tint.None, marked: false });
	}
}

/** No fades: the phone asks for less motion, or shows forced colours, where a tint wouldn't show. */
export const motionless = (): boolean => matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)").matches;

export class Blocks {
	list = $state.raw<readonly Block[]>([]);
	/** The last dictated change; a new object each time, to scroll to. */
	latest = $state.raw<{ block: Block } | null>(null);
	/** When each block was removed. */
	private readonly removedAt = new Map<string, number>();
	/** What glows, and since when. */
	private readonly glowing = new Map<string, { at: number; src: string }>();
	private sweep: ReturnType<typeof setTimeout> | undefined;

	/** Shows what the computer lists. `dictated`: the changes in it are, so they show; typed text never glows. */
	draw(listed: readonly ListedBlock[], dictated: boolean): void {
		const now = Date.now();
		const still = motionless();
		// Without motion, the marks show the latest dictated change only.
		if (dictated && still && listed.some((b) => b.changed || b.removed)) this.unmark();
		const byId = new Map(this.list.map((b) => [b.id, b]));
		const blocks: Block[] = [];
		let latest: Block | null = null;
		for (const b of listed) {
			const id = String(b.id);
			// Listed for longer than it shows.
			if (b.removed && !this.isLeaving(id, now) && this.removedAt.has(id)) continue;
			const block = byId.get(id) ?? new Block(id);
			block.write(b);
			if (b.removed) {
				block.removed = true;
				if (!this.removedAt.has(id)) this.removedAt.set(id, now);
			} else if (this.removedAt.delete(id)) block.removed = false;
			if (dictated && (b.changed || b.removed)) {
				if (still) block.marked = true;
				else this.glow(block, now);
				latest = block;
			}
			blocks.push(block);
		}
		// The computer stops listing a removed block at once.
		this.list = merge(this.list, blocks, (b) => this.isLeaving(b.id, now));
		if (latest) this.latest = { block: latest };
		if ([...this.removedAt.values()].some((at) => now - at < GLOW_MS)) {
			clearTimeout(this.sweep);
			this.sweep = setTimeout(() => (this.list = this.list.filter((b) => !this.removedAt.has(b.id) || this.isLeaving(b.id, Date.now()))), GLOW_MS + 50);
		}
	}
	/** Takes the margin marks away. */
	unmark = (): void => {
		for (const b of this.list) b.marked = false;
	};
	stop(): void {
		clearTimeout(this.sweep);
	}

	/** Removed a moment ago: it still shows. */
	private isLeaving(id: string, now: number): boolean {
		const at = this.removedAt.get(id);
		return at !== undefined && now - at < GLOW_MS;
	}
	private glow(block: Block, now: number): void {
		const { id, src } = block;
		const last = this.glowing.get(id);
		// The same change reported twice (two answers raced) doesn't restart its fade.
		if (last && last.src === src && now - last.at < GLOW_MS) return;
		this.glowing.set(id, { at: now, src });
		block.tint = Tint.Glow;
		// Once the glow was on screen, the fade starts from it.
		requestAnimationFrame(() => requestAnimationFrame(() => (block.tint = Tint.Fade)));
	}
}
