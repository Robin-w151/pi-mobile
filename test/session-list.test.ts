// The session list: its order, its search, and what closing a session says and does (web/src/lib/sessions/list/).

import assert from "node:assert/strict";
import { mock, test } from "node:test";
import type { AgentInfo, Prompt } from "../src/protocol.ts";
import { awayLine } from "../web/src/lib/connection/away.ts";
import { closeSession, closeText, type CloseStores } from "../web/src/lib/sessions/list/close.ts";
import { ago, sessionGroups, sessionMatches, sessionSort } from "../web/src/lib/sessions/list/sorting.ts";
import { urgency } from "../web/src/lib/sessions/rules.ts";
import { dotState } from "../web/src/lib/sessions/status.ts";

const info = (name: string, more: Partial<AgentInfo> = {}): AgentInfo => ({ agent: name, pid: 1, sessionId: "s", name, cwd: "/Users/you/work/shop/api", status: "idle", ...more });
const NOW = 1_700_000_000_000;
const MIN = 60_000;

test("by status: who needs you, who works, who is idle, without empty groups", () => {
	const list = [info("a"), info("b", { status: "waiting" }), info("c", { compacting: { since: 0, reason: "manual" } }), info("d")];
	const names = (infos: AgentInfo[]) => sessionGroups(infos, "status", (a) => urgency(a)).map((g) => [g.name, ...g.sessions.map((a) => a.name)]);
	assert.deepEqual(names(list), [["Needs you", "b"], ["Working", "c"], ["Idle", "a", "d"]]);
	assert.deepEqual(names([list[0]]), [["Idle", "a"]]);
	assert.deepEqual(names([]), []);
});

test("by recent activity, then name; by name with numbers in order; the given list stays as it is", () => {
	const list = [info("web 10"), info("Web 9", { active: 5 }), info("api"), info("docs", { active: 9 })];
	const names = (sort: "recent" | "name") => sessionGroups(list, sort, () => 2).flatMap((g) => [g.name, ...g.sessions.map((a) => a.name)]);
	assert.deepEqual(names("recent"), ["", "docs", "Web 9", "api", "web 10"]);
	assert.deepEqual(names("name"), ["", "api", "docs", "Web 9", "web 10"]);
	assert.equal(list[0].name, "web 10");
});

test("the remembered sort, or by status", () => {
	assert.deepEqual(["recent", "name", "status", null, "size", 1].map(sessionSort), ["recent", "name", "status", "status", "status", "status"]);
});

test("a search finds every word in name, task, folder, last reply or computer", () => {
	const a = info("api", { task: "Fix the Login", last: "All tests pass" });
	for (const q of ["", "  ", "API", "login fix", "shop/api", "tests api", "shop pass"]) assert.ok(sessionMatches(a, q), q);
	for (const q of ["you", "work", "login broken", "laptop"]) assert.ok(!sessionMatches(a, q), q);
	assert.ok(sessionMatches(a, "laptop login", "laptop"));
	assert.ok(sessionMatches(info("b", { cwd: "C:\\code\\shop" }), "code/shop"));
});

test("how long ago, in short words", () => {
	const at = (min: number) => ago(NOW - min * MIN, NOW);
	assert.deepEqual([-1, 0.5, 1, 59, 60, 23 * 60 + 59, 24 * 60, 49 * 60].map(at), ["just now", "just now", "1 min ago", "59 min ago", "1 h ago", "23 h ago", "yesterday", "2 days ago"]);
});

test("a computer that can't be reached says since when", () => {
	assert.equal(awayLine({ state: "revoked", lastSeen: NOW }, NOW), "Removed this phone");
	assert.equal(awayLine({ state: "offline", lastSeen: 0 }, NOW), "Not reached yet");
	const time = awayLine({ state: "offline", lastSeen: NOW }, NOW);
	assert.match(time, /^Offline since .*\d:\d\d/);
	assert.doesNotMatch(awayLine({ state: "offline", lastSeen: NOW - 3 * 24 * 60 * MIN }, NOW), /:/);
});

test("the dot of a session that compacts between runs", () => {
	const compacting = { since: 0, reason: "manual" as const };
	assert.deepEqual([info("a"), info("a", { compacting }), info("a", { compacting, status: "waiting" })].map(dotState), ["idle", "working", "waiting"]);
});

/** Stores with one computer, "laptop", and what was asked of its sessions. */
function stores(agents: AgentInfo[], fail?: string) {
	const log: string[] = [];
	const questions = new Map<string, Map<string, Prompt>>();
	const given: CloseStores = {
		connection: {
			call: async (m, _p, agent) => {
				log.push(`${m} ${agent}`);
				if (m === fail) throw new Error("no");
			},
			machineOf: () => "m",
			machineName: () => "laptop",
			agentsOf: () => agents.map((a) => a.agent),
			device: null,
		},
		sessions: {
			agents: new Map(agents.map((a) => [a.agent, a])),
			prompts: questions,
			startClosing: (a) => void log.push(`closing ${a}`),
			stopClosing: (a) => log.push(`not closing ${a}`) > 0,
		},
		toasts: { show: (text) => void log.push(`toast ${text}`) },
	};
	return { given, log, questions, sheet: { close: () => void log.push("sheet closed") } };
}

test("closing quits pi, but the last one on a computer starts a new session", () => {
	const { connection } = stores([info("api"), info("web")]).given;
	assert.equal(closeText(info("api"), { connection }).confirm, "Close api? This quits pi on laptop.");
	assert.equal(closeText(info("api"), { connection }).short, "Quits pi on laptop");
	const herdr = closeText(info("api", { herdr: true }), { connection });
	assert.deepEqual([herdr.short, herdr.note], ["Quits pi and closes its herdr tab", "Quits pi on laptop and closes its herdr tab. The session stays on disk: /resume opens it."]);
	const last = closeText(info("api"), { connection: stores([info("api")]).given.connection });
	assert.deepEqual([last.last, last.label], [true, "Start a new session"]);
});

test("closing asks first, stops a busy session, and is sent once", async () => {
	mock.timers.enable({ apis: ["setTimeout"] });
	const asked: string[] = [];
	let yes = false;
	Object.assign(globalThis, { confirm: (text: string) => asked.push(text) > 0 && yes });
	try {
		const a = stores([info("api", { status: "working" }), info("web")]);
		assert.equal(await closeSession("api", a.given, a.sheet), false);
		assert.deepEqual([a.log, asked], [[], ["Close api? This quits pi on laptop. It's working: this stops it first."]]);
		yes = true;
		const sent = closeSession("api", a.given, a.sheet);
		assert.equal(await closeSession("api", a.given, a.sheet), false);
		assert.equal(await sent, true);
		assert.deepEqual(a.log, ["abort api", "closing api", "close api", "sheet closed", "toast Closing api…"]);

		const b = stores([info("api"), info("web")], "close");
		assert.equal(await closeSession("api", b.given, b.sheet), false);
		assert.deepEqual(b.log, ["closing api", "close api", "not closing api", "toast no"]);

		const c = stores([info("api")]);
		assert.equal(await closeSession("api", c.given, c.sheet), true);
		assert.deepEqual(c.log, ["close api", "sheet closed", "toast Starting a new session…"]);
	} finally {
		mock.timers.reset();
	}
});
