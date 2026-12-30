import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { agentName, extensionArgs, inHerdr, modelArgs, nameHerdrPane, paneCloseHelper, registerHerdrBlocked, registerHerdrNames, spawnPi, startableModel } from "../src/herdr.ts";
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
	assert.equal(agentName("2026 plan"), "pi-2026-plan");
	assert.equal(agentName("--_x"), "x");
	assert.equal(agentName("日本 🎉"), undefined);
	for (const name of ["a".repeat(80), `${"a".repeat(31)} b`, "9".repeat(40)]) assert.match(agentName(name)!, /^[a-z][a-z0-9_-]{0,31}$/);
	assert.equal(agentName(`${"a".repeat(31)} b`), "a".repeat(31), "no dash at the end");
});

/** A herdr with pi in w1:p1, answering as herdr 0.9.5 does. `taken`: names of other live agents. */
function fakeHerdr(o: { label?: string; name?: string; taken?: string[]; neighbour?: string } = {}) {
	const state = { label: o.label ?? "project", name: o.name as string | undefined };
	const call = async (method: string, p: any): Promise<any> => {
		const pane = { pane_id: "w1:p1", tab_id: "w1:t1", workspace_id: "w1", agent: "pi" };
		if (method === "pane.get") return { pane };
		if (method === "pane.list") return { panes: [pane, { pane_id: "w1:p2", tab_id: "w1:t1", agent: o.neighbour }, { pane_id: "w1:p3", tab_id: "w1:t2", agent: "pi" }] };
		if (method === "tab.get") return { tab: { label: state.label } };
		if (method === "agent.get") return { agent: { name: state.name } };
		if (method === "tab.rename") return void (state.label = p.label);
		assert.equal(method, "agent.rename");
		assert.equal(p.target, "w1:p1");
		if (o.taken?.includes(p.name)) throw Object.assign(new Error("already used"), { code: "agent_name_taken" });
		state.name = p.name ?? undefined;
	};
	return { state, call: call as any };
}
const change = { pane: "w1:p1", from: undefined, to: undefined, renamed: true, cwd: "/work/project" };

test("a renamed session renames its herdr tab and agent", async () => {
	let h = fakeHerdr({ name: "project-x1y" });
	await nameHerdrPane({ ...change, to: "Bug hunt" }, h.call);
	assert.deepEqual(h.state, { label: "Bug hunt", name: "bug-hunt" });
	await nameHerdrPane({ ...change, from: "Bug hunt", to: "日本" }, h.call);
	assert.deepEqual(h.state, { label: "日本", name: undefined }, "no stale agent name");

	h = fakeHerdr({ taken: ["bug-hunt", "bug-hunt-2"] });
	await nameHerdrPane({ ...change, to: "Bug hunt" }, h.call);
	assert.deepEqual(h.state, { label: "Bug hunt", name: "bug-hunt-3" }, "another session has the name");
	await nameHerdrPane({ ...change, from: "Bug hunt" }, h.call);
	assert.deepEqual(h.state, { label: "project", name: undefined }, "cleared: the folder again");

	h = fakeHerdr({ label: "mine", neighbour: "claude" });
	await nameHerdrPane({ ...change, to: "Bug hunt" }, h.call);
	assert.deepEqual(h.state, { label: "mine", name: "bug-hunt" }, "a tab another agent shares keeps its label");
});

test("herdr names that didn't come from the session stay when it is cleared or changes", async () => {
	const h = fakeHerdr({ label: "mine", name: "reviewer" });
	await nameHerdrPane({ ...change, from: "Bug hunt" }, h.call);
	await nameHerdrPane({ ...change, from: "Bug hunt", to: "Other", renamed: false }, h.call);
	await nameHerdrPane({ ...change, to: "Other", renamed: false }, h.call);
	assert.deepEqual(h.state, { label: "mine", name: "reviewer" });
});

test("the tab still gets its name when herdr doesn't know the agent", async () => {
	const h = fakeHerdr();
	const call: any = async (method: string, p: any) => {
		if (method === "agent.rename") throw Object.assign(new Error("agent target w1:p1 not found"), { code: "agent_not_found" });
		return h.call(method, p);
	};
	await assert.rejects(nameHerdrPane({ ...change, to: "Bug hunt" }, call), /not found/);
	assert.equal(h.state.label, "Bug hunt");
});

test("herdr's names follow the session: renames in order, /new and /resume, nothing outside herdr", async () => {
	const saved = { ...process.env };
	for (const k of ["HERDR_ENV", "HERDR_SOCKET_PATH", "HERDR_PANE_ID"]) delete process.env[k];
	const h = fakeHerdr();
	let name: string | undefined;
	// As pi does: every session loads the extension again.
	const load = () => {
		const handlers = new Map<string, (e: any, c: any) => void>();
		registerHerdrNames({ on: (n: string, f: any) => handlers.set(n, f), getSessionName: () => name } as any, h.call);
		return (event: string, e: any, mode = "tui") => handlers.get(event)?.(e, { mode, cwd: "/work/project" });
	};
	const settled = () => new Promise((r) => setTimeout(r, 10));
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

		fire = load();
		fire("session_start", { reason: "new" });
		await settled();
		assert.deepEqual(h.state, { label: "project", name: undefined }, "a new session has no name");
		fire("session_info_changed", { name: "Three" });
		await settled();
		name = "Two";
		load()("session_start", { reason: "resume" });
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
	assert.deepEqual(calls[1], ["tab.create", { workspace_id: "w3", cwd: project, env: { PILARK_SPAWN: "s1" }, label: project.split("/").pop(), focus: false }]);
	const start = calls[2][1];
	assert.equal(calls[2][0], "agent.start");
	assert.equal(start.kind, "pi");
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

	await assert.rejects(spawnPi({ cwd: "relative/dir", spawnId: "x" }, fake), /absolute/);
	await assert.rejects(spawnPi({ cwd: join(project, "missing"), spawnId: "x" }, fake), /not a folder/);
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
