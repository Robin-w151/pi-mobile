import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { agentName, extensionArgs, inHerdr, mayRun, modelArgs, nameHerdrPane, paneCloseHelper, registerHerdrBlocked, registerHerdrNames, spawnPi, startableModel } from "../src/herdr.ts";
import { Hub } from "../src/hub.ts";
import { HubLink } from "../src/link.ts";
import { DeviceStore, PushStore } from "../src/store.ts";
import { freePort, Phone, until } from "./phone.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const tmp = () => {
	const d = mkdtempSync(join(tmpdir(), "remote-herdr-"));
	dirs.push(d);
	return d;
};

test("herdr is optional: nothing happens outside it", () => {
	assert.equal(inHerdr({}), false);
	assert.equal(inHerdr({ HERDR_ENV: "1" }), false, "needs the socket too");
	assert.equal(inHerdr({ HERDR_ENV: "1", HERDR_SOCKET_PATH: "/x.sock" }), true);
	const saved = { ...process.env };
	delete process.env.HERDR_ENV;
	const on: string[] = [];
	registerHerdrBlocked({ on: (n: string) => on.push(n) } as any);
	assert.deepEqual(on, []);
	Object.assign(process.env, saved);
});

test("pi dialogs mark the herdr pane blocked, balanced open/close", async () => {
	const saved = { ...process.env };
	Object.assign(process.env, { HERDR_ENV: "1", HERDR_SOCKET_PATH: "/x.sock" });
	const handlers = new Map<string, (e: any, c: any) => void>();
	const emitted: any[] = [];
	registerHerdrBlocked({ on: (n: string, h: any) => handlers.set(n, h), events: { emit: (n: string, d: any) => emitted.push([n, d]) } } as any);
	const tui = { mode: "tui" };
	handlers.get("ui_prompt_start")!({ kind: "confirm", title: "Allow rm?" }, tui);
	handlers.get("ui_prompt_end")!({ kind: "confirm", title: "Allow rm?" }, tui);
	handlers.get("ui_prompt_start")!({ kind: "custom" }, tui); // overlays such as a QR panel are not questions
	handlers.get("ui_prompt_start")!({ kind: "select", title: "x" }, { mode: "rpc" }); // headless panes are not herdr's
	assert.deepEqual(emitted, [
		["herdr:blocked", { active: true, label: "Allow rm?" }],
		["herdr:blocked", { active: false, label: "Allow rm?" }],
	]);
	for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
});

test("a session name becomes one herdr takes for an agent", () => {
	assert.equal(agentName("Bug hunt"), "bug-hunt");
	assert.equal(agentName("  Größe: Übersicht!  "), "grosse-ubersicht");
	assert.equal(agentName("Łódź Ærø"), "lodz-aero");
	assert.equal(agentName("2026 plan"), "pi-2026-plan");
	assert.equal(agentName("--_x"), "x");
	assert.equal(agentName("日本 🎉"), undefined);
	for (const name of ["a".repeat(80), `${"a".repeat(31)} b`, "9".repeat(40)]) assert.match(agentName(name)!, /^[a-z][a-z0-9_-]{0,31}$/);
	assert.equal(agentName(`${"a".repeat(31)} b`), "a".repeat(31), "no dash at the end");
});

/**
 * A herdr with pi in a pane, answering as herdr 0.9.5 does. `taken`: names of other live agents. `unseen`: how often it
 * doesn't know the agent yet. `pending`: how often it can't rename it yet. `slow`: answers take a moment.
 */
function fakeHerdr(o: { label?: string; name?: string; taken?: string[]; neighbour?: string; pane?: string; unseen?: number; pending?: number; slow?: boolean } = {}) {
	const state = { label: o.label ?? "project", name: o.name as string | undefined };
	const id = o.pane ?? "w1:p1";
	const herdr = { ...o, state, call: undefined as any };
	herdr.call = async (method: string, p: any): Promise<any> => {
		if (herdr.slow) await new Promise((r) => setTimeout(r, 2));
		const pane = { pane_id: id, tab_id: "t1", workspace_id: "w", agent: "pi" };
		if (method === "pane.get") return { pane };
		if (method === "pane.list") return { panes: [pane, { pane_id: "w:p8", tab_id: "t1", agent: herdr.neighbour }, { pane_id: "w:p9", tab_id: "t2", agent: "pi" }] };
		if (method === "tab.get") return { tab: { label: state.label } };
		if (method === "tab.rename") return void (state.label = p.label);
		assert.equal(p.target, id);
		if (herdr.unseen && herdr.unseen-- > 0) throw Object.assign(new Error("agent target not found"), { code: "agent_not_found" });
		if (method === "agent.get") return { agent: { name: state.name } };
		assert.equal(method, "agent.rename");
		if (herdr.pending && herdr.pending-- > 0) throw Object.assign(new Error("agent name cannot change while startup is pending"), { code: "agent_launch_pending" });
		if (herdr.taken?.includes(p.name)) throw Object.assign(new Error("already used"), { code: "agent_name_taken" });
		state.name = p.name ?? undefined;
	};
	return herdr;
}
const change = { pane: "w1:p1", from: undefined, to: undefined, renamed: true, cwd: "/work/project" };

