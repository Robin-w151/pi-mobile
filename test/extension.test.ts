// Drives the extension through a fake pi host and a test phone speaking the real protocol.

import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { freePort, Phone, until } from "./phone.ts";
import { writeSession } from "./session-files.ts";

const dir = mkdtempSync(join(tmpdir(), "remote-ext-"));
process.env.PI_CODING_AGENT_DIR = dir;
const { default: remoteControl } = await import("../src/index.ts");
const { processHub } = await import("../src/link.ts");
const { APP_MISSING } = await import("../src/hub.ts");
const { linkSecret, stateDir } = await import("../src/store.ts");
const { withAttachedFiles } = await import("../src/protocol.ts");
const { HubLink } = await import("../src/link.ts");
const { resumeTiming } = await import("../src/resume.ts");

type Handler = (event: any, ctx: any) => Promise<any> | any;

function host() {
	const handlers = new Map<string, Handler[]>();
	const sent: any[] = [];
	const statuses: (string | undefined)[] = [];
	const notes: string[] = [];
	const localDialogs: { title: string; resolve: (v: any) => void; aborted: boolean }[] = [];
	let idle = true;
	let thinking = "medium";
	let sessionName: string | undefined;
	let tools: any[] = [];
	let active: string[] = [];
	const commands = new Map<string, any>();
	// What pi.getCommands() lists besides /review (invocation names, as pi resolves duplicates).
	let listed: any[] = [];
	const branch: any[] = [
		{ type: "message", id: "e1", timestamp: "2026-10-09T10:00:00Z", message: { role: "user", content: "fix the bug", timestamp: 1 } },
		{
			type: "message",
			id: "e2",
			timestamp: "2026-10-09T10:00:01Z",
			message: { role: "assistant", content: [{ type: "text", text: "Done." }], usage: { cost: { total: 0.25 } }, stopReason: "stop", timestamp: 2 },
		},
	];
	const model = { provider: "anthropic", id: "opus", name: "Opus", reasoning: true };
	// A terminal dialog that stays open until resolved, or dismissed through its signal.
	const dialog = (title: string, dismissed: unknown, opts?: { signal?: AbortSignal }) =>
		new Promise((resolve) => {
			const d = { title, resolve, aborted: false };
			localDialogs.push(d);
			opts?.signal?.addEventListener("abort", () => {
				d.aborted = true;
				resolve(dismissed);
			});
		});
	const ui: any = {
		notify: (m: string) => notes.push(m),
		setStatus: (_k: string, v?: string) => statuses.push(v),
		onTerminalInput: () => () => {},
		theme: { fg: (_c: string, t: string) => t, bold: (t: string) => t },
		custom: async () => undefined,
		confirm: (title: string, _m: string, opts: any) => dialog(title, false, opts),
		select: (title: string, _o: string[], opts: any) => dialog(title, undefined, opts),
		input: (title: string, _p: string, opts: any) => dialog(title, undefined, opts),
	};
	const ctx: any = {
		hasUI: true,
		mode: "tui",
		cwd: "/work/project",
		ui,
		model,
		scopedModels: [],
		modelRegistry: {
			find: (p: string, id: string) => (p === "anthropic" && id === "sonnet" ? { provider: p, id, name: "Sonnet" } : undefined),
			getAvailable: () => [model],
		},
		sessionManager: { getBranch: () => branch, getEntries: () => branch, getSessionId: () => "sess-1" },
		isIdle: () => idle,
		hasPendingMessages: () => false,
		getContextUsage: () => ({ tokens: 1000, contextWindow: 200000, percent: 0.5 }),
		abort: () => sent.push({ abort: true }),
		compact: (o: any) => sent.push({ compact: o ?? {} }),
	};
	const pi: any = {
		on: (name: string, fn: Handler) => handlers.set(name, [...(handlers.get(name) ?? []), fn]),
		registerFlag: () => {},
		getFlag: (n: string) => n === "remote",
		registerCommand: (name: string, c: any) => commands.set(name, c),
		registerShortcut: () => {},
		getSessionName: () => sessionName,
		setSessionName: (n: string) => {
			sessionName = n;
			void fire("session_info_changed", { name: n || undefined });
		},
		events: { emit: () => {} },
		getThinkingLevel: () => thinking,
		setThinkingLevel: (l: string) => {
			thinking = l;
		},
		setModel: async (m: any) => sent.push({ model: m.id }) > 0,
		getCommands: () => [{ name: "review", description: "Review code", source: "extension" }, ...listed],
		getAllTools: () => tools,
		getActiveTools: () => [...active],
		setActiveTools: (names: string[]) => (active = names.filter((n) => tools.some((t) => t.name === n))),
		appendEntry: (customType: string, data: any) => branch.push({ type: "custom", id: `c${branch.length}`, customType, data }),
		sendUserMessage: (content: any, options: any) => sent.push({ content, options }),
	};
	remoteControl(pi);
	const fire = async (name: string, event: any = {}) => {
		const results: any[] = [];
		for (const fn of handlers.get(name) ?? []) results.push(await fn({ type: name, ...event }, ctx));
		return results;
	};
	return {
		fire,
		ctx,
		sent,
		branch,
		statuses,
		notes,
		localDialogs,
		commands,
		thinking: () => thinking,
		setIdle: (v: boolean) => (idle = v),
		setName: (n: string | undefined) => (sessionName = n),
		list: (l: any[]) => (listed = l),
		/** Registered as pi does: `direct` tools become active. */
		register: (...l: any[]) => {
			tools = [...tools, ...l];
			active = [...active, ...l.filter((t) => t.exposure === "direct").map((t) => t.name)];
		},
		unregister: () => ((tools = []), (active = [])),
		active: () => active,
		setActive: (...names: string[]) => (active = names),
	};
}

let h: ReturnType<typeof host>;
let phone: Phone;
let agent = "";

before(async () => {
	const port = await freePort();
	writeFileSync(join(stateDir(), "config.json"), JSON.stringify({ port }));
	// The extension looks for herdr's pane when it loads; only the rename test has a herdr that answers.
	const env = { ...process.env };
	Object.assign(process.env, { HERDR_ENV: "1", HERDR_SOCKET_PATH: "/none.sock", HERDR_PANE_ID: "w1:p1" });
	h = host();
	for (const k of ["HERDR_ENV", "HERDR_SOCKET_PATH", "HERDR_PANE_ID"]) {
		if (env[k] === undefined) delete process.env[k];
		else process.env[k] = env[k];
	}
	await h.fire("session_start", { reason: "startup" });
	await until(() => !!processHub() && h.statuses.at(-1) === "/remote");
	phone = new Phone();
	await phone.pair(processHub()!.createPairing().links[0].url);
	agent = (await phone.rpc("hub")).agents[0].agent;
	await phone.stream(undefined, agent);
	await until(() => h.statuses.at(-1) === "/remote · test phone");
});

after(async () => {
	// Shutting down drops the phone's drafts (their model calls and timers end with the session).
	const { PhoneDrafts } = await import("../packages/pi-speech/src/phone-drafts.ts");
	const open = phone ? await call("draftStart").catch(() => undefined) : undefined;
	const dispose = PhoneDrafts.prototype.dispose;
	const left: number[] = [];
	PhoneDrafts.prototype.dispose = function (this: InstanceType<typeof PhoneDrafts>) {
		dispose.call(this);
		left.push(this.size);
	};
	phone?.close();
	try {
		await h?.fire("session_shutdown", { reason: "quit" });
	} finally {
		PhoneDrafts.prototype.dispose = dispose;
	}
	if (open) assert.deepEqual(left, [0], "session_shutdown disposes the phone's drafts");
	assert.equal(processHub(), undefined, "quitting pi closes the hub it hosts");
	rmSync(dir, { recursive: true, force: true });
});

const call = (m: string, p: unknown = {}) => phone.rpc("agent", { agent, m, p });

