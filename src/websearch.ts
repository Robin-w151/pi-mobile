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
/** Tools that search the web without saying so: pi-web-access checks a claim by searching for it. */
const KNOWN = new Set(["source_check"]);
/** pi-web-access may start with this tool alone: pi calls it to get the search tools. */
const LOADER = "web_enable";
const ENGINE = /\b(brave|bing|exa|tavily|serper|serpapi|searxng|kagi|perplexity|duckduckgo|ddg|firecrawl|linkup|jina)\b/;
/** What a search engine's tool may search besides the web itself; one for e.g. bookmarks or a history is something else. */
const KINDS = /\b(web|news|image|images|video|videos|local|query|tool|api|fetch|advanced|basic|deep|results|(re)?search)\b/g;
/** "Search the web", as the thing searched: not "search the web app's code". */
const DIRECT = /\bsearch(es|ing)? ((the )?(live |public |open )?(web|internet)(?=$|[,;:)]| (for|and|with|using|via|to|by|through|in)\b)|online(?=$|[,;:)]| for\b))/;
/** The same with words between: "search for current news on the web". */
const ABOUT = /\bsearch(es|ing)?\b.{0,40}\bthe (web|internet)(?=$|[,;:)]| (for|with|using|via)\b)|\b(web|internet) search\b/;

const words = (name: string): string =>
	name
		.replace(/([a-z])([A-Z])/g, "$1 $2")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim();

/** Whether a tool searches the web. An MCP tool is called `mcp__<server>__<tool>`; its server's name counts too. */
export function isWebSearch(tool: { name: string; description?: string }): boolean {
	if (KNOWN.has(tool.name)) return true;
	const own = words(tool.name.split("__").at(-1) ?? "");
	const all = words(tool.name);
	// Only its first sentence: later ones also tell it apart from web search.
	const says = (tool.description ?? "").trim().toLowerCase().split(/[.\n]/, 1)[0];
	// Whatever it is called, if that is the first thing it says it does.
	if (says.search(DIRECT) === 0) return true;
	if (!own.includes("search")) return false;
	const engine = ENGINE.test(all) && !own.replace(ENGINE, "").replace(KINDS, "").trim();
	return engine || NAMED.test(all) || DIRECT.test(says) || ABOUT.test(says);
}

interface Choice {
	on: boolean;
	/** The tools it took from the model: to give back, or given back. */
	taken?: string[];
}

export class WebSearch {
	private off = false;
	/** The tools to give back are due again at the next prompt: another extension may choose its own after us. */
	private due = false;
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
		this.taken = new Set(choice?.taken);
		this.due = !this.off;
		this.enforce();
	}

	/** pi went back in the session, and to the tools it had there: the choice holds for the whole session. */
	back(): void {
		this.due = !this.off;
		if (this.off) this.enforce();
		else this.giveBack();
	}

	/** A prompt is about to run: the last word on the tools. */
	prepare(): void {
		if (this.due) this.giveBack();
		this.due = false;
		this.enforce();
	}

	/** On or off; undefined when the session has no web search. */
	get state(): boolean | undefined {
		const tools = this.tools();
		if (!tools.length) return undefined;
		return !this.off && (this.usable(tools) || (this.due && tools.some((t) => this.taken.has(t.name))));
	}

	set(on: boolean): void {
		const tools = this.tools();
		if (!tools.length) throw new Error("this session has no web search");
		if (on) {
			this.off = false;
			this.giveBack();
			// Not switched off here, but by pi's settings or another extension.
			if (!this.usable(tools)) {
				this.activate(tools);
				this.taken = new Set(tools.map((t) => t.name));
			}
		} else {
			// Turned off again, it keeps what it took before.
			if (!this.off) this.taken.clear();
			this.due = false;
			this.off = true;
			this.take();
		}
		this.save();
	}

	/** While off: takes the tools from the model, also those that were registered or activated since. */
	private enforce(): void {
		if (this.off && this.take()) this.save();
	}

	/** Takes the search tools from the model; true if one wasn't taken before. */
	private take(): boolean {
		const search = new Set(this.tools().map((t) => t.name));
		const active = this.pi.getActiveTools();
		const keep = active.filter((name) => !search.has(name));
		if (keep.length === active.length) return false;
		const known = this.taken.size;
		for (const name of active) if (search.has(name)) this.taken.add(name);
		this.pi.setActiveTools(keep);
		return this.taken.size > known;
	}

	private save(): void {
		this.pi.appendEntry<Choice>(WEB_SEARCH_ENTRY, { on: !this.off, taken: [...this.taken] });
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

	/** pi can call one, or get one by itself. Scripts can call `codemode` and `deferred` tools whether they are active or not. */
	private usable(tools: ToolInfo[]): boolean {
		const active = new Set(this.pi.getActiveTools());
		return active.has(LOADER) || tools.some((t) => active.has(t.name) || t.exposure === "codemode" || t.exposure === "deferred");
	}

	private giveBack(): void {
		this.activate(this.tools().filter((t) => this.taken.has(t.name)));
	}

	private activate(tools: ToolInfo[]): void {
		if (tools.length) this.pi.setActiveTools([...new Set([...this.pi.getActiveTools(), ...tools.map((t) => t.name)])]);
	}
}