test("a renamed session renames its herdr tab and agent", async () => {
	let h = fakeHerdr({ label: "mine", name: "project-x1y" });
	await nameHerdrPane({ ...change, to: "Bug hunt", started: "project-x1y" }, h);
	assert.deepEqual(h.state, { label: "Bug hunt", name: "bug-hunt" });
	await nameHerdrPane({ ...change, from: "Bug hunt", to: "日本" }, h);
	assert.deepEqual(h.state, { label: "日本", name: undefined }, "no stale agent name");

	h = fakeHerdr({ taken: ["bug-hunt", "bug-hunt-2"] });
	await nameHerdrPane({ ...change, to: "Bug hunt" }, h);
	assert.deepEqual(h.state, { label: "Bug hunt", name: "bug-hunt-3" }, "another session has the name");
	h.taken = ["docs", ...Array.from({ length: 8 }, (_, i) => `docs-${i + 2}`)];
	await nameHerdrPane({ ...change, from: "Bug hunt", to: "Docs" }, h);
	assert.deepEqual(h.state, { label: "Docs", name: undefined }, "every variant is taken: no stale name either");
	await nameHerdrPane({ ...change, from: "Docs" }, h);
	assert.deepEqual(h.state, { label: "project", name: undefined }, "cleared: the folder again");

	h = fakeHerdr({ pane: "w4:p1" });
	await nameHerdrPane({ ...change, to: "Bug hunt" }, h);
	assert.deepEqual(h.state, { label: "Bug hunt", name: "bug-hunt" }, "the pane moved: herdr answers with its new ID");
});

test("a tab that agents share keeps its label, unless it is this session's last name", async () => {
	const h = fakeHerdr({ label: "mine", neighbour: "claude" });
	await nameHerdrPane({ ...change, to: "Bug hunt" }, h);
	assert.deepEqual(h.state, { label: "mine", name: "bug-hunt" });
	h.state.label = "Bug hunt"; // named before the other agent came
	await nameHerdrPane({ ...change, from: "Bug hunt", to: "Docs" }, h);
	assert.equal(h.state.label, "Docs");
	await nameHerdrPane({ ...change, from: "Docs" }, h);
	assert.equal(h.state.label, "project");
});

test("names you chose in herdr stay: the agent's always, the tab's unless you rename the session", async () => {
	const h = fakeHerdr({ label: "mine", name: "reviewer" });
	await nameHerdrPane({ ...change, from: "Bug hunt" }, h);
	await nameHerdrPane({ ...change, from: "Bug hunt", to: "Other", renamed: false }, h);
	await nameHerdrPane({ ...change, to: "Other", renamed: false }, h);
	assert.deepEqual(h.state, { label: "mine", name: "reviewer" });
	await nameHerdrPane({ ...change, to: "Other", started: "project-x1y" }, h);
	assert.deepEqual(h.state, { label: "Other", name: "reviewer" });
});

test("opening a named session names a tab and agent that have no name of their own", async () => {
	for (const label of ["project", "1"]) {
		const h = fakeHerdr({ label });
		await nameHerdrPane({ ...change, to: "Two", renamed: false }, h);
		assert.deepEqual(h.state, { label: "Two", name: "two" });
	}
});

