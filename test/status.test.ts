// What a session's status says in words (web/src/lib/sessions/status.ts).

import assert from "node:assert/strict";
import { mock, test } from "node:test";
import type { AgentInfo, Prompt } from "../src/protocol.ts";
import { everySecond } from "../web/src/lib/sessions/clock.ts";
import { elapsed, shortModel, shortPath, statusLine, workLine } from "../web/src/lib/sessions/status.ts";

const NOW = 1_000_000_000;
const info = (more: Partial<AgentInfo> = {}): AgentInfo => ({ agent: "a", pid: 1, sessionId: "s", name: "api", cwd: "/home/me/code/api", status: "idle", ...more });
const line = (more: Partial<AgentInfo>, question?: Prompt) => statusLine(info(more), question, NOW);
const question: Prompt = { id: "1", kind: "confirm", title: "Run the migration?" };

test("idle: the task, else the folder, then the context and the cost", () => {
	assert.deepEqual(line({}), { text: "…/code/api", cls: "" });
	assert.deepEqual(line({ task: "Fix the login", context: { tokens: 1, window: 2, percent: 41.6 }, cost: 1.234 }), { text: "Fix the login · 42% context · $1.23", cls: "" });
	assert.equal(line({ task: "Fix the login", context: { tokens: null, window: 2, percent: null }, cost: 0 }).text, "Fix the login");
	assert.equal(line({ task: "Fix the login", context: { tokens: 0, window: 2, percent: 0 } }).text, "Fix the login · 0% context");
});

test("working: for how long, and whether a message waits", () => {
	assert.deepEqual(line({ status: "working", since: NOW - 42_900 }), { text: "Working · 0:42", cls: "working" });
	assert.equal(line({ status: "working", since: NOW - 1000, queued: true }).text, "Working · 0:01 · message queued");
	assert.equal(line({ status: "working" }).text, "Working");
});

test("compacting goes before working, also between runs", () => {
	const compacting = { since: NOW - 5000, reason: "manual" as const };
	assert.deepEqual(line({ compacting }), { text: "Compacting context · 0:05", cls: "working" });
	assert.equal(line({ compacting, status: "working", since: NOW - 60_000, queued: true }).text, "Compacting context · 0:05 · message queued");
});

test("a session that needs you says so before anything else", () => {
	assert.deepEqual(line({ status: "working", since: NOW }, question), { text: "Needs you · Run the migration?", cls: "waiting" });
	assert.deepEqual(line({ status: "waiting" }), { text: "Needs you in the terminal", cls: "waiting" });
	assert.equal(line({ status: "waiting" }, question).text, "Needs you · Run the migration?");
});

test("the work bar says what pi does right now", () => {
	assert.equal(workLine(info({ status: "working", since: NOW - 42_000 }), "Thinking", NOW), "Thinking · 0:42");
	assert.equal(workLine(info({ status: "working", queued: true }), "Running", NOW), "Running · message queued");
	assert.equal(workLine(info({ compacting: { since: NOW - 3000, reason: "threshold" } }), "Thinking", NOW), "Compacting context · 0:03");
});

test("times, paths and model names are short", () => {
	assert.deepEqual([-5, 0, 7999, 754_000, 3_723_000].map(elapsed), ["0:00", "0:00", "0:07", "12:34", "1:02:03"]);
	assert.deepEqual(["", undefined, "/tmp", "/home/me", "/home/me/code"].map(shortPath), ["", "", "/tmp", "/home/me", "…/me/code"]);
	assert.deepEqual(["Claude Opus 4.5 (latest)", "gpt-5"].map(shortModel), ["Opus 4.5", "gpt-5"]);
});

test("everything that counts seconds does so at the same moment, until it stops", () => {
	mock.timers.enable({ apis: ["setInterval"] });
	try {
		const heard: string[] = [];
		const stopA = everySecond(() => heard.push("a"));
		mock.timers.tick(500);
		const stopB = everySecond(() => heard.push("b"));
		mock.timers.tick(500);
		assert.deepEqual(heard, ["a", "b"]);
		stopA();
		mock.timers.tick(1000);
		assert.deepEqual(heard, ["a", "b", "b"]);
		stopB();
		mock.timers.tick(2000);
		assert.equal(heard.length, 3);
		const stopC = everySecond(() => heard.push("c"));
		mock.timers.tick(1000);
		assert.equal(heard.at(-1), "c");
		stopC();
	} finally {
		mock.timers.reset();
	}
});