test("the phone sees the session and its transcript", async () => {
	const hub = await phone.rpc("hub");
	assert.equal(hub.agents.length, 1);
	assert.equal(hub.agents[0].name, "project", "named after the project folder");
	assert.equal(hub.agents[0].task, "fix the bug");
	assert.equal(hub.agents[0].cost, 0.25);
	assert.equal(hub.agents[0].active, 2, "last active: the newest message's time");
	// A newer message moves it on; a session with no messages counts from its start.
	const saved = h.branch.splice(0);
	try {
		assert.equal((await call("snapshot")).info.active, undefined, "no messages, and no start known");
		h.ctx.sessionManager.getHeader = () => ({ type: "session", id: "sess-1", timestamp: "2026-10-09T10:00:00Z", cwd: "/work/project" });
		assert.equal((await call("snapshot")).info.active, Date.parse("2026-10-09T10:00:00Z"), "no messages: when the session started");
		h.branch.push({ type: "message", id: "e0", timestamp: "2026-10-09T10:01:00Z", message: { role: "user", content: "first" } });
		assert.equal((await call("snapshot")).info.active, Date.parse("2026-10-09T10:01:00Z"), "then its newest message's time, also when it is resumed later");
		h.branch.splice(0, h.branch.length, ...saved);
		assert.equal((await call("snapshot")).info.active, Date.parse("2026-10-09T10:00:00Z"), "a fork: its own start, not the older messages it copied");
		h.branch.splice(0);
		delete h.ctx.sessionManager.getHeader;
		h.branch.push(...saved, { type: "message", id: "e3", timestamp: "2026-10-09T10:05:00Z", message: { role: "user", content: "and the docs", timestamp: 5 } });
		assert.equal((await call("snapshot")).info.active, 5, "the newest message's time");
		h.branch.splice(2);
		h.branch.push({ type: "message", id: "e4", timestamp: "2026-10-09T10:06:00Z", message: { role: "user", content: "no time of its own" } });
		assert.equal((await call("snapshot")).info.active, Date.parse("2026-10-09T10:06:00Z"), "else the entry's time");
	} finally {
		delete h.ctx.sessionManager.getHeader;
		h.branch.splice(0, h.branch.length, ...saved);
	}
	const snap = await call("snapshot");
	assert.deepEqual(
		snap.items.map((i: any) => [i.k, i.id]),
		[
			["user", "e1"],
			["assistant", "e2"],
		],
	);
	assert.equal(snap.info.model.id, "opus");
	assert.equal(typeof snap.n, "number");
});

test("prompts from the phone reach pi, steering or queueing while it works", async () => {
	await call("send", { text: "add tests" });
	assert.deepEqual(h.sent.at(-1), { content: "add tests", options: { expandPromptTemplates: true } });
	assert.match(h.notes.at(-1)!, /From test phone: add tests/);

	h.setIdle(false);
	await call("send", {
		text: "also docs",
		mode: "followUp",
		images: [
			{ data: "AAAA", mimeType: "image/png" },
			{ data: "x", mimeType: "text/html" },
		],
	});
	assert.deepEqual(h.sent.at(-1), {
		content: [
			{ type: "text", text: "also docs" },
			{ type: "image", data: "AAAA", mimeType: "image/png" },
		],
		options: { deliverAs: "followUp", expandPromptTemplates: true },
	});
	await call("send", { text: "wait, stop editing that file" });
	assert.equal(h.sent.at(-1).options.deliverAs, "steer");
	await call("send", { text: "/compact keep the API notes" });
	assert.deepEqual(h.sent.at(-1), { compact: { customInstructions: "keep the API notes" } });
	await call("abort");
	assert.deepEqual(h.sent.at(-1), { abort: true });
	h.setIdle(true);
	await assert.rejects(call("send", { text: "  " }), /empty/);
});

test("files from the phone are saved for pi to read, and the message points at them", async () => {
	const pdf = Buffer.from("%PDF-1.4 hello");
	await call("send", { text: "summarize this", files: [{ name: "../../My report.pdf", mimeType: "application/pdf", data: pdf.toString("base64") }] });
	const text: string = h.sent.at(-1).content;
	// The message first, then the files, so a slash command or prompt template still starts the text.
	const m = /^summarize this\n\n\[attached file: (.+)\]$/.exec(text);
	assert.ok(m, text);
	const path = m[1];
	assert.equal(path.startsWith(join(stateDir(), "inbox")), true);
	assert.match(path, /\/\d+-[A-Za-z0-9_-]{4}-My_report\.pdf$/);
	assert.deepEqual(readFileSync(path), pdf);
	assert.equal(statSync(path).mode & 0o777, 0o600);

	// The same name in the same moment gets its own file.
	const twice = { name: "same.txt", mimeType: "text/plain", data: "aGk=" };
	await call("send", { text: "two", files: [twice, twice] });
	const paths = [...h.sent.at(-1).content.matchAll(/\[attached file: (.+)\]/g)].map((x: RegExpMatchArray) => x[1]);
	assert.equal(new Set(paths).size, 2);

	await call("send", { text: "/skill:markitdown convert it", files: [{ name: "r.pdf", mimeType: "application/pdf", data: "YQ==" }] });
	assert.match(h.sent.at(-1).content, /^\/skill:markitdown convert it\n\n\[attached file: .+-r\.pdf\]$/);
	assert.equal(h.sent.at(-1).options.expandPromptTemplates, true);

	// A file alone is a message; with images, pi gets the file lines in the text part.
	await call("send", { text: "", files: [{ name: "notes.txt", mimeType: "text/plain", data: "aGk=" }] });
	const only: string = h.sent.at(-1).content;
	assert.match(only, /^\[attached file: .+-notes\.txt\]$/);
	await call("send", { text: "both", images: [{ data: "AAAA", mimeType: "image/png" }], files: [{ name: "a.csv", mimeType: "text/csv", data: "YQ==" }] });
	assert.match(h.sent.at(-1).content[0].text, /^both\n\n\[attached file: .+-a\.csv\]$/);
	assert.equal(h.sent.at(-1).content[1].type, "image");

	// The session's task line is the message's words, or the file's name when it is only a file; never the path.
	const first = h.branch[0].message.content;
	try {
		h.branch[0].message.content = text;
		assert.equal((await call("snapshot")).info.task, "summarize this");
		h.branch[0].message.content = only;
		assert.equal((await call("snapshot")).info.task, "notes.txt");
	} finally {
		h.branch[0].message.content = first;
	}

	await assert.rejects(call("send", { text: "x", files: [{ name: "a", data: 42 }] }), /base64/);
	await assert.rejects(call("send", { text: "x", files: [{ name: "a", data: "not base64!" }] }), /base64/);
	const big = Buffer.alloc(10 * 1024 * 1024 + 1).toString("base64");
	await assert.rejects(call("send", { text: "x", files: [{ name: "big.bin", data: big }] }), /too large/);
	const ten = Buffer.alloc(10 * 1024 * 1024).toString("base64");
	const tenFile = { name: "ten.bin", mimeType: "application/octet-stream", data: ten };
	await assert.rejects(call("send", { text: "x", files: [tenFile, tenFile, { ...tenFile, data: "YQ==" }] }), /too large together/);
});

test("a rename on the phone reaches herdr's tab and agent", async () => {
	const names: Record<string, unknown> = {};
	const socket = join(stateDir(), "names.sock");
	const herdr = createServer((s) =>
		s.on("data", (d) => {
			const { id, method, params } = JSON.parse(String(d));
			if (method.endsWith(".rename")) names[method] = params;
			const pane = { pane_id: "w1:p1", tab_id: "w1:t1", workspace_id: "w1" };
			s.write(`${JSON.stringify({ id, result: { pane, panes: [pane], tab: { label: "project" }, agent: {} } })}\n`);
		}),
	);
	await new Promise<void>((r) => herdr.listen(socket, r));
	const was = process.env.HERDR_SOCKET_PATH;
	process.env.HERDR_SOCKET_PATH = socket;
	try {
		await call("rename", { name: "Bug hunt" });
		await until(() => Object.keys(names).length === 2);
		assert.deepEqual(names, {
			"tab.rename": { tab_id: "w1:t1", label: "Bug hunt" },
			"agent.rename": { target: "w1:p1", name: "bug-hunt" },
		});
	} finally {
		if (was === undefined) delete process.env.HERDR_SOCKET_PATH;
		else process.env.HERDR_SOCKET_PATH = was;
		herdr.close();
		h.setName(undefined);
	}
});

