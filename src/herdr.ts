// Optional herdr integration. Everything here is a no-op unless pi runs inside herdr
// (HERDR_ENV=1 with a socket), so Pilark never depends on herdr.

import { spawn } from "node:child_process";
import { statSync } from "node:fs";
import { createConnection } from "node:net";
import { basename, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { randomId } from "./crypto.ts";
import { type Trust, trustArgs } from "./trust.ts";

export function inHerdr(env = process.env): boolean {
	return env.HERDR_ENV === "1" && !!env.HERDR_SOCKET_PATH;
}

/** One request over herdr's socket API (newline-delimited JSON). */
export function herdrCall<T = any>(method: string, params: unknown, timeoutMs = 15_000, socket = process.env.HERDR_SOCKET_PATH): Promise<T> {
	return new Promise((resolvePromise, reject) => {
		if (!socket) return reject(new Error("not running inside herdr"));
		const id = `pilark:${randomId(6)}`;
		const s = createConnection(process.platform === "win32" ? `\\\\.\\pipe\\${socket}` : socket);
		let buf = "";
		const timer = setTimeout(() => {
			s.destroy();
			reject(new Error(`herdr ${method} timed out`));
		}, timeoutMs);
		s.on("connect", () => s.write(`${JSON.stringify({ id, method, params })}\n`));
		s.on("data", (chunk) => {
			buf += chunk;
			const nl = buf.indexOf("\n");
			if (nl < 0) return;
			clearTimeout(timer);
			s.end();
			try {
				const msg = JSON.parse(buf.slice(0, nl));
				if (msg.error) reject(Object.assign(new Error(msg.error.message ?? String(msg.error.code)), { code: msg.error.code }));
				else resolvePromise(msg.result as T);
			} catch (e) {
				reject(e);
			}
		});
		s.on("error", (e) => {
			clearTimeout(timer);
			reject(e);
		});
	});
}

/**
 * herdr marks a pi pane "blocked" only when an extension says so on the `herdr:blocked` bus.
 * Every select/confirm/input/editor dialog goes through ctx.ui, so mirroring pi's ui_prompt
 * events makes herdr's sidebar show any extension's question, not just the ones that report it.
 * Counts stay balanced if the asking extension also reports: herdr counts opens and closes.
 */
export function registerHerdrBlocked(pi: ExtensionAPI): void {
	if (!inHerdr()) return;
	const asks = new Set(["select", "confirm", "input", "editor"]);
	pi.on("ui_prompt_start", (e, ctx) => {
		if (ctx.mode === "tui" && asks.has(e.kind)) pi.events.emit("herdr:blocked", { active: true, label: e.title });
	});
	pi.on("ui_prompt_end", (e, ctx) => {
		if (ctx.mode === "tui" && asks.has(e.kind)) pi.events.emit("herdr:blocked", { active: false, label: e.title });
	});
}

const NAMES_KEY = Symbol.for("pilark.herdrNames");
/**
 * `name`: the session's name as herdr was last told, or as pi started. `last`: the update under way. `count`: how many
 * there were. On globalThis, because /new and /resume load the extension again.
 */
type NamesGlobal = typeof globalThis & { [NAMES_KEY]?: { name?: string; last: Promise<unknown>; count: number } };

/** The longest agent name herdr takes. */
const AGENT_NAME_MAX = 32;
/** Letters that Unicode doesn't take apart into a Latin letter and a mark. */
const LETTERS: Record<string, string> = { ß: "ss", æ: "ae", œ: "oe", ø: "o", ł: "l", đ: "d", ð: "d", þ: "th", ı: "i" };

/**
 * A name as a herdr agent name (`[a-z][a-z0-9_-]{0,31}`): "Bug hunt" is `bug-hunt`.
 * Undefined when nothing of it can be written that way.
 */
export function agentName(name: string): string | undefined {
	const slug = name
		.toLowerCase()
		.replace(/[ßæœøłđðþı]/g, (c) => LETTERS[c])
		.normalize("NFKD")
		.replace(/\p{M}/gu, "")
		.replace(/[^a-z0-9_]+/g, "-")
		.replace(/^[-_]+/, "");
	return (/^\d/.test(slug) ? `pi-${slug}` : slug).slice(0, AGENT_NAME_MAX).replace(/[-_]+$/, "") || undefined;
}

/** The names to try for an agent, in order: herdr takes each only once among the live ones. */
function agentNames(name: string | undefined): string[] {
	const base = name && agentName(name);
	if (!base) return [];
	return [base, ...Array.from({ length: 8 }, (_, i) => `${base.slice(0, AGENT_NAME_MAX - 2)}-${i + 2}`)];
}

export interface NameChange {
	/** pi's own pane (HERDR_PANE_ID); still valid after the pane moved. */
	pane: string;
	/** The session's name before and now; undefined: it goes by its folder. */
	from: string | undefined;
	to: string | undefined;
	/** Someone renamed this session. Otherwise pi started or changed sessions, and a tab label you chose stays. */
	renamed: boolean;
	cwd: string;
	/** The agent name Pilark started this pi with (PILARK_AGENT). */
	started?: string;
}

export interface NameOptions {
	call?: typeof herdrCall;
	/** A newer change is waiting: stop looking for the agent. */
	outdated?: () => boolean;
	wait?: (ms: number) => Promise<unknown>;
}

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms).unref());

