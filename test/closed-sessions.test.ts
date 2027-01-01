import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test, type TestContext } from "node:test";
import { SessionManager } from "@earendil-works/pi-coding-agent";
import { CLOSED_MAX, closedSessions, customSessionDir, openSessions, storedSession } from "../src/closed-sessions.ts";
import { withAttachedFiles } from "../src/protocol.ts";
import { writeSession } from "./session-files.ts";

const root = mkdtempSync(join(tmpdir(), "pilark-closed-"));
const was = process.env.PI_CODING_AGENT_DIR;
process.env.PI_CODING_AGENT_DIR = join(root, "agent");
after(() => {
	if (was === undefined) delete process.env.PI_CODING_AGENT_DIR;
	else process.env.PI_CODING_AGENT_DIR = was;
	rmSync(root, { recursive: true, force: true });
});
const sessions = join(root, "agent", "sessions");
const project = join(sessions, "--work--");
beforeEach(() => rmSync(sessions, { recursive: true, force: true }));

const T = Date.parse("2026-12-01T10:00:00Z");
const none = new Map<string, string>();
const ids = (r: { sessions: { id: string }[] }) => r.sessions.map((s) => s.id);

/** Counts pi's readings, and how many files each had read when it last said so. */
function watchReading(t: TestContext) {
	const listAll = SessionManager.listAll as (...args: any[]) => Promise<any>;
	const loaded: number[] = [];
	t.mock.method(SessionManager, "listAll", (progress: any, signal: any) => {
		const i = loaded.push(0) - 1;
		return listAll.call(SessionManager, (n: number, ...rest: any[]) => {
			if (!signal.aborted) loaded[i] = n;
			progress(n, ...rest);
		}, signal);
	});
	return loaded;
}

test("closed sessions: the latest first, without the open one, with name, first prompt and folder", async () => {
	writeSession(project, { id: "old", cwd: root, at: T, prompts: ["fix the bug\nand more", "thanks"] });
	writeSession(join(sessions, "--other--"), { id: "new", cwd: join(root, "gone"), at: T + 2, name: "Bug hunt", prompts: [`x${"y".repeat(200)}`] });
	const path = writeSession(project, { id: "open", cwd: root, at: T + 1 });
	const answer = await closedSessions(new Map([["open", "agent"]]));
	assert.deepEqual(answer, {
		sessions: [
			{ id: "new", name: "Bug hunt", task: `x${"y".repeat(99)}`, cwd: join(root, "gone"), active: T + 2, messages: 2, missing: true },
			{ id: "old", task: "fix the bug", cwd: root, active: T, messages: 4 },
		],
	});
	assert.doesNotMatch(JSON.stringify(answer), /jsonl/, "no path leaves the computer");
	assert.equal(storedSession("open")?.path, path, "the computer knows it, also of an open session");
	assert.equal(storedSession(path), undefined);
});

test("closed sessions: a first prompt with files goes by its words, only files by the first one's name, no text by nothing", async () => {
	const inbox = ["a", "b"].map((n) => `/x/pilark/inbox/1-abcd-${n}.txt`);
	const image = { type: "image", data: "AA==", mimeType: "image/png" };
	writeSession(project, { id: "words", cwd: root, at: T + 3, prompts: [[{ type: "text", text: withAttachedFiles(inbox, "read these") }, image]] });
	writeSession(project, { id: "files", cwd: root, at: T + 2, prompts: [withAttachedFiles(inbox, "")] });
	writeSession(project, { id: "images", cwd: root, at: T + 1, prompts: [[image]] });
	const { sessions: list } = await closedSessions(none);
	assert.deepEqual(list.map((s) => [s.id, s.task]), [["words", "read these"], ["files", "a.txt"], ["images", undefined]]);
	assert.equal("task" in list[2], false);
});

test("closed sessions: broken files, empty sessions and ones without a folder are left out", async () => {
	writeSession(project, { id: "fine", cwd: root, at: T });
	writeSession(project, { id: "empty", cwd: root, at: T + 1, prompts: [] });
	writeSession(project, { id: "no-folder", at: T + 2 });
	writeFileSync(join(project, "broken.jsonl"), "{not json\n");
	writeFileSync(join(project, "nothing.jsonl"), "");
	mkdirSync(join(project, "folder.jsonl"));
	assert.deepEqual(ids(await closedSessions(none)), ["fine"]);
});

test("closed sessions: no sessions folder is an empty list", async () => {
	assert.deepEqual(await closedSessions(none), { sessions: [] });
});