/** Session files in pi's default folder, as the closed sessions' tests need them; the phone's pi has "sess-1" open. */
function sessionFiles(...ids: string[]) {
	const sessions = join(dir, "sessions");
	for (const [i, id] of ids.entries()) writeSession(join(sessions, "--work--"), { id, cwd: dir, at: Date.parse("2026-10-09T10:00:00Z") + i });
	return { sessions, remove: () => rmSync(sessions, { recursive: true, force: true }) };
}
const closedIds = async () => (await call("closedSessions")).sessions.map((s: any) => s.id);

test("the phone gets the closed sessions, without those open in any linked pi", async () => {
	const files = sessionFiles("sess-1", "sess-2", "sess-3");
	const custom = join(dir, "custom-sessions");
	const sm = h.ctx.sessionManager;
	const port = JSON.parse(readFileSync(join(stateDir(), "config.json"), "utf8")).port;
	const other = new HubLink({
		config: () => ({ port, enabled: true }),
		secret: linkSecret(),
		info: () => ({ agent: "other", pid: 2, sessionId: "sess-3", name: "other", cwd: "/tmp", status: "idle" }),
		onRequest: () => null,
	});
	try {
		const answer = await call("closedSessions");
		assert.deepEqual(answer.sessions.map((s: any) => s.id), ["sess-3", "sess-2"]);
		assert.doesNotMatch(JSON.stringify(answer), /jsonl/, "no path to a session file");
		other.start();
		await until(() => other.linked);
		assert.deepEqual(await closedIds(), ["sess-2"], "open in another pi");
		phone.events = [];
		other.stop();
		await phone.waitFor((e) => e.type === "gone" && e.agent === "other");

		writeSession(custom, { id: "custom", cwd: dir, at: Date.parse("2026-10-09T11:00:00Z") });
		Object.assign(sm, { usesDefaultSessionDir: () => false, getSessionDir: () => custom });
		assert.deepEqual(await closedIds(), ["custom", "sess-3", "sess-2"]);
	} finally {
		other.stop();
		delete sm.usesDefaultSessionDir;
		delete sm.getSessionDir;
		rmSync(custom, { recursive: true, force: true });
		files.remove();
	}
});

test("after /new, /resume or /close as the last pi, the earlier session is closed and the present one is not", async () => {
	const files = sessionFiles("sess-1", "sess-2");
	const sm = h.ctx.sessionManager;
	const was = sm.getSessionId;
	// The same pi process with another session, as the hub hears of it.
	const change = async (id: string) => {
		phone.events = [];
		sm.getSessionId = () => id;
		await h.fire("session_info_changed");
		await phone.waitFor((e) => e.type === "info" && e.info.sessionId === id);
	};
	try {
		assert.deepEqual(await closedIds(), ["sess-2"]);
		await change("sess-2");
		assert.deepEqual(await closedIds(), ["sess-1"]);
		await change("sess-new"); // also what /close does in the last pi
		assert.deepEqual(await closedIds(), ["sess-2", "sess-1"]);
	} finally {
		await change("sess-1");
		sm.getSessionId = was;
		files.remove();
	}
});

