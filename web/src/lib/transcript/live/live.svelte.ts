// The message pi is writing, and the same message once it is finished: its parts keep their elements, and with them
// what the reader opened or selected. Text comes many times a second, so it isn't reactive. It grows in the Stream
// (events.ts), and draw() puts what is new on the page directly, only where it grew.

import type { Item } from "../../../../../src/protocol.ts";
import { chat } from "../../shared/markdown/md.ts";
import { scrollable } from "../../shared/markdown/scrollable.ts";
import type { Stream, StreamBlock } from "../events.ts";
import type { Call, Step } from "../tools/step.svelte.ts";
import { redraw } from "./redraw.ts";

type Finished = Extract<Item, { k: "assistant" }>;
export type LivePart = LiveText | LiveThinking | LiveCall;

/** Text, as Markdown. When it grew, only what changed is drawn: what is above it, and a table that gets rows, stay. */
export class LiveText {
	readonly t = "text";
	private readonly block: StreamBlock;
	private node?: HTMLElement;
	/** How much of the text is on the page. */
	private shown = -1;

	constructor(block: StreamBlock) {
		this.block = block;
	}

	attach = (node: HTMLElement): (() => void) => {
		this.node = node;
		this.draw();
		return () => void (this.node = undefined);
	};
	draw(): void {
		const { text } = this.block;
		if (!this.node || this.shown === text.length) return;
		redraw(this.node, scrollable(chat(text)));
		this.shown = text.length;
	}
	/** Usually what is there already. */
	finish(text: string): void {
		if (text !== this.block.text) this.shown = -1;
		this.block.text = text;
		this.draw();
	}
}

/**
 * What pi thinks: while it streams, plain text that is only added to, and only while it is open. Parsing tens of KB of
 * Markdown at every tick makes the phone lag. The finished message shows it formatted.
 */
export class LiveThinking {
	readonly t = "thinking";
	/** It was open, so there is an element for the words. */
	begun = $state(false);
	/** All of it, once the message is finished. */
	final = $state.raw<string | null>(null);
	private readonly block: StreamBlock;
	private open = false;
	private words?: HTMLElement;
	private shown = 0;

	constructor(block: StreamBlock) {
		this.block = block;
	}

	/** Opening it draws what pi thought so far. */
	toggled = (open: boolean): void => {
		this.open = open;
		if (open) this.begun = true;
		this.draw();
	};
	attach = (words: HTMLElement): (() => void) => {
		this.words = words;
		this.draw();
		return () => void (this.words = undefined);
	};
	draw(): void {
		const { text } = this.block;
		if (!this.open || !this.words || this.shown === text.length) return;
		this.words.append(text.slice(this.shown));
		this.shown = text.length;
	}
	finish(text: string): void {
		this.final = text;
	}
}

/** A tool pi is about to call, with the end of its arguments. The finished message has its step. */
export class LiveCall {
	readonly t = "tool";
	readonly id: string;
	name = $state("");
	/** It has arguments. */
	begun = $state(false);
	step = $state.raw<Step | null>(null);
	/** How many documents it writes. */
	docs = 0;
	/** What the reader opened. */
	open = false;
	argsOpen = false;
	private readonly block: StreamBlock;
	private node?: HTMLElement;
	private shown = 0;

	constructor(block: StreamBlock, id: string) {
		this.block = block;
		this.id = id;
		this.draw();
	}

	attach = (node: HTMLElement): (() => void) => {
		this.node = node;
		this.draw();
		return () => void (this.node = undefined);
	};
	draw(): void {
		const { name, text } = this.block;
		this.name = name || "tool";
		this.begun = !!text;
		if (!this.node || this.shown === text.length) return;
		this.node.textContent = text.slice(-1500);
		this.shown = text.length;
	}
	finish(step: Step, docs: number): void {
		step.keepOpen(this.open, this.argsOpen);
		this.docs = docs;
		this.step = step;
	}
}

export class LiveMessage {
	readonly kind = "live";
	readonly stream: Stream;
	parts = $state.raw<readonly LivePart[]>([]);
	/** The finished message. */
	item = $state.raw<Finished | null>(null);
	/** The parts by the number of their block, which may start before an earlier one. */
	private readonly byBlock: LivePart[] = [];

	constructor(stream: Stream) {
		this.stream = stream;
		this.draw();
	}

	get key(): string {
		return this.stream.key;
	}

	/** Draws what is new. A part that just started is on the page once Svelte has updated it. */
	draw(): void {
		if (this.item) return;
		let more = false;
		for (const [i, block] of this.stream.blocks.entries()) {
			if (!block) continue;
			if (this.byBlock[i]) this.byBlock[i].draw();
			else {
				this.byBlock[i] = this.partOf(block, i);
				more = true;
			}
		}
		if (more) this.parts = this.byBlock.filter(Boolean);
	}
	/** Every block takes over the next part of its kind: blocks that stayed empty aren't in the finished message. */
	finish(item: Finished, stepOf: (call: Call) => Step): void {
		const left = [...this.parts];
		this.parts = item.blocks.map((b, i) => {
			const at = left.findIndex((p) => p.t === b.t);
			const part = at < 0 ? this.partOf({ t: b.t, text: "" }, i) : left.splice(at, 1)[0]!;
			if (b.t === "tool") (part as LiveCall).finish(stepOf(b), b.docs ?? 0);
			else (part as LiveText | LiveThinking).finish(b.text);
			return part;
		});
		this.item = item;
	}

	private partOf(block: StreamBlock, i: number): LivePart {
		if (block.t === "text") return new LiveText(block);
		return block.t === "thinking" ? new LiveThinking(block) : new LiveCall(block, `stream-${this.key}-${i}`);
	}
}
