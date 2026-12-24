// The order of pi's events around loading a transcript, and what pi is doing (web/src/lib/transcript/events.ts).

import assert from "node:assert/strict";
import { test } from "node:test";
import type { HubEvent } from "../src/protocol.ts";
import { afterSnapshot, answerFor, grow, route, streamOf, toolEnded, toolStarted, writing, type Stream } from "../web/src/lib/transcript/events.ts";

type Event = HubEvent extends infer E ? (E extends HubEvent ? Omit<E, "agent" | "seq"> : never) : never;
const ev = (e: Event, agent = "a"): HubEvent => ({ agent, seq: 1, ...e }) as HubEvent;
const item = (n: number) => ev({ type: "item", n, item: { k: "custom", id: `i${n}`, customType: "x", text: "", ts: 0 } });
const reset = (n?: number) => ev({ type: "reset", n });
const notice = (n: number) => ev({ type: "notice", level: "error", text: "no", n });
const prompt = (n?: number) => ev({ type: "prompt", prompt: { id: `p${n}`, kind: "confirm", title: "?" }, n });
const deferred = <T>() => {
	let resolve!: (v: T) => void;
	const promise = new Promise<T>((r) => (resolve = r));
	return { promise, resolve };
};

/** Loads and draws as the transcript store does, with a list of drawn events in place of the page. */
function screen() {
	type View = { agent: string; loading: boolean; n: number; pending: HubEvent[] };
	const s = {
		view: null as View | null,
		drawn: [] as string[],
		loads: 0,
		async load(agent: string, answer: Promise<{ n: number; items: string[] }>[]) {
			s.loads++;
			const view: View = { agent, loading: true, n: 0, pending: [] };
			s.view = view;
			const snap = await answerFor(view, () => s.view, () => answer.shift()!);
			if (!snap) return;
			view.n = snap.n;
			s.drawn = [...snap.items];
			const { apply, again } = afterSnapshot(view.pending, view.n);
			view.loading = false;
			let next: Promise<void> | undefined;
			for (const e of apply) {
				if (e.type === "reset") next = s.load(agent, answer);
				else if (e.type === "item") s.drawn.push(e.item.id);
			}
			if (next) s.view!.pending.push(...again);
			await next;
		},
		arrives(e: HubEvent) {
			const to = route(e, s.view!.agent, s.view);
			if (to === "queue") s.view!.pending.push(e);
			else if (to === "apply" && e.type === "item") s.drawn.push(e.item.id);
		},
	};
	return s;
}

test("events that arrive before the snapshot wait for it; those it contains aren't drawn again", async () => {
	const s = screen();
	const snap = deferred<{ n: number; items: string[] }>();
	const loaded = s.load("a", [snap.promise]);
	s.arrives(item(4));
	s.arrives(item(5));
	s.arrives(item(6));
	assert.deepEqual(s.drawn, []);
	snap.resolve({ n: 5, items: ["i4", "i5"] });
	await loaded;
	assert.deepEqual(s.drawn, ["i4", "i5", "i6"]);
	s.arrives(item(5)); // slower than the snapshot
	s.arrives(item(7));
	assert.deepEqual(s.drawn, ["i4", "i5", "i6", "i7"]);
});

test("a reset during loading loads again, and nothing after it is lost or drawn twice", async () => {
	const s = screen();
	const [first, second] = [deferred<{ n: number; items: string[] }>(), deferred<{ n: number; items: string[] }>()];
	const loaded = s.load("a", [first.promise, second.promise]);
	s.arrives(item(5));
	s.arrives(reset(6));
	s.arrives(item(7));
	s.arrives(item(8));
	first.resolve({ n: 4, items: ["i4"] });
	await new Promise((r) => setTimeout(r));
	assert.equal(s.loads, 2);
	assert.deepEqual(s.drawn, ["i4", "i5"], "what came after the reset waits");
	s.arrives(item(9));
	second.resolve({ n: 7, items: ["i7"] });
	await loaded;
	assert.deepEqual(s.drawn, ["i7", "i8", "i9"]);
});

