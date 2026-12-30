// Optional herdr integration. Everything here is a no-op unless pi runs inside herdr
// (HERDR_ENV=1 with a socket), so Pilark never depends on herdr.

import { spawn } from "node:child_process";
import { statSync } from "node:fs";
import { createConnection } from "node:net";
import { basename, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { randomId } from "./crypto.ts";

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

const NAME_KEY = Symbol.for("pilark.herdrName");
/** The session name herdr was last told, or started with. On globalThis, because /new and /resume load the extension again. */
type NameGlobal = typeof globalThis & { [NAME_KEY]?: string };

/** The longest agent name herdr takes. */
const AGENT_NAME_MAX = 32;

/**
 * A session name as a herdr agent name (`[a-z][a-z0-9_-]{0,31}`): "Bug hunt" is `bug-hunt`.
 * Undefined when nothing of it can be written that way.
 */
export function agentName(name: string): string | undefined {
	const slug = name
		.toLowerCase()
		.replace(/ß/g, "ss")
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
	/** Someone renamed this session. Otherwise pi changed sessions, and only names that came from `from` follow. */
	renamed: boolean;
	cwd: string;
}

/**
 * Gives pi's herdr tab and agent the session's name. A tab that other agents share keeps its label. Without a name, only
 * labels that came from the last one go: the tab is called after the folder again, and the agent has no name.
 */
export async function nameHerdrPane(change: NameChange, call: typeof herdrCall = herdrCall): Promise<void> {
	const { pane, from, to, renamed, cwd } = change;
	const ask = <T>(method: string, params: unknown) => call<T>(method, params, 5000);
	const own = (await ask<{ pane: { pane_id: string; tab_id: string; workspace_id: string } }>("pane.get", { pane_id: pane })).pane;

	const nameTab = async () => {
		const { panes } = await ask<{ panes: { pane_id: string; tab_id: string; agent?: string | null }[] }>("pane.list", { workspace_id: own.workspace_id });
		if (panes.some((p) => p.tab_id === own.tab_id && p.pane_id !== own.pane_id && p.agent)) return;
		const label = to ?? (basename(cwd) || cwd);
		if (!to || !renamed) {
			const { tab } = await ask<{ tab: { label: string } }>("tab.get", { tab_id: own.tab_id });
			if (!from || tab.label !== from) return; // a label of its own
		}
		await ask("tab.rename", { tab_id: own.tab_id, label });
	};

	const nameAgent = async () => {
		const names = agentNames(to);
		if (!names.length || !renamed) {
			const { agent } = await ask<{ agent: { name?: string | null } }>("agent.get", { target: own.pane_id });
			if (!agent.name || !agentNames(from).includes(agent.name)) return;
			if (!names.length) return void (await ask("agent.rename", { target: own.pane_id, name: null }));
		}
		for (const name of names) {
			try {
				return void (await ask("agent.rename", { target: own.pane_id, name }));
			} catch (e: any) {
				if (e?.code !== "agent_name_taken") throw e;
			}
		}
	};

	// Each on its own: herdr may not know the agent yet, and the tab can still have its name.
	const failed = (await Promise.allSettled([nameTab(), nameAgent()])).find((r) => r.status === "rejected");
	if (failed) throw failed.reason;
}

/** Keeps herdr's names in step with the session's, renamed on the phone or in the terminal. Does nothing outside herdr. */
export function registerHerdrNames(pi: ExtensionAPI, call: typeof herdrCall = herdrCall): void {
	const pane = process.env.HERDR_PANE_ID;
	if (!inHerdr() || !pane) return;
	const g = globalThis as NameGlobal;
	let last: Promise<unknown> = Promise.resolve();
	const follow = (to: string | undefined, renamed: boolean, cwd: string) => {
		const from = g[NAME_KEY];
		g[NAME_KEY] = to;
		if (from === to && !renamed) return;
		// One after the other, so that the latest name stays. herdr's names are extra: a failure is not the session's.
		last = last.then(() => nameHerdrPane({ pane, from, to, renamed, cwd }, call)).catch(() => {});
	};
	// Only the pi in the pane: one that a tool starts there (`pi -p`) has the same HERDR_PANE_ID.
	pi.on("session_info_changed", (e, ctx) => {
		if (ctx.mode === "tui") follow(e.name || undefined, true, ctx.cwd);
	});
	pi.on("session_start", (e, ctx) => {
		if (ctx.mode !== "tui") return;
		const name = pi.getSessionName() || undefined;
		if (e.reason === "startup" || e.reason === "reload") g[NAME_KEY] = name;
		else follow(name, false, ctx.cwd);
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
	/** Echoed back by the new session (PILARK_SPAWN) so the phone can open it. */
	spawnId: string;
}

/**
 * Opens a tab in the herdr workspace already working in `cwd` (or a new workspace there) and
 * starts pi in it, shared with the phone, optionally with a first prompt.
 */
export async function spawnPi(req: SpawnRequest, call: typeof herdrCall = herdrCall): Promise<{ name: string; paneId: string }> {
	const cwd = req.cwd.replace(/^~(?=\/|$)/, process.env.HOME ?? "~");
	if (!isAbsolute(cwd)) throw new Error("choose an absolute folder");
	let isDir = false;
	try {
		isDir = statSync(cwd).isDirectory();
	} catch {}
	if (!isDir) throw new Error(`${cwd} is not a folder on this machine`);

	const env = { PILARK_SPAWN: req.spawnId };
	const label = basename(cwd) || cwd;
	const panes = (await call<{ panes: { cwd?: string | null; workspace_id: string }[] }>("pane.list", {})).panes ?? [];
	const home = panes.find((p) => p.cwd === cwd)?.workspace_id;
	const created = home
		? await call<{ root_pane: { pane_id: string } }>("tab.create", { workspace_id: home, cwd, env, label, focus: false })
		: await call<{ root_pane: { pane_id: string } }>("workspace.create", { cwd, env, label, focus: false });
	const paneId = created.root_pane.pane_id;
	const name = `${label}-${randomId(3).toLowerCase().replace(/[^a-z0-9]/g, "x")}`;
	// A leading dash would be read as a pi flag.
	const raw = req.prompt?.trim();
	const prompt = raw?.startsWith("-") ? ` ${raw}` : raw;
	await call("agent.start", {
		name,
		kind: "pi",
		pane_id: paneId,
		// The prompt goes before --remote: pi lets a boolean extension flag swallow the next argument.
		args: [...extensionArgs(), ...modelArgs(req.model), ...(prompt ? [prompt] : []), "--remote"],
		timeout_ms: 60_000,
	});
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