test("a pi that just started: the tab has its name at once, the agent when herdr sees it", async () => {
	let h = fakeHerdr({ unseen: 2 });
	const waits: number[] = [];
	const wait = async (ms: number) => void waits.push(ms);
	await nameHerdrPane({ ...change, to: "Two", renamed: false }, { call: h.call, wait });
	assert.deepEqual(h.state, { label: "Two", name: "two" });
	assert.equal(waits.length, 2);

	h = fakeHerdr({ name: "project-x1y", pending: 3 });
	waits.length = 0;
	await nameHerdrPane({ ...change, from: "Two", to: "Two", renamed: false, started: "project-x1y" }, { call: h.call, wait });
	assert.deepEqual([h.state, waits.length], [{ label: "Two", name: "two" }, 3], "a resumed session, which herdr is still starting");

	h = fakeHerdr({ unseen: 100 });
	await assert.rejects(nameHerdrPane({ ...change, to: "Two" }, { call: h.call, wait }), /not found/, "it gives up");
	assert.equal(h.state.label, "Two");
	waits.length = 0;
	await assert.rejects(nameHerdrPane({ ...change, to: "Two" }, { call: h.call, wait, outdated: () => true }), /not found/);
	assert.equal(waits.length, 0, "a newer name doesn't wait for it");
});

test("herdr's names follow the session: renames in order, /new and /resume, nothing outside herdr", async () => {
	const saved = { ...process.env };
	for (const k of ["HERDR_ENV", "HERDR_SOCKET_PATH", "HERDR_PANE_ID", "PILARK_AGENT"]) delete process.env[k];
	const h = fakeHerdr({ slow: true });
	let name: string | undefined;
	// As pi does: every session loads the extension again.
	const load = () => {
		const handlers = new Map<string, (e: any, c: any) => void>();
		registerHerdrNames({ on: (n: string, f: any) => handlers.set(n, f), getSessionName: () => name } as any, h.call);
		return (event: string, e: any, mode = "tui") => handlers.get(event)?.(e, { mode, cwd: "/work/project" });
	};
	const settled = () => new Promise((r) => setTimeout(r, 100));
	try {
		load()("session_info_changed", { name: "x" });
		await settled();
		assert.equal(h.state.label, "project", "outside herdr");

		Object.assign(process.env, { HERDR_ENV: "1", HERDR_SOCKET_PATH: "/x.sock", HERDR_PANE_ID: "w1:p1" });
		let fire = load();
		fire("session_start", { reason: "startup" });
		fire("session_info_changed", { name: "x" }, "print");
		await settled();
		assert.equal(h.state.label, "project", "a pi that a tool started in the pane");
		fire("session_info_changed", { name: "One" });
		fire("session_info_changed", { name: "Two" });
		await settled();
		assert.deepEqual(h.state, { label: "Two", name: "two" });

		// The new session's update waits for the rename under way, though the extension is loaded again.
		fire("session_info_changed", { name: "Three" });
		fire = load();
		fire("session_start", { reason: "new" });
		await settled();
		assert.deepEqual(h.state, { label: "project", name: undefined }, "a new session has no name");
		name = "Two";
		load()("session_start", { reason: "resume" });
		await settled();
		assert.deepEqual(h.state, { label: "Two", name: "two" });

		Object.assign(h.state, { name: undefined }); // herdr restarted, and pi with it
		load()("session_start", { reason: "startup" });
		await settled();
		assert.deepEqual(h.state, { label: "Two", name: "two" });
	} finally {
		for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
		Object.assign(process.env, saved);
	}
});

