// The order of sessions and their questions (web/src/lib/sessions/rules.ts).

import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentInfo, Prompt } from "../src/protocol.ts";
import { byUrgency, urgency, withoutQuestion, withQuestion } from "../web/src/lib/sessions/rules.ts";

const info = (agent: string, more: Partial<AgentInfo> = {}): AgentInfo => ({ agent, pid: 1, sessionId: "s", name: agent, cwd: "/tmp", status: "idle", ...more });
const ask = (id: string): Prompt => ({ id, kind: "confirm", title: "?" });

test("sessions that need you come first, then working ones, else as they came", () => {
	const list = [info("idle"), info("works", { status: "working" }), info("waits", { status: "waiting" }), info("compacts", { compacting: { since: 0, reason: "manual" } }), info("asks", { status: "working" })];
	const questions = new Map([
		["asks", withQuestion(undefined, ask("1"))],
		["idle", withoutQuestion(undefined, "1")],
	]);
	assert.deepEqual(byUrgency(list, questions).map((a) => a.agent), ["waits", "asks", "works", "compacts", "idle"]);
	assert.equal(urgency(list[0], new Map()), 2);
});

test("a question that comes or goes gives a new Map, so what shows them updates", () => {
	const one = withQuestion(undefined, ask("1"));
	const two = withQuestion(one, ask("2"));
	assert.deepEqual([one.size, two.size], [1, 2]);
	const left = withoutQuestion(two, "1");
	assert.deepEqual([two.size, [...left.keys()]], [2, ["2"]]);
	assert.equal(withoutQuestion(undefined, "1").size, 0);
});
