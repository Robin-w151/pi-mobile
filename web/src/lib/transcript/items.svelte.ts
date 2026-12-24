// The transcript as the list of what is on the page. A finished item is never changed or drawn again: its entry stays
// the same object, which is its key in Transcript.svelte, so what the reader opened or selected in it stays too.
// Only tool steps change, in place (tools/step.svelte.ts), and the message pi is writing, which stays the same entry when
// it is finished (live/live.svelte.ts).

import type { Block, Item } from "../../../../src/protocol.ts";
import type { Stream } from "./events.ts";
import { LiveMessage } from "./live/live.svelte.ts";
import { type Call, Step, type ToolResult } from "./tools/step.svelte.ts";

/** A part of pi's message. */
export type Part = { t: "text"; text: string } | { t: "thinking"; text: string } | { t: "tool"; step: Step; docs: number };
type Plain = Exclude<Item, { k: "assistant" } | { k: "tool" }>;

/** Your message, a command you ran, an extension's message or a summary. */
export interface PlainEntry {
	readonly kind: "plain";
	readonly item: Plain;
}
/** pi's message, with its tool steps, finished when it loaded. */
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
export type Entry = PlainEntry | MessageEntry | StepEntry | LiveMessage;

/** The items that loaded together, and in the last one what came since. The list grows at both ends without touching the rest. */
export interface Page {
	readonly entries: readonly Entry[];
}
class LoadedPage implements Page {
	entries = $state.raw<readonly Entry[]>([]);
}

const isLive = (e: Entry, key: string): e is LiveMessage => e.kind === "live" && !e.item && e.key === key;
const isItem = (e: Entry, id: string): boolean => e.kind !== "step" && e.item?.id === id;

export class ItemList {
	/** Oldest first. */
	pages = $state.raw<readonly LoadedPage[]>([]);
	/** Tools that run without a step in the list, e.g. because their message isn't loaded. */
	stepless = $state.raw<readonly Step[]>([]);
	private readonly steps = new Map<string, Step>();
	/** Results that came without their call. */
	private readonly loose = new Map<string, StepEntry>();
	/** The results among the items being loaded, for the steps before them. */
	private results = new Map<string, ToolResult>();

	get isEmpty(): boolean {
		return this.pages.every((p) => !p.entries.length);
	}

	clear(): void {
		this.pages = [];
		this.steps.clear();
		this.loose.clear();
		this.stepless = [];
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
	/** Adds an item at the end, or finishes the message pi was writing: `replaces` is its key. */
	add(item: Item, replaces?: string): void {
		const live = replaces === undefined ? undefined : this.pages.at(-1)?.entries.find((e): e is LiveMessage => isLive(e, replaces));
		if (item.k === "assistant" && live) live.finish(item, (call) => this.stepOf(call));
		else {
			const entry = this.entryOf(item);
			if (!entry) return; // a result, now in its step
			if (replaces === undefined || !this.replace((e) => isItem(e, replaces), entry)) this.append(entry);
		}
		this.dropPlaced();
	}
	/** Adds a message pi writes. */
	stream(stream: Stream): LiveMessage {
		const message = new LiveMessage(stream);
		if (!this.replace((e) => isLive(e, stream.key), message)) this.append(message);
		return message;
	}

	/** A tool runs, says something (all of its output so far), and ends. */
	start(call: Call): void {
		const step = this.running(call.id);
		if (step) return step.start();
		const alone = new Step(call);
		alone.start();
		this.stepless = [...this.stepless, alone];
	}
	say(id: string, output: string): void {
		this.running(id)?.say(output);
	}
	end(id: string, failed: boolean): void {
		const step = this.running(id);
		if (!step) return;
		step.end(failed);
		// It ended without a message that shows it: from now on it is part of the list.
		if (!this.takeStepless(id)) return;
		this.steps.set(id, step);
		this.append({ kind: "step", id: `t-${id}`, step, old: false });
	}
	private running(id: string): Step | undefined {
		return this.steps.get(id) ?? this.stepless.find((s) => s.id === id);
	}
	private takeStepless(id: string): Step | undefined {
		const step = this.stepless.find((s) => s.id === id);
		if (step) this.stepless = this.stepless.filter((s) => s !== step);
		return step;
	}

	private append(entry: Entry): void {
		if (!this.pages.length) this.pages = [new LoadedPage()];
		const page = this.pages.at(-1)!;
		page.entries = [...page.entries, entry];
	}
	/** Puts `entry` in place of the last one that `is` it, if there is one. */
	private replace(is: (e: Entry) => boolean, entry: Entry): boolean {
		for (const page of this.pages.toReversed()) {
			const at = page.entries.findLastIndex(is);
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
		const alone = this.takeStepless(call.id);
		if (alone) step.takeOver(alone);
		return step;
	}
	private entryOf(item: Item): Entry | undefined {
		if (item.k === "assistant") {
			const part = (b: Block): Part => (b.t === "tool" ? { t: "tool", step: this.stepOf(b), docs: b.docs ?? 0 } : b);
			return { kind: "message", item, parts: item.blocks.map(part) };
		}
		if (item.k !== "tool") return { kind: "plain", item };
		const known = this.steps.get(item.id);
		if (known) return void (known.result !== item && known.finish(item));
		const alone = this.takeStepless(item.id);
		const step = alone ?? new Step({ id: item.id, name: item.name, title: "", args: "" }, item);
		alone?.finish(item);
		const entry: StepEntry = { kind: "step", id: `i-${item.id}`, step, old: !!item.old };
		this.loose.set(item.id, entry);
		return entry;
	}
}