test("a new session opens a tab in the workspace already in that folder, else a new workspace", async () => {
	const project = tmp();
	const other = tmp();
	const calls: [string, any][] = [];
	const fake = async (method: string, params: any): Promise<any> => {
		calls.push([method, params]);
		if (method === "pane.list") return { panes: [{ cwd: project, workspace_id: "w3" }] };
		if (method === "tab.create" || method === "workspace.create") return { root_pane: { pane_id: "w9:p1" } };
		return {};
	};
	const r = await spawnPi({ cwd: project, prompt: "fix the tests", spawnId: "s1" }, fake);
	assert.equal(r.paneId, "w9:p1");
	assert.deepEqual(calls[1], ["tab.create", { workspace_id: "w3", cwd: project, env: { PILARK_SPAWN: "s1", PILARK_AGENT: r.name }, label: project.split("/").pop(), focus: false }]);
	const start = calls[2][1];
	assert.equal(calls[2][0], "agent.start");
	assert.equal(start.kind, "pi");
	assert.equal(start.name, r.name);
	assert.equal(start.pane_id, "w9:p1");
	assert.deepEqual(start.args.slice(-2), ["fix the tests", "--remote"], "a flag would swallow a prompt after it");

	calls.length = 0;
	await spawnPi({ cwd: other, prompt: "--help me", spawnId: "s2" }, fake);
	assert.equal(calls[1][0], "workspace.create");
	assert.equal(calls[2][1].args.at(-2), " --help me", "a prompt is never read as a pi flag");

	assert.ok(!calls[2][1].args.includes("--model"), "pi's own default");

	calls.length = 0;
	await spawnPi({ cwd: project, prompt: "go", model: { provider: "openrouter", id: "a/b:free" }, spawnId: "s3" }, fake);
	assert.deepEqual(calls[2][1].args.slice(-6), ["--provider", "openrouter", "--model", "openrouter/a/b:free", "go", "--remote"]);

	calls.length = 0;
	await spawnPi({ cwd: project, prompt: "go", trust: "no", spawnId: "s5" }, fake);
	assert.deepEqual(calls[2][1].args.slice(-3), ["--no-approve", "go", "--remote"]);

	calls.length = 0;
	const file = join(other, "2026_id.jsonl");
	const resumed = await spawnPi({ cwd: project, session: file, trust: "once" }, fake);
	assert.deepEqual(calls[1], ["tab.create", { workspace_id: "w3", cwd: project, env: { PILARK_AGENT: resumed.name }, label: project.split("/").pop(), focus: false }]);
	assert.deepEqual(calls[2][1].args.slice(-4), ["--session", file, "--approve", "--remote"], "a closed session, known by its own ID");
	calls.length = 0;
	await spawnPi({ cwd: other, session: file }, fake);
	assert.equal(calls[1][0], "workspace.create");
	assert.deepEqual(calls[2][1].args.slice(-3), ["--session", file, "--remote"]);

	// The workspace closes with its last tab, just after herdr listed it.
	const closing = (code: string) => async (method: string, params: any) => {
		if (method === "tab.create") throw Object.assign(new Error("workspace w3 not found"), { code });
		return fake(method, params);
	};
	calls.length = 0;
	await spawnPi({ cwd: project, session: file }, closing("workspace_not_found"));
	assert.deepEqual(calls.map(([m]) => m), ["pane.list", "workspace.create", "agent.start"]);
	assert.equal("workspace_id" in calls[1][1], false);
	await assert.rejects(spawnPi({ cwd: project, session: file }, closing("tab_create_failed")), /w3 not found/);

	for (const folder of ["My.Project", "2026", "日本", "a".repeat(60)]) {
		mkdirSync(join(project, folder));
		const { name } = await spawnPi({ cwd: join(project, folder), spawnId: "s4" }, fake);
		assert.match(name, /^[a-z][a-z0-9_-]{0,31}$/, "herdr refuses any other");
	}

	await assert.rejects(spawnPi({ cwd: "relative/dir", spawnId: "x" }, fake), /absolute/);
	await assert.rejects(spawnPi({ cwd: join(project, "missing"), spawnId: "x" }, fake), /not a folder/);
});

test("a new session waits for the shell of its tab, and leaves the tab open when it stays busy", async () => {
	const start = async (busy: number, code = "agent_pane_busy") => {
		const calls: [string, any, number?][] = [];
		const fake = async (method: string, params: any, timeoutMs?: number): Promise<any> => {
			calls.push([method, params, timeoutMs]);
			if (method === "pane.list") return { panes: [] };
			if (method === "workspace.create") return { root_pane: { pane_id: "w9:p1" } };
			if (method === "agent.start" && busy-- > 0) throw Object.assign(new Error("refused"), { code });
			return {};
		};
		let waited = 0;
		const failed = await spawnPi({ cwd: tmp(), spawnId: "s" }, fake, async (ms) => void (waited += ms)).then(() => undefined, (e) => e as Error);
		return { error: failed?.message, runs: mayRun(failed), waited, starts: calls.filter(([m]) => m === "agent.start"), closed: calls.some(([m]) => m === "pane.close") };
	};

	const slow = await start(3);
	assert.deepEqual([slow.error, slow.starts.length, slow.waited], [undefined, 4, 600]);
	const [, params, timeout] = slow.starts[0];
	assert.ok(timeout! > params.timeout_ms, "herdr answers before Pilark gives up");

	const never = await start(Infinity);
	assert.match(never.error!, /still busy/);
	assert.deepEqual([never.waited, never.closed, never.runs], [10_000, false, false], "something in the tab may wait for you");

	const other = await start(1, "agent_start_timeout");
	assert.deepEqual([other.error, other.starts.length, other.closed, other.runs], ["refused", 1, false, true], "pi may be running there: not started twice, not closed");
	const refused = await start(1, "agent_pane_not_found");
	assert.deepEqual([refused.error, refused.starts.length, refused.runs], ["refused", 1, false]);
});

