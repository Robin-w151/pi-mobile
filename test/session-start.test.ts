// Starting pi from the phone: which session carries the request, and when the phone stops waiting
// (web/src/lib/sessions/list/start.ts).

import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentInfo } from "../src/protocol.ts";
import { sessionsOn, startPi, type StartStores, starterOn } from "../web/src/lib/sessions/list/start.ts";

/** Sessions named `<computer>/<name>`; `offline` computers can't be reached, `closing` sessions can't be asked. */
function stores(list: Record<string, { herdr?: boolean }>, { offline = [], closing = [] }: { offline?: string[]; closing?: string[] } = {}): StartStores {
	const agents = new Map(Object.entries(list).map(([agent, more]) => [agent, { agent, pid: 1, sessionId: agent, name: agent, cwd: "/work", status: "idle", ...more } as AgentInfo]));
	const machineOf = (agent: string) => agent.split("/")[0];
	const reachable = (agent: string) => !offline.includes(machineOf(agent));
	return { connection: { machineOf, reachable }, sessions: { agents, unavailable: (agent) => (closing.includes(agent) ? "This session is closing." : reachable(agent) ? "" : "offline") } };
}

test("the first session in herdr on that computer that can be asked", () => {
	const all = stores({ "laptop/a": { herdr: true }, "box/a": {}, "box/b": { herdr: true }, "box/c": { herdr: true } }, { closing: ["box/b"] });
	assert.deepEqual(sessionsOn("box", all).map((a) => a.agent), ["box/a", "box/b", "box/c"]);
	assert.deepEqual(starterOn("box", "box", all), { agent: "box/c", why: "" });
	assert.deepEqual(starterOn("laptop", "laptop", all), { agent: "laptop/a", why: "" });

	const two = stores({ "box/a": { herdr: true }, "box/b": { herdr: true }, "box/c": {} });
	assert.deepEqual([[], ["box/a"], ["box/a", "box/b"]].map((old) => starterOn("box", "box", two, new Set(old)).agent), ["box/a", "box/b", "box/a"], "one that is too old only when there is no other");
});

test("no session can be asked: an offline computer, or none in herdr", () => {
	const all = stores({ "laptop/a": {}, "box/a": { herdr: true } }, { offline: ["box"] });
	assert.deepEqual(starterOn("box", "box", all), { why: "box can't be reached right now." });
	assert.deepEqual(starterOn("laptop", "laptop", all), { why: "No pi in herdr is shared on laptop right now." });
	assert.deepEqual(starterOn(undefined, "your computer", all), { why: "No pi in herdr is shared on your computer right now." });
});

test("the phone waits from before the request, and stops when nothing was started", async () => {
	const steps: string[] = [];
	const waiting = { begin: () => steps.push("begin"), end: () => steps.push("end") };
	const ran = async (request: () => Promise<unknown>, more = {}) => {
		steps.length = 0;
		const answer = await startPi({ ...waiting, ...more }, () => (steps.push("request"), request())).catch((e) => e.message);
		return [answer, ...steps];
	};
	assert.deepEqual(await ran(async () => ({ name: "pi" })), [{ reply: { name: "pi" } }, "begin", "request"]);
	assert.deepEqual(await ran(async () => undefined), [{ reply: undefined }, "begin", "request"], "a pi that answers nothing");
	assert.deepEqual(await ran(async () => ({ trust: "/work" })), [{ trust: "/work" }, "begin", "request", "end"]);
	const fails = async () => Promise.reject(new Error("lost"));
	assert.deepEqual(await ran(fails), ["lost", "begin", "request", "end"]);
	assert.deepEqual(await ran(fails, { goesOn: () => true }), ["lost", "begin", "request"]);
});