test("closed sessions: an older hub still tells which are open, and a hub that can't is an error", async () => {
	const files = sessionFiles("sess-1", "sess-2");
	const hub = processHub() as any;
	const answer = hub.agentRequest;
	const asked: string[] = [];
	let status = true;
	hub.agentRequest = function (m: string, p: unknown) {
		asked.push(m);
		if (m === "agents") return { agents: answer.call(this, m, p).agents };
		if (m === "status" && !status) throw new Error("unknown hub request status");
		return answer.call(this, m, p);
	};
	try {
		assert.deepEqual(await closedIds(), ["sess-2"]);
		assert.deepEqual(asked, ["agents", "status"]);
		status = false;
		await assert.rejects(call("closedSessions"), /can't tell which sessions are open/);
	} finally {
		delete hub.agentRequest;
		files.remove();
	}
});

test("a new session in a folder pi doesn't know asks on the phone first", async () => {
	const starts: string[][] = [];
	const socket = join(stateDir(), "herdr-trust.sock");
	const herdr = createServer((s) =>
		s.on("data", (d) => {
			const { id, method, params } = JSON.parse(String(d));
			if (method === "agent.start") starts.push(params.args);
			s.write(`${JSON.stringify({ id, result: { panes: [], root_pane: { pane_id: "p1" } } })}\n`);
		}),
	);
	await new Promise<void>((r) => herdr.listen(socket, r));
	const was = process.env.HERDR_SOCKET_PATH;
	process.env.HERDR_SOCKET_PATH = socket;
	try {
		const cwd = join(stateDir(), "new-clone");
		mkdirSync(join(cwd, ".pi", "extensions"), { recursive: true });
		const spawn = (trust?: string) => call("spawn", { cwd, spawnId: "s", trust });
		assert.deepEqual(await spawn("ask"), { trust: cwd });
		assert.equal(starts.length, 0, "nothing starts before the answer");
		await spawn("once");
		assert.deepEqual(await spawn("ask"), { trust: cwd }, "once isn't remembered");
		await spawn("no");
		await spawn(); // an older phone app
		await spawn("always");
		const { trust, asksTrust } = await spawn("ask");
		assert.deepEqual([trust, asksTrust], [undefined, true], "remembered");
		assert.deepEqual(starts.map((a) => a.filter((x) => x.includes("approve"))), [["--approve"], ["--no-approve"], [], ["--approve"], []]);
	} finally {
		if (was === undefined) delete process.env.HERDR_SOCKET_PATH;
		else process.env.HERDR_SOCKET_PATH = was;
		herdr.close();
	}
});

/** A herdr for resuming: what it was asked, and `start`, which answers `agent.start` (an error's text, or nothing). */
async function resumeHerdr() {
	const was = { ...process.env };
	const timing = { ...resumeTiming };
	const herdr = { calls: [] as [string, any][], starts: [] as string[][], start: async (): Promise<string | void> => {}, code: "agent_pane_not_found", close: () => {} };
	const socket = join(stateDir(), "herdr-resume.sock");
	const server = createServer((s) =>
		s.on("data", async (d) => {
			const { id, method, params } = JSON.parse(String(d));
			herdr.calls.push([method, params]);
			if (method === "agent.start") herdr.starts.push(params.args);
			const error = method === "agent.start" ? await herdr.start() : undefined;
			s.write(`${JSON.stringify(error ? { id, error: { code: herdr.code, message: error } } : { id, result: { panes: [], root_pane: { pane_id: "p1" } } })}\n`);
		}),
	);
	await new Promise<void>((r) => server.listen(socket, r));
	Object.assign(process.env, { HERDR_ENV: "1", HERDR_SOCKET_PATH: socket });
	// By default a started session stops counting as starting at once: no test waits for a pi that never comes.
	Object.assign(resumeTiming, { linkMs: 0, pollMs: 10 });
	herdr.close = () => {
		for (const k of ["HERDR_ENV", "HERDR_SOCKET_PATH"]) {
			if (was[k] === undefined) delete process.env[k];
			else process.env[k] = was[k];
		}
		Object.assign(resumeTiming, timing);
		server.close();
	};
	return herdr;
}
const resume = (id: string, trust = "ask") => call("resume", { id, trust, attempt: Math.random() });

/** Another pi linked to the phone's hub, with this session open. */
function otherPi(sessionId: string) {
	const port = JSON.parse(readFileSync(join(stateDir(), "config.json"), "utf8")).port;
	return new HubLink({
		config: () => ({ port, enabled: true }),
		secret: linkSecret(),
		info: () => ({ agent: "other", pid: 2, sessionId, name: "other", cwd: "/tmp", status: "idle" }),
		onRequest: () => null,
	});
}

test("resume: a closed session starts in herdr, in its folder, known only by its ID", async () => {
	const files = sessionFiles("sess-1", "sess-2");
	const herdr = await resumeHerdr();
	try {
		const path = join(files.sessions, "--work--", "2026-10-09T10-00-00-001Z_sess-2.jsonl");
		for (const id of ["nope", path, "../sess-2", ""]) await assert.rejects(resume(id), /no longer on this computer/);
		await assert.rejects(call("resume"), /no longer on this computer/);
		assert.deepEqual(await resume("sess-1"), { open: agent }, "open in this pi");
		assert.equal(herdr.calls.length, 0, "nothing starts");

		const started = await resume("sess-2");
		assert.deepEqual(Object.keys(started).sort(), ["name", "paneId"]);
		const create = herdr.calls.find(([m]) => m === "workspace.create")![1];
		assert.deepEqual([create.cwd, create.env], [dir, { PILARK_AGENT: started.name }]);
		assert.deepEqual(herdr.starts.map((a) => a.slice(-3)), [["--session", path, "--remote"]]);
	} finally {
		herdr.close();
		files.remove();
	}
});

test("resume: a session of a custom session folder", async () => {
	const custom = join(dir, "custom-sessions");
	const path = writeSession(custom, { id: "sess-7", cwd: dir, at: Date.parse("2026-10-09T12:00:00Z") });
	const sm = h.ctx.sessionManager;
	const herdr = await resumeHerdr();
	try {
		await assert.rejects(resume("sess-7"), /no longer on this computer/, "a pi that doesn't use that folder");
		Object.assign(sm, { usesDefaultSessionDir: () => false, getSessionDir: () => custom });
		await resume("sess-7");
		assert.deepEqual(herdr.starts.map((a) => a.slice(-3)), [["--session", path, "--remote"]]);
	} finally {
		delete sm.usesDefaultSessionDir;
		delete sm.getSessionDir;
		rmSync(custom, { recursive: true, force: true });
		herdr.close();
	}
});

test("resume: nothing starts without herdr, for a session open elsewhere, or when its file or folder is gone", async () => {
	const files = sessionFiles("sess-2", "sess-3", "sess-4");
	const gone = join(dir, "gone-folder");
	writeSession(join(files.sessions, "--gone--"), { id: "sess-5", cwd: gone, at: Date.parse("2026-10-09T12:00:00Z") });
	const herdr = await resumeHerdr();
	const other = otherPi("sess-3");
	const hub = processHub() as any;
	try {
		process.env.HERDR_ENV = "0";
		await assert.rejects(resume("sess-2"), /^Error: no herdr here to start pi in$/);
		process.env.HERDR_ENV = "1";

		await closedIds(); // the phone has the list
		phone.events = [];
		other.start();
		await until(() => other.linked);
		assert.deepEqual(await resume("sess-3"), { open: "other" }, "opened since");

		rmSync(join(files.sessions, "--work--", "2026-10-09T10-00-00-002Z_sess-4.jsonl"));
		await assert.rejects(resume("sess-4"), /that session is no longer on this computer/);
		await assert.rejects(resume("sess-5"), (e: Error) => e.message === `${gone} no longer exists; pi's /resume in a terminal can continue the session elsewhere`);

		hub.agentRequest = () => {
			throw new Error("busy");
		};
		await assert.rejects(resume("sess-2"), /can't tell which sessions are open/);
		delete hub.agentRequest;
		assert.equal(herdr.calls.length, 0);
		await resume("sess-2");
		assert.equal(herdr.starts.length, 1, "a check that failed leaves nothing behind");
	} finally {
		delete hub.agentRequest;
		other.stop();
		await phone.waitFor((e) => e.type === "gone" && e.agent === "other");
		herdr.close();
		files.remove();
	}
});

test("resume: a folder pi doesn't trust yet asks on the phone first", async () => {
	const files = sessionFiles();
	const cwd = join(stateDir(), "resumed-clone");
	mkdirSync(join(cwd, ".pi", "extensions"), { recursive: true });
	writeSession(join(files.sessions, "--clone--"), { id: "sess-6", cwd, at: Date.parse("2026-10-09T12:00:00Z") });
	const herdr = await resumeHerdr();
	try {
		assert.deepEqual(await resume("sess-6"), { trust: cwd });
		assert.deepEqual(await call("resume", { id: "sess-6" }), { trust: cwd }, "no answer is not a yes");
		assert.deepEqual(await Promise.all([resume("sess-6"), resume("sess-6")]), [{ trust: cwd }, { trust: cwd }], "nobody waits for a start that doesn't come");
		assert.equal(herdr.calls.length, 0, "nothing starts before the answer");
		await resume("sess-6", "once");
		assert.deepEqual(await resume("sess-6"), { trust: cwd }, "once isn't remembered");
		await resume("sess-6", "no");
		await resume("sess-6", "always");
		assert.equal((await resume("sess-6")).trust, undefined, "remembered");
		assert.deepEqual(herdr.starts.map((a) => a.filter((x) => x.includes("approve"))), [["--approve"], ["--no-approve"], ["--approve"], []]);
		assert.ok(herdr.starts.every((a) => a.at(-1) === "--remote"));
	} finally {
		herdr.close();
		files.remove();
	}
});

test("resume: one pi for two requests at once, a repeat, and one during a slow start; again after a failure", async () => {
	const files = sessionFiles("sess-2", "sess-3");
	const herdr = await resumeHerdr();
	try {
		const both = await Promise.all([resume("sess-2"), resume("sess-2")]);
		assert.equal(herdr.starts.length, 1);
		assert.deepEqual(both.filter((r) => r.starting), [{ starting: true }]);

		const keyed = () => phone.rpc("agent", { agent, m: "resume", p: { id: "sess-3", trust: "ask", attempt: "a" }, k: "k-resume-01" });
		assert.deepEqual(await keyed(), await keyed());
		assert.equal(herdr.starts.length, 2, "the same request twice");

		let end = (_error?: string) => {};
		herdr.start = () => new Promise((r) => (end = r));
		const slow = resume("sess-2");
		await until(() => herdr.starts.length === 3);
		await new Promise((r) => setTimeout(r, 50));
		assert.deepEqual(await resume("sess-2"), { starting: true }, "the time to link doesn't run during the start");
		end("no such pane");
		await assert.rejects(slow, /no such pane/);
		herdr.start = async () => {};
		assert.ok((await resume("sess-2")).paneId, "another try at once");
		assert.equal(herdr.starts.length, 4);

		// herdr gave up waiting, but pi may still come: no second one until the time to link is over.
		resumeTiming.linkMs = 300;
		Object.assign(herdr, { code: "agent_start_timeout", start: async () => "pi didn't start in time" });
		await assert.rejects(resume("sess-3"), /didn't start in time/);
		assert.deepEqual(await resume("sess-3"), { starting: true });
		assert.equal(herdr.starts.length, 5);
		herdr.start = async () => {};
		const { [Symbol.for("pilark.startingSessions")]: starting } = globalThis as any;
		await until(() => !starting.has("sess-3"));
		assert.ok((await resume("sess-3")).paneId);
	} finally {
		herdr.close();
		files.remove();
	}
});

test("resume: a started session counts as starting until it is linked, and can be resumed again once closed", async () => {
	const files = sessionFiles("sess-2");
	const herdr = await resumeHerdr();
	resumeTiming.linkMs = 60_000;
	const other = otherPi("sess-2");
	try {
		await resume("sess-2");
		assert.deepEqual(await resume("sess-2"), { starting: true }, "pi isn't linked yet");
		phone.events = [];
		other.start();
		await until(() => other.linked);
		assert.deepEqual(await resume("sess-2"), { open: "other" });
		await new Promise((r) => setTimeout(r, 100)); // this pi looks every 10 ms
		other.stop();
		await phone.waitFor((e) => e.type === "gone" && e.agent === "other");
		assert.ok((await resume("sess-2")).paneId, "closed again");
		assert.equal(herdr.starts.length, 2);

		// That one never comes.
		const starting = (globalThis as any)[Symbol.for("pilark.startingSessions")] as Map<string, unknown>;
		assert.ok(starting.has("sess-2"), "kept across /new and /reload");
		starting.clear();
		resumeTiming.linkMs = 30;
		await resume("sess-2");
		await until(() => !starting.has("sess-2"));
	} finally {
		other.stop();
		herdr.close();
		files.remove();
	}
});

test("a new session starts with the phone's default model, or pi's own where that isn't available", async () => {
	const starts: string[][] = [];
	const socket = join(stateDir(), "herdr.sock");
	const herdr = createServer((s) =>
		s.on("data", (d) => {
			const { id, method, params } = JSON.parse(String(d));
			if (method === "agent.start") starts.push(params.args);
			s.write(`${JSON.stringify({ id, result: { panes: [], root_pane: { pane_id: "p1" } } })}\n`);
		}),
	);
	await new Promise<void>((r) => herdr.listen(socket, r));
	const was = process.env.HERDR_SOCKET_PATH;
	process.env.HERDR_SOCKET_PATH = socket;
	try {
		const spawn = (model?: unknown) => call("spawn", { cwd: stateDir(), spawnId: "s", model });
		assert.equal((await spawn({ provider: "anthropic", id: "opus" })).model, true);
		assert.equal((await spawn({ provider: "anthropic", id: "gone" })).model, false);
		assert.equal((await spawn()).model, false);
		assert.deepEqual(starts.map((a) => a.slice(a.indexOf("--provider") >>> 0)), [["--provider", "anthropic", "--model", "anthropic/opus", "--remote"], [], []]);
	} finally {
		if (was === undefined) delete process.env.HERDR_SOCKET_PATH;
		else process.env.HERDR_SOCKET_PATH = was;
		herdr.close();
	}
});

test("web search is switched off and on, whichever tool provides it", async () => {
	const info = async () => (await call("snapshot")).info.webSearch;
	const blocked = async (toolName: string) => (await h.fire("tool_call", { toolName, input: {} })).some((r) => r?.block);
	const length = h.branch.length;
	const path = join(stateDir(), "config.json");
	const config = readFileSync(path, "utf8");
	try {
		assert.equal(await info(), undefined, "no search tool: nothing to switch");
		await assert.rejects(call("setWebSearch", { on: false }), /no web search/);

		h.register({ name: "read", exposure: "direct" }, { name: "web_search", exposure: "direct" }, { name: "mcp__exa__search", exposure: "deferred" });
		assert.equal(await info(), true);
		await assert.rejects(call("setWebSearch", { on: "no" }), /on or off/);
		await call("setWebSearch", { on: false });
		assert.equal(await info(), false);
		assert.deepEqual(h.active(), ["read"]);
		assert.match(h.notes.at(-1)!, /web search off/);
		assert.deepEqual([await blocked("web_search"), await blocked("mcp__exa__search"), await blocked("read")], [true, true, false], "scripts can't call it either");

		h.register({ name: "tavily_search", exposure: "direct" });
		await h.fire("before_agent_start", { prompt: "", systemPrompt: "" });
		assert.deepEqual(h.active(), ["read"], "one registered later is taken too");

		// A reload activates the tools again; the session remembers.
		h.unregister();
		h.register({ name: "read", exposure: "direct" }, { name: "web_search", exposure: "direct" });
		await h.fire("session_start", { reason: "reload" });
		assert.equal(await info(), false);
		assert.deepEqual(h.active(), ["read"]);

		await call("setWebSearch", { on: true });
		assert.equal(await info(), true);
		assert.deepEqual(h.active(), ["read", "web_search"]);
		assert.equal(await blocked("web_search"), false);

		// pi goes back to where search was off, with the tools of then.
		h.setActive("read");
		await h.fire("session_tree", {});
		assert.deepEqual(h.active(), ["read", "web_search"], "the choice holds");

		// A tool that isn't recognised counts once the config names it.
		h.unregister();
		h.register({ name: "my_lookup", description: "Ask the oracle", exposure: "direct" });
		assert.equal(await info(), undefined);
		writeFileSync(path, JSON.stringify({ ...JSON.parse(config), webSearchTools: ["my_lookup"] }));
		assert.equal(await info(), true);
		await call("setWebSearch", { on: false });
		assert.deepEqual([h.active(), await blocked("my_lookup")], [[], true]);
		assert.deepEqual(await call("info"), { ok: true });
	} finally {
		writeFileSync(path, config);
		h.unregister();
		h.branch.splice(length);
		await h.fire("session_start", { reason: "reload" });
	}
});

test("model, thinking and command lists", async () => {
	const models = await call("models");
	assert.deepEqual(models.current, { provider: "anthropic", id: "opus" });
	await call("setThinking", { level: "high" });
	assert.equal(h.thinking(), "high");
	await assert.rejects(call("setThinking", { level: "ultra" }), /unknown/);
	await call("setModel", { provider: "anthropic", id: "sonnet" });
	assert.deepEqual(h.sent.at(-1), { model: "sonnet" });
	await assert.rejects(call("setModel", { provider: "x", id: "y" }), /unknown model/);
	const cmds = await call("commands");
	assert.deepEqual(
		cmds.map((c: any) => c.name),
		["review", "compact"],
	);
});

test("rename and close from the phone's session list", async () => {
	await call("rename", { name: "  bug\nhunt  " });
	await until(() => phone.events.some((e: any) => e.type === "info" && e.info.name === "bug hunt"));
	// An empty name clears it: the session goes by its folder again.
	await call("rename", { name: "   " });
	await until(() => phone.events.findLast((e: any) => e.type === "info")?.info.name === "project");
	h.setName(undefined);

	const close = h.commands.get("close");
	h.list([{ name: "close", description: close.description, source: "extension" }]);
	await call("close");
	assert.deepEqual(h.sent.at(-1), { content: "/close", options: { expandPromptTemplates: true } });
	assert.match(h.notes.at(-1)!, /From test phone: \/close/);
	// Another extension's /close as well: pi renames both, and the phone's Close must still reach ours.
	h.list([
		{ name: "close:1", description: "Someone else's close", source: "extension" },
		{ name: "close:2", description: close.description, source: "extension" },
	]);
	await call("close");
	assert.deepEqual(h.sent.at(-1), { content: "/close:2", options: { expandPromptTemplates: true } });
	h.list([{ name: "close", description: "Someone else's close", source: "extension" }]);
	const before = h.sent.length;
	await assert.rejects(call("close"), /no \/close from Pilark/);
	assert.equal(h.sent.length, before, "nothing reaches the model");
	h.list([]);

	// `/close` itself: the last pi the phone can reach starts a new session; with another linked pi it quits.
	const done: string[] = [];
	const cmd = { ...h.ctx, waitForIdle: async () => done.push("idle"), newSession: async () => (done.push("new"), { cancelled: false }), shutdown: () => done.push("shutdown") };
	await h.commands.get("close").handler("", cmd);
	assert.deepEqual(done, ["idle", "new"]);
	const port = JSON.parse(readFileSync(join(stateDir(), "config.json"), "utf8")).port;
	const other = new HubLink({
		config: () => ({ port, enabled: true }),
		secret: linkSecret(),
		info: () => ({ agent: "other", pid: 2, sessionId: "s2", name: "other", cwd: "/tmp", status: "idle" }),
		onRequest: () => null,
	});
	other.start();
	try {
		await until(() => other.linked);
		done.length = 0;
		await h.commands.get("close").handler("", cmd);
		assert.deepEqual(done, ["idle", "shutdown"]);
	} finally {
		other.stop();
	}
});

test("/remote settings offers the HTTPS address, the port and Done; Done changes nothing", async () => {
	const path = join(stateDir(), "config.json");
	const before = readFileSync(path, "utf8");
	const offered: string[][] = [];
	const select = async (_title: string, options: string[]) => (offered.push(options), "Done");
	await h.commands.get("remote").handler("settings", { ...h.ctx, ui: { ...h.ctx.ui, select } });
	assert.equal(offered.length, 1);
	assert.deepEqual(offered[0].map((o) => o.split(/[ :]/)[0]), ["HTTPS", "Port", "Done"]);
	assert.equal(readFileSync(path, "utf8"), before);
});

test("/remote says first when the phone app isn't built, also without an HTTPS address", async () => {
	const hub = processHub() as any;
	const { web, devices } = hub;
	const run = async (args = "") => {
		const shown: string[] = [];
		const ui = { ...h.ctx.ui, notify: (m: string, kind: string) => shown.push(`${kind}: ${m}`), custom: async () => void shown.push("panel") };
		await h.commands.get("remote").handler(args, { ...h.ctx, ui });
		return shown;
	};
	try {
		assert.deepEqual(await run(), ["panel"]);
		hub.web = new Map();
		assert.deepEqual(await run(), [`warning: ${APP_MISSING}`, "panel"]);
		assert.deepEqual(await run("pair"), [`warning: ${APP_MISSING}`, "panel"]);
		// No phone paired yet: `/remote` goes on to pairing, and says it once.
		hub.devices = { list: () => [] };
		assert.deepEqual(await run(), [`warning: ${APP_MISSING}`, "panel"]);
	} finally {
		Object.assign(hub, { web, devices });
	}
});

test("the phone lists and reads the documents pi wrote", async () => {
	const cwd = mkdtempSync(join(tmpdir(), "remote-docs-"));
	const was = h.ctx.cwd;
	h.ctx.cwd = cwd;
	writeFileSync(join(cwd, "plan.md"), "# Plan\n");
	writeFileSync(join(cwd, "app.ts"), "\tif (a < b) {}\n");
	h.branch.push(
		{ type: "message", id: "d1", message: { role: "assistant", content: [{ type: "toolCall", id: "w1", name: "write", arguments: { path: "plan.md", content: "# Plan\n" } }], timestamp: 3 } },
		{ type: "message", id: "d2", message: { role: "toolResult", toolCallId: "w1", toolName: "write", content: [], timestamp: 4 } },
		{ type: "message", id: "d3", message: { role: "assistant", content: ["app.ts", "logo.png"].map((path, n) => ({ type: "toolCall", id: `w${n + 2}`, name: "write", arguments: { path, content: "" } })), timestamp: 5 } },
		{ type: "message", id: "d4", message: { role: "toolResult", toolCallId: "w2", toolName: "write", content: [], timestamp: 6 } },
		{ type: "message", id: "d5", message: { role: "toolResult", toolCallId: "w3", toolName: "write", content: [], timestamp: 7 } },
	);
	try {
		const blocks = (await call("snapshot")).items.slice(-5).flatMap((x: any) => x.blocks ?? []);
		assert.deepEqual(blocks.map((b: any) => [b.title, b.docs]), [["plan.md", 1], ["app.ts", 1], ["logo.png", undefined]], "which rows can offer Open");
		assert.deepEqual(await call("documents"), { documents: [{ id: "w2", i: 0, name: "app.ts", folder: "", ts: 6 }, { id: "w1", i: 0, name: "plan.md", folder: "", ts: 4 }] });
		const d = await call("document", { id: "w1", i: 0 });
		assert.equal(d.text, "# Plan\n");
		assert.equal((await call("document", { id: "w2", i: 0 })).text, "\tif (a < b) {}\n");
		await assert.rejects(call("document", { id: "w3" }), /no longer in this session/);
		await assert.rejects(call("document", { id: "app.ts" }), /no longer in this session/);
		assert.deepEqual(await call("document", { id: "w1", since: d.version }), { same: true });
		await assert.rejects(call("document", { id: "/etc/passwd" }), /no longer in this session/);
	} finally {
		h.branch.splice(-5);
		h.ctx.cwd = was;
		rmSync(cwd, { recursive: true, force: true });
	}
});

test("redo from one of your messages, as it was or edited", async () => {
	const redo = h.commands.get("redo");
	h.list([{ name: "redo", description: redo.description, source: "extension" }]);
	const steps: string[] = [];
	let idle = true;
	let editor = "";
	const cmdCtx = {
		...h.ctx,
		isIdle: () => idle,
		abort: () => steps.push("abort"),
		waitForIdle: async () => {
			idle = true;
			steps.push("idle");
		},
		sessionManager: {
			...h.ctx.sessionManager,
			getEntry: (id: string) => h.branch.find((e) => e.id === id),
			getLeafId: () => h.branch.at(-1).id,
		},
		navigateTree: async (id: string) => {
			steps.push(`tree ${id}`);
			editor = "fix the bug"; // pi fills an empty editor with the message it went back to
			return { cancelled: false };
		},
		ui: { ...h.ctx.ui, getEditorText: () => editor, setEditorText: (t: string) => (editor = t) },
	};
	// pi runs `/redo <token>` as a command: hand it to the handler, as pi would.
	const runCommand = async () => {
		await until(() => typeof h.sent.at(-1)?.content === "string" && h.sent.at(-1).content.startsWith("/redo "));
		const { content } = h.sent.pop();
		await redo.handler(content.slice("/redo ".length), cmdCtx);
	};

	const [r] = await Promise.all([call("redo", { id: "e1" }), runCommand()]);
	assert.deepEqual(r, { ok: true });
	assert.deepEqual(steps, ["tree e1"]);
	assert.deepEqual(h.sent.at(-1), { content: "fix the bug", options: { expandPromptTemplates: false } });
	assert.equal(editor, "", "the terminal's editor stays empty: the message is sent, not left there");
	assert.match(h.notes.at(-1)!, /From test phone: redo "fix the bug"/);

	// Edited, while pi works: it stops pi first; a live item is found by its timestamp.
	steps.length = 0;
	idle = false;
	const [e] = await Promise.all([call("redo", { id: "m-live", ts: 1, text: "fix the other bug" }), runCommand()]);
	assert.deepEqual(e, { ok: true });
	assert.deepEqual(steps, ["abort", "idle", "tree e1"]);
	assert.deepEqual(h.sent.at(-1), { content: "fix the other bug", options: { expandPromptTemplates: true } });

	// An edit that drops nothing it had (no attachments) but adds an image and a file: the file is saved for pi.
	const png = Buffer.from("png").toString("base64");
	const [w] = await Promise.all([
		call("redo", { id: "e1", text: "see these", keepImages: [], keepFiles: [], images: [{ data: png, mimeType: "image/png" }], files: [{ name: "log.txt", data: Buffer.from("boom").toString("base64") }] }),
		runCommand(),
	]);
	assert.deepEqual(w, { ok: true });
	const [words, image] = h.sent.at(-1).content;
	assert.match(words.text, /^see these\n\n\[attached file: .*pilark[\\/]inbox[\\/]\d+-[\w-]{4}-log\.txt\]$/);
	assert.equal(readFileSync(words.text.match(/\[attached file: (.*)\]/)![1], "utf8"), "boom");
	assert.deepEqual(image, { type: "image", data: png, mimeType: "image/png" });
	await assert.rejects(call("redo", { id: "e1", text: "x", keepImages: ["a"] }), /list of positions/);

	// A message with images and files of its own: keep image 1 (positions as the phone counts them, a
	// malformed image included) and none of its files.
	const inbox = join(stateDir(), "inbox");
	const img = (data: string) => ({ type: "image", data, mimeType: "image/png" });
	h.branch.push({
		type: "message",
		id: "e3",
		parentId: "e2",
		timestamp: "2026-10-09T10:00:02Z",
		message: {
			role: "user",
			content: [{ type: "text", text: withAttachedFiles([join(inbox, "1-abcd-a.txt"), join(inbox, "2-efgh-b.txt")], "two of each") }, { type: "image" }, img("ONE"), img("TWO")],
			timestamp: 3,
		},
	});
	try {
		const [k] = await Promise.all([call("redo", { id: "e3", text: "only the first", keepImages: [1], keepFiles: [] }), runCommand()]);
		assert.deepEqual(k, { ok: true });
		assert.deepEqual(h.sent.at(-1).content, [{ type: "text", text: "only the first" }, img("ONE")]);
	} finally {
		h.branch.pop();
	}

	await assert.rejects(call("redo", { id: "e2" }), /no longer in this session/);
	await assert.rejects(call("redo", { id: "e1", text: " " }), /empty message/);
	h.list([]);
	await assert.rejects(call("redo", { id: "e1" }), /can't redo/);

	// Typed in the terminal: your last message, and a stale token says so.
	steps.length = 0;
	await redo.handler("", cmdCtx);
	assert.deepEqual(steps, ["tree e1"]);
	assert.deepEqual(h.sent.at(-1), { content: "fix the bug", options: { expandPromptTemplates: false } });
	await redo.handler("nope", cmdCtx);
	assert.match(h.notes.at(-1)!, /came too late/);
});

test("redo: going back past a message with no reply, and when it can't happen", async () => {
	const { redoTiming } = await import("../src/redo.ts");
	const redo = h.commands.get("redo");
	// A message with no reply yet, after an extension's message: back to the reply before both, not one further.
	const entries: any[] = [
		{ type: "message", id: "a0", parentId: null, message: { role: "assistant", content: [] } },
		{ type: "custom_message", id: "c1", parentId: "a0", content: "from an extension" },
		{ type: "message", id: "u1", parentId: "c1", message: { role: "user", content: "again" } },
	];
	const went: string[] = [];
	let cancel = false;
	const cmdCtx = (list: any[]) => ({
		...h.ctx,
		isIdle: () => true,
		sessionManager: { getBranch: () => list, getEntry: (id: string) => list.find((e) => e.id === id), getLeafId: () => list.at(-1).id },
		navigateTree: async (id: string) => (went.push(id), { cancelled: cancel }),
		ui: { ...h.ctx.ui, getEditorText: () => "", setEditorText: () => {} },
	});
	await redo.handler("", cmdCtx(entries));
	assert.deepEqual(went, ["a0"]);
	assert.deepEqual(h.sent.at(-1), { content: "again", options: { expandPromptTemplates: false } });
	// Nothing before it at all: it says so and sends nothing.
	const sent = h.sent.length;
	await redo.handler("", cmdCtx([{ ...entries[1], parentId: null }, entries[2]]));
	assert.match(h.notes.at(-1)!, /nothing before that message/);
	assert.equal(h.sent.length, sent);

	// Another extension stops the navigation: the phone hears it, and so does the terminal.
	h.list([{ name: "redo", description: redo.description, source: "extension" }]);
	cancel = true;
	const run = async () => {
		await until(() => typeof h.sent.at(-1)?.content === "string" && h.sent.at(-1).content.startsWith("/redo "));
		await redo.handler(h.sent.pop().content.slice("/redo ".length), { ...cmdCtx(h.branch), sessionManager: { ...cmdCtx(h.branch).sessionManager, getLeafId: () => "e2" } });
	};
	const [res] = await Promise.allSettled([call("redo", { id: "e1" }), run()]);
	assert.match(String((res as PromiseRejectedResult).reason?.message), /another extension stopped it/);
	assert.match(h.notes.at(-1)!, /test phone's redo "fix the bug" didn't happen/);
	// An edit's new file was saved for pi; pi never got the message, so it is gone again.
	const inboxNow = () => (existsSync(join(stateDir(), "inbox")) ? readdirSync(join(stateDir(), "inbox")) : []);
	const had = inboxNow();
	const [res2] = await Promise.allSettled([call("redo", { id: "e1", text: "with a log", files: [{ name: "late.log", data: "bG9n" }] }), run()]);
	assert.equal((res2 as PromiseSettledResult<any>).status, "rejected");
	assert.deepEqual(inboxNow(), had);
	cancel = false;

	// pi never runs the command: the phone stops waiting, and a late /redo finds nothing to do.
	redoTiming.pickupMs = 50;
	try {
		await assert.rejects(call("redo", { id: "e1", text: "late" }), /didn't get to it/);
		const late = h.sent.pop().content.slice("/redo ".length);
		await redo.handler(late, cmdCtx(h.branch));
		assert.match(h.notes.at(-1)!, /came too late/);
	} finally {
		redoTiming.pickupMs = 15_000;
	}

	// While pi waits for an answer, stopping it might not end the wait: the phone is told to answer first.
	await h.fire("ui_prompt_start", { kind: "custom", title: "Pick a file" });
	await assert.rejects(call("redo", { id: "e1" }), /answer it first/);
	await h.fire("ui_prompt_end", { kind: "custom", title: "Pick a file" });
	h.list([]);
});

test("streaming output and tool activity reach the phone", async () => {
	phone.events = [];
	await h.fire("agent_start");
	await h.fire("message_start", { message: { role: "assistant", content: [] } });
	const upd = (text: string, delta: string) =>
		h.fire("message_update", {
			message: { role: "assistant", content: [{ type: "text", text }] },
			assistantMessageEvent: { type: "text_delta", contentIndex: 0, delta },
		});
	await upd("Hel", "Hel");
	await upd("Hello", "lo");
	const start = await phone.waitFor((e) => e.type === "stream_start");
	const delta = await phone.waitFor((e) => e.type === "stream");
	assert.equal(delta.delta, "Hello", "deltas are coalesced");
	assert.equal(delta.key, start.key);

	const snap = await call("snapshot");
	assert.equal(snap.streaming.id, start.key, "a mid-stream snapshot includes the partial message");
	assert.ok(snap.n >= delta.n, "the snapshot's counter covers events already published");
	assert.ok(snap.info.active >= snap.info.since, "a run that just started counts as activity");

	const final = {
		role: "assistant",
		content: [
			{ type: "text", text: "Hello" },
			{ type: "toolCall", id: "t1", name: "bash", arguments: { command: "npm test" } },
		],
		stopReason: "toolUse",
	};
	await h.fire("message_end", { message: final });
	const item = await phone.waitFor((e) => e.type === "item" && e.item.k === "assistant");
	assert.equal(item.replaces, start.key);
	await h.fire("tool_execution_start", { toolCallId: "t1", toolName: "bash", args: { command: "npm test" } });
	await h.fire("tool_execution_update", { toolCallId: "t1", toolName: "bash", partialResult: { content: [{ type: "text", text: "running…" }] } });
	await h.fire("tool_execution_start", { toolCallId: "t1/1", toolName: "read", args: {}, parentToolCallId: "t1" });
	assert.equal((await phone.waitFor((e) => e.type === "tool_update")).output, "running…");
	await h.fire("tool_execution_end", { toolCallId: "t1", toolName: "bash", isError: false });
	assert.equal((await phone.waitFor((e) => e.type === "tool_start")).title, "npm test");
	await phone.waitFor((e) => e.type === "tool_end");
	assert.equal(
		phone.events.some((e) => e.type === "tool_start" && e.id === "t1/1"),
		false,
		"nested calls stay hidden",
	);
	await h.fire("agent_settled", { aborted: false });
	await phone.waitFor((e) => e.type === "info" && e.info.status === "idle");
});

test("a repeated phone action runs once and answers with the first result", async () => {
	const keyed = (m: string, p: unknown, k: string) => phone.rpc("agent", { agent, m, p, k });
	const before = h.sent.length;
	const [a, b] = await Promise.all([keyed("send", { text: "ship it" }, "k-send-0001"), keyed("send", { text: "ship it" }, "k-send-0001")]);
	assert.deepEqual(b, a);
	assert.deepEqual(await keyed("send", { text: "ship it" }, "k-send-0001"), a);
	assert.equal(h.sent.length, before + 1, "one prompt, however often it is retried");
	await keyed("send", { text: "ship it" }, "k-send-0002");
	assert.equal(h.sent.length, before + 2, "a new key is a new action");

	const answer = h.ctx.ui.confirm("Deploy?", "");
	const prompt = await phone.waitFor((e) => e.type === "prompt" && e.prompt.title === "Deploy?");
	const first = await keyed("answer", { id: prompt.prompt.id, value: true }, "k-answer-01");
	assert.equal(await answer, true);
	assert.deepEqual(await keyed("answer", { id: prompt.prompt.id, value: true }, "k-answer-01"), first, "no 'already answered' for a retry");
	await assert.rejects(call("answer", { id: prompt.prompt.id, value: true }), /already answered/);
	await phone.waitFor((e) => e.type === "prompt_end");
	phone.events = [];
});

test("compaction: the phone sees it running, how it ended, and where the context now starts", async () => {
	phone.events = [];
	await h.fire("session_before_compact", { reason: "threshold", willRetry: false });
	const busy = await phone.waitFor((e) => e.type === "info" && !!e.info.compacting);
	assert.equal(busy.info.compacting.reason, "threshold");
	assert.equal(typeof busy.info.compacting.since, "number");
	assert.equal((await call("snapshot")).info.compacting.reason, "threshold", "a phone that opens now sees it too");
	assert.match((await call("voiceStatus")).speech, /compacting its context/, "voice mode says the same");

	const saved = h.branch.slice();
	const entry = { type: "compaction", id: "c1", timestamp: "2026-10-09T10:02:00Z", summary: "Fixed the bug.", firstKeptEntryId: "e2", tokensBefore: 150000 };
	h.branch.push(entry);
	try {
		await h.fire("session_compact", { compactionEntry: entry, reason: "threshold", fromExtension: false, willRetry: false });
		const reset = await phone.waitFor((e) => e.type === "reset");
		assert.deepEqual(reset.compacted, { id: "c1", tokensBefore: 150000, reason: "threshold" });
		await phone.waitFor((e) => e.type === "info" && !e.info.compacting);
		const snap = await call("snapshot");
		assert.deepEqual(
			snap.items.map((i: any) => [i.id, !!i.old]),
			[
				["e1", true],
				["c1", false],
				["e2", false],
			],
			"the summary sits where the kept messages start",
		);
	} finally {
		h.branch.splice(0, h.branch.length, ...saved);
	}

	phone.events = [];
	await h.fire("session_before_compact", { reason: "manual" });
	await phone.waitFor((e) => e.type === "info" && !!e.info.compacting);
	await h.fire("session_compact_failed", { reason: "manual", errorMessage: "Compaction failed: no model", aborted: false });
	const failed = await phone.waitFor((e) => e.type === "notice");
	assert.deepEqual([failed.level, failed.text], ["error", "Compaction failed: no model"]);
	await phone.waitFor((e) => e.type === "info" && !e.info.compacting);

	phone.events = [];
	await h.fire("session_before_compact", { reason: "manual" });
	await h.fire("session_compact_failed", { reason: "manual", aborted: true });
	assert.equal((await phone.waitFor((e) => e.type === "notice")).text, "Compaction cancelled");
	await phone.waitFor((e) => e.type === "info" && !e.info.compacting);

	// Cancelled before it started (another extension said no): nothing to tell.
	phone.events = [];
	await h.fire("session_compact_failed", { reason: "threshold", aborted: true });
	await new Promise((r) => setTimeout(r, 200));
	assert.equal(phone.events.filter((e) => e.type === "notice").length, 0);

	// The phone's Compact context hears that this pi shows the compaction itself.
	assert.deepEqual(await call("compact"), { ok: true, reports: true });
	assert.deepEqual(h.sent.at(-1), { compact: {} });
	phone.events = [];
});

test("extension dialogs can be answered from the phone; the terminal dialog is dismissed", async () => {
	phone.events = [];
	const answer = h.ctx.ui.confirm("Allow rm -rf build?", "bash wants to run it");
	const prompt = await phone.waitFor((e) => e.type === "prompt");
	assert.equal(prompt.prompt.kind, "confirm");
	assert.equal(prompt.prompt.title, "Allow rm -rf build?");
	await phone.waitFor((e) => e.type === "info" && e.info.status === "waiting");
	const snap = await call("snapshot");
	assert.deepEqual(
		snap.prompts.map((p: any) => p.id),
		[prompt.prompt.id],
		"open prompts are part of the snapshot",
	);
	await assert.rejects(call("answer", { id: prompt.prompt.id, value: "yes" }), /yes or no/);
	await call("answer", { id: prompt.prompt.id, value: true });
	assert.equal(await answer, true);
	assert.equal(h.localDialogs.at(-1)!.aborted, true, "terminal dialog dismissed");
	assert.equal((await phone.waitFor((e) => e.type === "prompt_end")).by, "remote");
	await assert.rejects(call("answer", { id: prompt.prompt.id, value: false }), /already answered/);
});

test("answering in the terminal closes the phone's prompt; selects validate options", async () => {
	phone.events = [];
	const choice = h.ctx.ui.select("Pick", ["a", "b"]);
	const prompt = await phone.waitFor((e) => e.type === "prompt");
	assert.deepEqual(prompt.prompt.options, ["a", "b"]);
	await assert.rejects(call("answer", { id: prompt.prompt.id, value: "c" }), /not one of/);
	h.localDialogs.at(-1)!.resolve("b");
	assert.equal(await choice, "b");
	assert.equal((await phone.waitFor((e) => e.type === "prompt_end")).by, "terminal");
});

test("voice: status by ear, spoken brief, and the agent knows its user is listening", async () => {
	assert.equal((await call("voiceStatus")).speech, "Pi is idle.");
	await h.fire("agent_start");
	await h.fire("tool_execution_start", { toolCallId: "v1", toolName: "bash", args: { command: "npm test -- auth" } });
	const status = await call("voiceStatus");
	assert.match(status.speech, /^Working for a few seconds, now running the tests\./);
	assert.doesNotMatch(status.speech, /npm|auth/, "no commands or names by voice");
	await h.fire("tool_execution_end", { toolCallId: "v1", toolName: "bash", isError: false });
	await h.fire("agent_settled", { aborted: false });

	// No model reachable in this fake host: the brief falls back to the local rules.
	const b = await call("brief", { mode: "eyes-busy" });
	assert.equal(b.speech, "Done.");
	assert.equal(b.by, "heuristic");
	assert.match(b.report, /REQUEST: fix the bug/);

	const voiceNote = async () => (await h.fire("before_agent_start", { systemPrompt: "BASE", prompt: "x" })).find((r) => r?.systemPrompt)?.systemPrompt;
	assert.equal(await voiceNote(), undefined, "no voice note while nobody listens");
	await call("voiceState", { on: true, mode: "eyes-busy" });
	const note = await voiceNote();
	assert.match(note, /^BASE\n\n# Voice session/);
	assert.match(note, /cannot look at a screen/);
	await call("voiceState", { on: false });
	assert.equal(await voiceNote(), undefined);
	await assert.rejects(call("voiceSession", { sdp: "nope" }), /bad offer/);
});

test("voice: long dictation as a draft is routed to the voice host, with a size limit per chunk", async () => {
	const s = await call("draftStart");
	assert.equal(typeof s.id, "string");
	assert.deepEqual([s.phase, s.isDraft, s.version, s.maxMs, s.warnMs], ["listening", false, 0, 600_000, 540_000]);
	// Over 4 MB of audio in one chunk is refused before any recognition.
	await assert.rejects(call("draftChunk", { id: s.id, seq: 0, audio: "A".repeat(6 * 1024 * 1024), mime: "audio/wav" }), /chunk too large/);
	await assert.rejects(call("draftChunk", { id: s.id, seq: 0 }), /no audio/);
	assert.equal((await call("draftState", { id: s.id, since: 0 })).id, s.id);
	await assert.rejects(call("draftEdit", { id: s.id, markdown: "- x" }), /still forming/);
	assert.deepEqual(await call("draftClose", { id: s.id, how: "discard" }), { ok: true, transcriptKept: false });
	await assert.rejects(call("draftFinish", { id: s.id }), /no longer open/);
});

test("terminal notifications are mirrored to the phone", async () => {
	phone.events = [];
	h.ctx.ui.notify("Build finished", "warning");
	const n = await phone.waitFor((e) => e.type === "notice");
	assert.deepEqual([n.text, n.level], ["Build finished", "warning"]);
});
