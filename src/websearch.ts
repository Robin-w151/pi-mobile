// Web search on or off for a session, whichever extension or MCP server provides it.
//
// pi has no web search of its own, so its tools are recognised by what they are called and say they do. Off takes them
// from the model and refuses calls that still come (from codemode scripts, or for a tool registered late). The choice
// is kept in the session, so it survives a reload and a resume; a new session starts with search on.

import type { ExtensionAPI, ExtensionContext, ToolInfo } from "@earendil-works/pi-coding-agent";

/** The session entry that keeps the choice; the last one counts. */
export const WEB_SEARCH_ENTRY = "pi-mobile.web-search";
export const WEB_SEARCH_OFF = "Web search is turned off for this session. Don't look for another way to search the web; continue without it, or say what you would have looked up.";

const NAMED = /\bweb ?search|\bsearch (the )?(web|internet|online)\b|\b(internet|online|google) search\b/;
const ENGINE = /\b(brave|exa|tavily|serper|serpapi|searxng|kagi|perplexity|duckduckgo|ddg|firecrawl|linkup|jina)\b/;
const DESCRIBED = /\bsearch(es|ing)?\b.{0,40}\b(the web|the internet|online)\b|\b(web|internet) search\b/i;

const words = (name: string): string =>
	name
		.replace(/([a-z])([A-Z])/g, "$1 $2")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim();

/** Whether a tool searches the web. An MCP tool is called `mcp__<server>__<tool>`; its server's name counts too. */
export function isWebSearch(tool: { name: string; description?: string }): boolean {
	const own = words(tool.name.split("__").at(-1) ?? "");
	if (!own.includes("search")) return false;
	const all = words(tool.name);
	// Only its first sentence: later ones also tell it apart from web search.
	const says = (tool.description ?? "").trim().split(/[.\n]/, 1)[0];
	return NAMED.test(all) || ENGINE.test(all) || DESCRIBED.test(says);
}

interface Choice {
	on: boolean;
	/** The tools it took from the model, to give back. */
	taken?: string[];
}

export class WebSearch {
	private off = false;
	private taken = new Set<string>();
	private readonly pi: ExtensionAPI;
	/** Tools the user names in the config, for those that aren't recognised. */
	private readonly named: () => string[] | undefined;

	constructor(pi: ExtensionAPI, named: () => string[] | undefined) {
		this.pi = pi;
		this.named = named;
	}

	/** A session started, or was resumed or reloaded: what was chosen in it. */
	load(ctx: ExtensionContext): void {
		const entries = ctx.sessionManager.getEntries() as { type: string; customType?: string; data?: Choice }[];
		const choice = entries.findLast((e) => e.type === "custom" && e.customType === WEB_SEARCH_ENTRY)?.data;
		this.off = choice?.on === false;
		this.taken = new Set(this.off ? choice?.taken : []);
		this.enforce();
	}

	/** On or off; undefined when the session has no web search. */
	get state(): boolean | undefined {
		const tools = this.tools();
		if (!tools.length) return undefined;
		return !this.off && this.usable(tools);
	}

	set(on: boolean): void {
		const tools = this.tools();
		if (!tools.length) throw new Error("this session has no web search");
		this.off = !on;
		if (on) {
			this.activate(tools.filter((t) => this.taken.has(t.name)));
			// Not switched off here, but by pi's settings or another extension.
			if (!this.usable(tools)) this.activate(tools);
			this.taken.clear();
		} else this.enforce();
		this.pi.appendEntry<Choice>(WEB_SEARCH_ENTRY, on ? { on } : { on, taken: [...this.taken] });
	}

	/** While off: takes the tools from the model, also those that were registered or activated since. */
	enforce(): void {
		if (!this.off) return;
		const search = new Set(this.tools().map((t) => t.name));
		const active = this.pi.getActiveTools();
		const keep = active.filter((name) => !search.has(name));
		if (keep.length === active.length) return;
		for (const name of active) if (search.has(name)) this.taken.add(name);
		this.pi.setActiveTools(keep);
	}

	/** Whether a call must not run. */
	blocks(tool: string): boolean {
		return this.off && this.tools().some((t) => t.name === tool);
	}

	private tools(): ToolInfo[] {
		const named = this.named();
		const extra = new Set(Array.isArray(named) ? named : []);
		return this.pi.getAllTools().filter((t) => t.exposure !== "hidden" && (extra.has(t.name) || isWebSearch(t)));
	}

	/** Scripts can call `codemode` and `deferred` tools whether they are active or not. */
	private usable(tools: ToolInfo[]): boolean {
		const active = new Set(this.pi.getActiveTools());
		return tools.some((t) => active.has(t.name) || t.exposure === "codemode" || t.exposure === "deferred");
	}

	private activate(tools: ToolInfo[]): void {
		if (tools.length) this.pi.setActiveTools([...new Set([...this.pi.getActiveTools(), ...tools.map((t) => t.name)])]);
	}
}
