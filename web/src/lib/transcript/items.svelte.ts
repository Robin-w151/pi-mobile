// The transcript as the list of what is on the page. A finished item is never changed or drawn again: its entry stays
// the same object, which is its key in Transcript.svelte, so what the reader opened or selected in it stays too.
// Only tool steps change, in place (tools/step.svelte.ts).

import type { Block, Item } from "../../../../src/protocol.ts";
import { type Call, Step, type ToolResult } from "./tools/step.svelte.ts";

/** A part of pi's message. */
export type Part = { t: "text"; text: string } | { t: "thinking"; text: string; open: boolean } | { t: "tool"; step: Step; docs: number };
type Plain = Exclude<Item, { k: "assistant" } | { k: "tool" }>;

/** Your message, a command you ran, an extension's message or a summary. */
export interface PlainEntry {
	readonly kind: "plain";
	readonly item: Plain;
}
/** pi's message, with its tool steps. */
export interface MessageEntry {
	readonly kind: "message";
	readonly item: Extract<Item, { k: "assistant" }>;
	readonly parts: readonly Part[];
}
/** A tool step whose message isn't in the list, e.g. because older items aren't loaded. */
export interface StepEntry {
	readonly kind: "step";
	/** The ID of its element. */
	readonly id: string;
	readonly step: Step;
	readonly old: boolean;
}
/** The message pi is writing. The old scripts draw what is in it, until story 07 (docs/plans/0002-svelte-ui). */
export interface StreamEntry {
	readonly kind: "stream";
	readonly key: string;
}
export type Entry = PlainEntry | MessageEntry | StepEntry | StreamEntry;

/** The items that loaded together, and in the last one what came since. The list grows at both ends without touching the rest. */
export interface Page {
	readonly entries: readonly Entry[];
}
class LoadedPage implements Page {
	entries = $state.raw<readonly Entry[]>([]);
}

const isStreamOf = (e: Entry, key: string): boolean => e.kind === "stream" && e.key === key;
const isItem = (e: Entry, id: string): boolean => (e.kind === "message" || e.kind === "plain") && e.item.id === id;

export class ItemList {
	/** Oldest first. */
	pages = $state.raw<readonly LoadedPage[]>([]);
	private readonly steps = new Map<string, Step>();
	/** Results that came without their call. */
	private readonly loose = new Map<string, StepEntry>();
	/** The results among the items being loaded, for the steps before them. */
	private results = new Map<string, ToolResult>();
	/** Tools that run without a step in the list. */
	private readonly running = new Map<string, Call>();

	get isEmpty(): boolean {
		return this.pages.every((p) => !p.entries.length);
	}

	clear(): void {
		this.pages = [];
		this.steps.clear();
		this.loose.clear();
		this.running.clear();
	}
	reset(items: readonly Item[]): void {
		this.clear();
		this.prepend(items);
	}
	/** Adds older items before the others. */
	prepend(items: readonly Item[]): void {
		this.results = new Map(items.filter((item) => item.k === "tool").map((item) => [item.id, item]));
		const page = new LoadedPage();
		page.entries = items.map((item) => this.entryOf(item)).filter((e) => e !== undefined);
		this.results.clear();
		this.pages = [page, ...this.pages];
		this.dropPlaced();
	}
	/**
	 * Adds an item at the end, or in place of the message it finishes: `replaces` is its key, `open` says which of its
	 * thinking blocks the reader had opened.
	 */
	add(item: Item, replaces?: string, open?: readonly boolean[]): void {
		const entry = this.entryOf(item, open);
		if (!entry) return; // a result, now in its step
		if (replaces === undefined || !this.replace(replaces, entry)) this.append(entry);
		this.dropPlaced();
	}
	/** Makes room for a message pi starts to write. */
	stream(key: string): void {
		if (!this.pages.some((p) => p.entries.some((e) => isStreamOf(e, key)))) this.append({ kind: "stream", key });
	}

	/** Tools that run. Each says whether the tool has a step in the list; the old scripts draw one that hasn't. */
	start(call: Call): boolean {
		const step = this.steps.get(call.id);
		if (step) step.start();
		else this.running.set(call.id, call);
		return !!step;
	}
	say(id: string, output: string): boolean {
		const step = this.steps.get(id);
		step?.say(output);
		return !!step;
	}
	end(id: string, failed: boolean): boolean {
		const step = this.steps.get(id);
		if (step) {
			step.end(failed);
			return true;
		}
		// It ended without a message that shows it: from now on it is part of the list.
		const call = this.running.get(id);
		if (!call) return false;
		const late = this.stepOf(call);
		late.end(failed);
		this.append({ kind: "step", id: `t-${id}`, step: late, old: false });
		return false;
	}

	private append(entry: Entry): void {
		if (!this.pages.length) this.pages = [new LoadedPage()];
		const page = this.pages.at(-1)!;
		page.entries = [...page.entries, entry];
	}
	/** Puts `entry` in place of the message with this key or id, if there is one. */
	private replace(key: string, entry: Entry): boolean {
		for (const page of this.pages.toReversed()) {
			const at = page.entries.findLastIndex((e) => isStreamOf(e, key) || isItem(e, key));
			if (at < 0) continue;
			page.entries = page.entries.with(at, entry);
			return true;
		}
		return false;
	}
	/** Removes the results whose call has come since: they are in its step now. */
	private dropPlaced(): void {
		const gone = new Set<Entry>();
		for (const [id, entry] of this.loose) if (this.steps.has(id) && this.loose.delete(id)) gone.add(entry);
		if (gone.size) for (const page of this.pages) if (page.entries.some((e) => gone.has(e))) page.entries = page.entries.filter((e) => !gone.has(e));
	}

	private stepOf(call: Call): Step {
		const step = new Step(call, this.results.get(call.id) ?? this.loose.get(call.id)?.step.result);
		this.steps.set(call.id, step);
		if (this.running.delete(call.id)) step.start();
		return step;
	}
	private entryOf(item: Item, open?: readonly boolean[]): Entry | undefined {
		if (item.k === "assistant") {
			let thoughts = 0;
			const part = (b: Block): Part => {
				if (b.t === "text") return b;
				if (b.t === "thinking") return { ...b, open: !!open?.[thoughts++] };
				return { t: "tool", step: this.stepOf(b), docs: b.docs ?? 0 };
			};
			return { kind: "message", item, parts: item.blocks.map(part) };
		}
		if (item.k !== "tool") return { kind: "plain", item };
		const known = this.steps.get(item.id);
		if (known) return void (known.result !== item && known.finish(item));
		this.running.delete(item.id);
		const step = new Step({ id: item.id, name: item.name, title: "", args: "" }, item);
		const entry: StepEntry = { kind: "step", id: `i-${item.id}`, step, old: !!item.old };
		this.loose.set(item.id, entry);
		return entry;
	}
}