/**
 * Gives pi's herdr tab and agent the session's name. The agent's name is also its address in herdr, so one you chose
 * stays. So does the label of a tab that other agents share, unless it is this session's last name. Without a name, only
 * what came from the last one goes: the tab is called after the folder again, and the agent has no name.
 */
export async function nameHerdrPane(change: NameChange, { call = herdrCall, outdated = () => false, wait = pause }: NameOptions = {}): Promise<void> {
	const { pane, from, to, renamed, cwd, started } = change;
	const ask = <T>(method: string, params: unknown) => call<T>(method, params, 5000);
	const own = (await ask<{ pane: { pane_id: string; tab_id: string; workspace_id: string } }>("pane.get", { pane_id: pane })).pane;

	const nameTab = async () => {
		const folder = basename(cwd) || cwd;
		const { label } = (await ask<{ tab: { label: string } }>("tab.get", { tab_id: own.tab_id })).tab;
		if (!from || label !== from) {
			if (!to) return;
			// herdr numbers the tabs that nobody named; New session names them after the folder.
			if (!renamed && label !== folder && !/^\d*$/.test(label)) return;
			const { panes } = await ask<{ panes: { pane_id: string; tab_id: string; agent?: string | null }[] }>("pane.list", { workspace_id: own.workspace_id });
			if (panes.some((p) => p.tab_id === own.tab_id && p.pane_id !== own.pane_id && p.agent)) return;
		}
		if (label !== (to ?? folder)) await ask("tab.rename", { tab_id: own.tab_id, label: to ?? folder });
	};

	/** herdr needs a few seconds to see a pi that just started, and then until it can rename one it started itself. */
	const askAgent = async <T>(method: string, params: object) => {
		for (let tries = 0; ; tries++) {
			try {
				return await ask<T>(method, { target: own.pane_id, ...params });
			} catch (e: any) {
				if (!["agent_not_found", "agent_launch_pending"].includes(e?.code) || tries >= 15 || outdated()) throw e;
				await wait(1000);
			}
		}
	};
	const nameAgent = async () => {
		const name = (await askAgent<{ agent: { name?: string | null } }>("agent.get", {})).agent.name ?? undefined;
		const names = agentNames(to);
		const old = !!name && agentNames(from).includes(name);
		if (name && (names.includes(name) || (!old && name !== started))) return;
		for (const next of names) {
			try {
				return void (await askAgent("agent.rename", { name: next }));
			} catch (e: any) {
				if (e?.code !== "agent_name_taken") throw e;
			}
		}
		if (old) await askAgent("agent.rename", { name: null });
	};

	// Each on its own: the tab gets its name also when herdr doesn't know the agent.
	const failed = (await Promise.allSettled([nameTab(), nameAgent()])).find((r) => r.status === "rejected");
	if (failed) throw failed.reason;
}