test("a reset the snapshot already contains doesn't load again", () => {
	assert.deepEqual(afterSnapshot([item(3), reset(4), item(5)], 4), { session: [], apply: [item(5)], again: [] });
	assert.equal(afterSnapshot([reset(undefined), item(5)], 4).again.length, 1, "one without a count does");
});

test("a late answer for the session you left is dropped", async () => {
	const s = screen();
	const [slow, quick] = [deferred<{ n: number; items: string[] }>(), deferred<{ n: number; items: string[] }>()];
	const first = s.load("a", [slow.promise]);
	const then = s.load("b", [quick.promise]);
	quick.resolve({ n: 1, items: ["b1"] });
	await then;
	slow.resolve({ n: 9, items: ["a1"] });
	await first;
	assert.deepEqual(s.drawn, ["b1"]);
	assert.equal(s.view!.agent, "b");
});

test("events of other sessions don't reach the transcript; a notice is shown whenever it arrives", () => {
	const view = { agent: "a", loading: false, n: 5 };
	assert.equal(route(item(6), "a", null), "other");
	assert.equal(route(item(6), "b", view), "other");
	assert.equal(route(ev({ type: "tool_end", id: "t", isError: false, n: 6 }, "b"), "b", view), "other", "b is on screen, but a's transcript is still there");
	assert.equal(route(ev({ type: "tool_end", id: "t", isError: false }), "a", view), "apply", "without a count it is news");
	// No snapshot has notices: one that is older, or comes while loading, would be lost.
	assert.equal(route(notice(4), "a", view), "apply");
	assert.equal(route(notice(4), "a", { ...view, loading: true }), "apply");
});

test("a question newer than the snapshot is repeated after it, older ones and those without a count aren't", () => {
	const { session, apply } = afterSnapshot([prompt(3), prompt(undefined), prompt(6), item(7)], 5);
	assert.deepEqual(session, [prompt(6)]);
	assert.deepEqual(apply, [item(7)]);
});

test("a streaming message grows in place, and what pi writes follows its last block", () => {
	const piece = (i: number, kind: "text" | "thinking" | "tool", delta: string, name?: string, key = "s1") => ev({ type: "stream", key, i, kind, delta, name }) as Extract<HubEvent, { type: "stream" }>;
	assert.equal(writing(null), "Thinking");
	const s: Stream = { key: "s1", blocks: [] };
	assert.equal(writing(s), "Thinking");
	assert.equal(grow(s, piece(0, "thinking", "hm")), true);
	grow(s, piece(0, "thinking", "m"));
	assert.equal(s.blocks[0].text, "hmm");
	assert.equal(writing(s), "Thinking");
	grow(s, piece(1, "tool", "{", "bash"));
	assert.equal(writing(s), "Running");
	grow(s, piece(3, "text", "Done."));
	assert.deepEqual([s.blocks.length, writing(s)], [4, "Writing"], "a block may start before an earlier one");
	const before = structuredClone(s);
	assert.equal(grow(s, piece(1, "text", "New", undefined, "s2")), false, "a piece of another message, e.g. from before a reset");
	assert.equal(grow(null, piece(0, "text", "New")), false);
	assert.deepEqual(s, before);
	assert.deepEqual(streamOf({ id: "s3", blocks: [{ t: "text", text: "a" }, { t: "tool", id: "t", name: "read", title: "", args: "{}" }] }), {
		key: "s3",
		blocks: [
			{ t: "text", text: "a" },
			{ t: "tool", text: "{}", name: "read" },
		],
	});
});

test("running tools: in the order they started, each once", () => {
	let r = toolStarted([], "1", "read");
	r = toolStarted(r, "2", "bash");
	assert.deepEqual(r.map((t) => t.id), ["1", "2"]);
	assert.equal(toolEnded(r, "9"), r, "nothing changed");
	assert.deepEqual(toolEnded(r, "1").map((t) => t.name), ["bash"]);
	assert.equal(toolStarted(r, "2", "bash").length, 2);
});
