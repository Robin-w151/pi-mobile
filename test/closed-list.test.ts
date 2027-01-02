// The closed sessions of a computer, as Resume shows and searches them (web/src/lib/sessions/list/closed.ts).

import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentInfo, ClosedSession } from "../src/protocol.ts";
import { canAskAgain, canResume, closedError, closedMatches, closedName, closedSub, updateToResume } from "../web/src/lib/sessions/list/closed.ts";
import { computersFor } from "../web/src/lib/sessions/list/start.ts";

const NOW = 1_700_000_000_000;
const closed = (more: Partial<ClosedSession> = {}): ClosedSession => ({ id: "s1", cwd: "/Users/you/work/shop/api", active: NOW - 26 * 3_600_000, messages: 4, ...more });

test("a row has the name or the folder's, when it was active, and the first prompt or the folder", () => {
	assert.equal(closedName(closed({ name: "Rounding" })), "Rounding");
	assert.deepEqual([closed(), closed({ cwd: "C:\\code\\shop" }), closed({ cwd: "/" })].map(closedName), ["api", "shop", "/"]);
	assert.equal(closedSub(closed({ name: "Rounding", task: "Fix the rounding in the report" }), NOW), "yesterday · Fix the rounding in the report");
	assert.equal(closedSub(closed({ name: "Rounding" }), NOW), "yesterday · …/shop/api");
});

test("a search finds every word in name, first prompt or folder", () => {
	const s = closed({ name: "Rounding", task: "Fix the Report" });
	for (const q of ["", "  ", "ROUND", "report rounding", "shop/api", "fix shop"]) assert.ok(closedMatches(s, q), q);
	for (const q of ["you", "work", "report broken"]) assert.ok(!closedMatches(s, q), q);
	assert.ok(closedMatches(closed(), "api"));
});

test("only a computer whose hub knows it lists closed sessions", () => {
	const connection = { features: new Map([["new", new Set(["redo", "resume"])], ["old", new Set(["redo"])]]) };
	assert.deepEqual(["new", "old", "other", undefined].map((id) => canResume(connection, id)), [true, false, false, false]);
	assert.equal(updateToResume("laptop"), "Update Pilark on laptop to resume its sessions here.");
});

test("an error in words, and whether to try again", () => {
	const old = "unknown request closedSessions";
	assert.deepEqual([closedError(old, "laptop"), canAskAgain(old)], ["Restart pi on laptop to resume its sessions here.", false]);
	assert.equal(closedError("unknown request resume", "laptop"), "Restart pi on laptop to resume its sessions here.");
	const passing = "can't tell which sessions are open; try again";
	assert.deepEqual([closedError(passing, "laptop"), canAskAgain(passing)], ["Can't tell which sessions are open; try again.", true]);
});

test("the computers to choose from have a pi in herdr; the chosen one stays without", () => {
	const agents = new Map(
		[["laptop/a", true], ["laptop/b", true], ["box/a", false], ["pi/a", true]].map(([agent, herdr]) => [agent as string, { agent, pid: 1, sessionId: agent, name: agent, cwd: "/work", status: "idle", herdr } as AgentInfo]),
	);
	const names: Record<string, { name: string }> = { laptop: { name: "MacBook" }, box: { name: "box" }, pi: { name: "" } };
	const stores = {
		connection: { machineOf: (agent: string) => agent.split("/")[0], reachable: () => true, get: (id: string) => names[id] },
		sessions: { agents, unavailable: () => "" },
	};
	assert.deepEqual(computersFor("laptop", stores), [["laptop", "MacBook"], ["pi", "Computer"]]);
	assert.deepEqual(computersFor("box", stores).map(([id]) => id), ["laptop", "box", "pi"]);
});