test("pi reads the model's arguments as that very model", async () => {
	const { resolveCliModel } = await import(new URL("../node_modules/@earendil-works/pi-coding-agent/dist/core/model-resolver.js", import.meta.url).href);
	const models = [
		["openrouter", "auto"],
		["openrouter", "openrouter/auto"],
		["openrouter", "openrouter/free"],
		["openrouter", "a/b:free"],
		["openrouter", "openai/gpt"],
		["openai", "gpt"],
		["ollama", "qwen"],
		["ollama", "qwen:high"],
	].map(([provider, id]) => ({ provider, id, name: id }));
	const refused: string[] = [];
	for (const m of models) {
		const model = startableModel(m, models);
		if (!model) {
			refused.push(m.id);
			continue;
		}
		const [, cliProvider, , cliModel] = modelArgs(model);
		const r = resolveCliModel({ cliProvider, cliModel, modelRuntime: { getModels: () => models, hasConfiguredAuth: () => true } });
		assert.deepEqual([r.model?.provider, r.model?.id, r.thinkingLevel], [m.provider, m.id, undefined]);
	}
	assert.deepEqual(refused, ["openrouter/auto"], "pi would start `auto`");
	assert.equal(startableModel({ provider: "openai", id: "gone" }, models), undefined);
	assert.equal(startableModel(undefined, models), undefined);
});

test("a pi loaded with -e passes the same extension to the sessions it starts", () => {
	const pkg = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
	assert.deepEqual(extensionArgs(["node", "pi", "-e", `${pkg}/src/index.ts`]), ["-e", `${pkg}/src/index.ts`]);
	assert.deepEqual(extensionArgs(["node", "pi", "--extension", pkg]), ["-e", pkg]);
	assert.deepEqual(extensionArgs(["node", "pi", "-e", "/elsewhere/ext.ts"]), [], "installed as a package: nothing to pass");
});

test("no lock-screen push while someone is typing at a terminal on that machine", async () => {
	const port = await freePort();
	const dir = tmp();
	const sent: string[] = [];
	const hub = new Hub({
		config: { port, enabled: false },
		secret: "s".repeat(43),
		devices: new DeviceStore(dir),
		push: new PushStore(dir),
		sendPush: async (_s, payload: any) => {
			sent.push(payload.title);
			return "sent";
		},
	});
	await hub.listen();
	const link = new HubLink({
		config: () => ({ port, enabled: false }),
		secret: "s".repeat(43),
		info: () => ({ agent: "A", pid: 1, sessionId: "s", name: "proj", cwd: "/p", status: "idle" }),
		onRequest: () => null,
	});
	link.start();
	try {
		await until(() => link.linked);
		const phone = new Phone();
		await phone.pair(hub.createPairing().links[0].url);
		await phone.rpc("push", { subscription: { endpoint: "https://push.example/a", keys: { p256dh: "x", auth: "y" } } });

		link.send({ t: "attention", title: "away" });
		await until(() => sent.length === 1);
		link.send({ t: "presence" });
		link.send({ t: "attention", title: "at the desk" });
		await new Promise((r) => setTimeout(r, 150));
		assert.deepEqual(sent, ["away"]);
	} finally {
		link.stop();
		hub.close();
	}
});

test("closing pi closes its herdr pane once the process has exited", () => {
	assert.equal(paneCloseHelper(42, {}), undefined, "nothing outside herdr");
	assert.equal(paneCloseHelper(42, { HERDR_ENV: "1" }), undefined, "nothing without a pane");
	const args = paneCloseHelper(42, { HERDR_ENV: "1", HERDR_PANE_ID: "w1:p2" })!;
	assert.deepEqual(args.slice(2), ["sh", "42", "w1:p2"]);
	assert.match(args[1], /kill -0 "\$1"[\s\S]*herdr pane close "\$2"/);
});

test("/close asks the hub who else is linked, also when an older hub doesn't know `agents`", async () => {
	const { othersOnHub } = await import("../src/close.ts");
	const hub = (agents: string[] | undefined, status: string[]) => async (m: string): Promise<any> => {
		if (m === "agents") {
			if (!agents) throw new Error("unknown hub request agents");
			return { agents };
		}
		return { agents: status.map((agent) => ({ agent })) };
	};
	assert.equal(await othersOnHub(hub(["me"], []), "me"), false);
	assert.equal(await othersOnHub(hub(["me", "b"], []), "me"), true);
	assert.equal(await othersOnHub(hub(undefined, ["me"]), "me"), false, "status: only this pi");
	assert.equal(await othersOnHub(hub(undefined, ["me", "b"]), "me"), true, "status: another pi");
});