/** Keeps herdr's names in step with the session's, renamed on the phone or in the terminal. Does nothing outside herdr. */
export function registerHerdrNames(pi: ExtensionAPI, call: typeof herdrCall = herdrCall): void {
	const pane = process.env.HERDR_PANE_ID;
	if (!inHerdr() || !pane) return;
	const names = ((globalThis as NamesGlobal)[NAMES_KEY] ??= { last: Promise.resolve(), count: 0 });
	const follow = (from: string | undefined, to: string | undefined, renamed: boolean, cwd: string) => {
		names.name = to;
		const count = ++names.count;
		const change = { pane, from, to, renamed, cwd, started: process.env.PILARK_AGENT };
		// One after the other, so that the latest name stays. herdr's names are extra: a failure is not the session's.
		names.last = names.last.then(() => nameHerdrPane(change, { call, outdated: () => names.count !== count })).catch(() => {});
	};
	// Only the pi in the pane: one that a tool starts there (`pi -p`) has the same HERDR_PANE_ID.
	pi.on("session_info_changed", (e, ctx) => {
		if (ctx.mode === "tui") follow(names.name, e.name || undefined, true, ctx.cwd);
	});
	pi.on("session_start", (e, ctx) => {
		if (ctx.mode !== "tui") return;
		const name = pi.getSessionName() || undefined;
		// herdr keeps a tab's label when it restarts, but not the agent's name.
		if (e.reason === "startup") {
			names.name = name;
			if (name) follow(name, name, false, ctx.cwd);
		} else if (name !== names.name) follow(names.name, name, false, ctx.cwd);
	});
}

/** Extension arguments a new pi needs to load Pilark when this one was loaded with `-e`. */
export function extensionArgs(argv = process.argv): string[] {
	const pkg = fileURLToPath(new URL("..", import.meta.url));
	for (let i = 0; i < argv.length - 1; i++) {
		if (argv[i] !== "-e" && argv[i] !== "--extension") continue;
		const p = resolve(argv[i + 1]);
		if (p === resolve(pkg) || p.startsWith(resolve(pkg) + "/")) return ["-e", p];
	}
	return []; // installed as a package: every pi loads it
}

export interface ModelRef {
	provider: string;
	id: string;
}

/**
 * The model a phone names, if this computer has it (`available`: pi's models it can sign in to) and `modelArgs` can name
 * it. pi reads `--model <id>` as `<provider>/<id>` first, so an id that spells another model of its provider
 * (OpenRouter's `openrouter/auto` beside `auto`) would start that one.
 */
export function startableModel(wanted: any, available: readonly ModelRef[]): ModelRef | undefined {
	const found = available.find((m) => m.provider === wanted?.provider && m.id === wanted?.id);
	if (!found) return undefined;
	const id = found.id.toLowerCase();
	const taken = available.some((m) => m !== found && m.provider === found.provider && [m.id, `${m.provider}/${m.id}`].some((x) => x.toLowerCase() === id));
	return taken ? undefined : { provider: found.provider, id: found.id };
}

/** pi drops the provider from the front of `--model`: always give it one, or it takes it from an id like `openrouter/free`. */
export function modelArgs(model: ModelRef | undefined): string[] {
	return model ? ["--provider", model.provider, "--model", `${model.provider}/${model.id}`] : [];
}

export interface SpawnRequest {
	cwd: string;
	prompt?: string;
	/** The model to start with; without one, pi takes the default of its settings. */
	model?: ModelRef;
	/** Your answer to whether pi may trust the folder; without one, pi asks in its terminal if it has to. */
	trust?: Trust;
	/** The file of the session to resume; without one, pi starts a new session. */
	session?: string;
	/** Echoed back by the new session (PILARK_SPAWN) so the phone can open it. A resumed one has its own ID. */
	spawnId?: string;
}

/** The folder the phone named, as an absolute path. Throws when there is none. */
export function sessionFolder(folder: string): string {
	const cwd = folder.replace(/^~(?=\/|$)/, process.env.HOME ?? "~");
	if (!isAbsolute(cwd)) throw new Error("choose an absolute folder");
	let isDir = false;
	try {
		isDir = statSync(cwd).isDirectory();
	} catch {}
	if (!isDir) throw new Error(`${cwd} is not a folder on this machine`);
	return cwd;
}

/** How long herdr may take to start pi. */
const START_MS = 60_000;
/** How long the shell of a new tab may be busy with what its startup files run. */
const SHELL_MS = 10_000;
/** Errors of `agent.start` that are sure to mean that nothing runs: herdr refused, or wasn't there to ask. */
const NOTHING_RUNS = /^(agent_pane_busy|agent_pane_not_found|agent_pane_unavailable|agent_name_taken|invalid_\w+|ENOENT|ECONNREFUSED)$/;