test("closed sessions: the 100 latest of many, and more", async (t) => {
	for (let i = 0; i < 150; i++) writeSession(project, { id: `s${i}`, cwd: root, at: T + i * 1000 });
	const latest = Array.from({ length: CLOSED_MAX }, (_, i) => `s${149 - i}`);
	const all = await closedSessions(none);
	assert.deepEqual([ids(all), all.more], [latest, true]);
	const open = new Map(Array.from({ length: 50 }, (_, i) => [`s${i}`, "agent"]));
	const exact = await closedSessions(open);
	assert.deepEqual([ids(exact), exact.more], [latest, undefined], "exactly 100 are all there are");

	for (let i = 150; i < 450; i++) writeSession(project, { id: `s${i}`, cwd: root, at: T + i * 1000 });
	const loaded = watchReading(t);
	const many = await closedSessions(new Map([["s449", "agent"]]));
	assert.deepEqual([ids(many)[0], ids(many).at(-1), many.sessions.length, many.more], ["s448", "s349", 100, true]);
	assert.deepEqual(loaded.map((n) => n < 450), [true], "pi stops before the oldest files");
});

test("closed sessions: files that changed without a message don't hide later sessions", async () => {
	for (let i = 0; i < 130; i++) writeSession(project, { id: `touched${i}`, cwd: root, at: T + i, changed: T + 1e9 });
	for (let i = 0; i < 120; i++) writeSession(project, { id: `later${i}`, cwd: root, at: T + 1e6 + i });
	assert.deepEqual(ids(await closedSessions(none)), Array.from({ length: CLOSED_MAX }, (_, i) => `later${119 - i}`));
});

test("closed sessions: a custom session folder beside the default one, each session once", async () => {
	const custom = join(root, "custom");
	writeSession(project, { id: "default", cwd: root, at: T + 1 });
	writeSession(project, { id: "both", cwd: root, at: T });
	writeSession(custom, { id: "both", cwd: root, at: T + 3 });
	writeSession(custom, { id: "custom", cwd: root, at: T + 2 });
	assert.deepEqual(ids(await closedSessions(none, custom)), ["both", "custom", "default"]);
	assert.deepEqual(ids(await closedSessions(none)), ["default", "both"]);
	assert.deepEqual(ids(await closedSessions(none, join(root, "nowhere"))), ["default", "both"]);

	assert.equal(customSessionDir(SessionManager.create(root, custom)), custom);
	assert.equal(customSessionDir(SessionManager.create(root)), undefined);
	assert.equal(customSessionDir(SessionManager.inMemory(root)), undefined);
	assert.equal(customSessionDir({ getSessionDir: () => custom }), undefined, "a pi that can't say");
});

test("closed sessions: two requests at once read the files once, unless a session closed in between", async (t) => {
	writeSession(project, { id: "a", cwd: root, at: T });
	writeSession(project, { id: "b", cwd: root, at: T + 1 });
	const loaded = watchReading(t);
	const open = new Map([["a", "agent"]]);
	const [one, two] = await Promise.all([closedSessions(open), closedSessions(new Map(open))]);
	assert.deepEqual([ids(one), ids(two), loaded.length], [["b"], ["b"], 1]);
	const [before, now] = await Promise.all([closedSessions(open), closedSessions(none)]);
	assert.deepEqual([ids(before), ids(now), loaded.length], [["b"], ["b", "a"], 3]);
});

test("which sessions are open: the hub's answer, an older hub's status, or an error", async () => {
	const hub = (answers: Record<string, unknown>) => async (m: string): Promise<any> => {
		if (!(m in answers)) throw new Error(`unknown hub request ${m}`);
		return answers[m];
	};
	const status = { agents: [{ agent: "A", sessionId: "s1" }] };
	assert.deepEqual([...(await openSessions(hub({ agents: { agents: ["A"], sessions: { s1: "A" } } })))], [["s1", "A"]]);
	assert.deepEqual([...(await openSessions(hub({ agents: { agents: ["A"] }, status })))], [["s1", "A"]], "no `sessions`");
	assert.deepEqual([...(await openSessions(hub({ status })))], [["s1", "A"]], "no `agents`");
	await assert.rejects(openSessions(hub({ agents: { agents: ["A"] } })), /can't tell which sessions are open/);
	await assert.rejects(openSessions(hub({ agents: { agents: ["A"] }, status: {} })), /can't tell which sessions are open/);
});