/** Whether pi may be running, or still come up, in spite of this error of `spawnPi`: herdr can give up waiting for it. */
export const mayRun = (error: unknown): boolean => !!(error as { mayRun?: true } | undefined)?.mayRun;

/** Starts pi in a pane that was just opened. herdr refuses while the shell runs another program in it, so this asks again. */
async function startAgent(params: { pane_id: string } & Record<string, unknown>, call: typeof herdrCall, wait: (ms: number) => Promise<unknown>): Promise<void> {
	for (let waited = 0; ; waited += 200) {
		try {
			// Longer than herdr's own timeout: its answer says whether pi started.
			return void (await call("agent.start", { ...params, timeout_ms: START_MS }, START_MS + 5000));
		} catch (e: any) {
			// Only when nothing runs yet is it safe to ask again: else pi could start twice.
			if (!NOTHING_RUNS.test(e?.code)) throw Object.assign(e, { mayRun: true });
			if (e.code !== "agent_pane_busy") throw e;
			// The tab stays: that program may wait for you, e.g. for the passphrase of an SSH key.
			if (waited >= SHELL_MS) throw new Error("the shell in the new herdr tab is still busy; look at that tab on your computer");
			await wait(200);
		}
	}
}

/**
 * Opens a tab in the herdr workspace already working in `cwd` (or a new workspace there) and
 * starts pi in it, shared with the phone, optionally with a first prompt or a session to resume.
 */
export async function spawnPi(req: SpawnRequest, call: typeof herdrCall = herdrCall, wait = pause): Promise<{ name: string; paneId: string }> {
	const cwd = sessionFolder(req.cwd);
	const label = basename(cwd) || cwd;
	const suffix = randomId(3).toLowerCase().replace(/[^a-z0-9]/g, "x");
	const name = `${(agentName(label) ?? "pi").slice(0, AGENT_NAME_MAX - 1 - suffix.length)}-${suffix}`;
	// PILARK_AGENT: the new pi may replace this name when its session gets one.
	const env = { ...(req.spawnId === undefined ? {} : { PILARK_SPAWN: req.spawnId }), PILARK_AGENT: name };
	const panes = (await call<{ panes: { cwd?: string | null; workspace_id: string }[] }>("pane.list", {})).panes ?? [];
	const home = panes.find((p) => p.cwd === cwd)?.workspace_id;
	type Created = { root_pane: { pane_id: string } };
	const tab = { cwd, env, label, focus: false };
	const inHome =
		home &&
		(await call<Created>("tab.create", { workspace_id: home, ...tab }).catch((e) => {
			// It closed with its last tab, e.g. when you resume a session you have just closed.
			if (e?.code !== "workspace_not_found") throw e;
		}));
	const created = inHome || (await call<Created>("workspace.create", tab));
	const paneId = created.root_pane.pane_id;
	// A leading dash would be read as a pi flag.
	const raw = req.prompt?.trim();
	const prompt = raw?.startsWith("-") ? ` ${raw}` : raw;
	const params = {
		name,
		kind: "pi",
		pane_id: paneId,
		// The prompt goes before --remote: pi lets a boolean extension flag swallow the next argument.
		args: [...extensionArgs(), ...modelArgs(req.model), ...(req.session ? ["--session", req.session] : []), ...trustArgs(req.trust), ...(prompt ? [prompt] : []), "--remote"],
	};
	await startAgent(params, call, wait);
	return { name, paneId };
}

/**
 * The detached helper that closes this pi's herdr pane once pi has exited: waits up to 10 s for
 * `pid` to end, then `herdr pane close`. Undefined outside herdr.
 */
export function paneCloseHelper(pid: number, env = process.env): string[] | undefined {
	const pane = env.HERDR_PANE_ID;
	if (env.HERDR_ENV !== "1" || !pane) return undefined;
	const script = `
    for _ in $(seq 100); do
      kill -0 "$1" 2>/dev/null || exec herdr pane close "$2"
      sleep 0.1
    done`;
	return ["-c", script, "sh", String(pid), pane];
}

/** Closes this pi's herdr pane (and so its tab, when it is the tab's only pane) after pi exits. Does nothing outside herdr. */
export function closeHerdrPaneAfterExit(): void {
	const args = paneCloseHelper(process.pid);
	if (!args) return;
	const helper = spawn("sh", args, { detached: true, stdio: "ignore" });
	helper.on("error", () => {});
	helper.unref();
}
