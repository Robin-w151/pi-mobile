import assert from "node:assert/strict";
import { test } from "node:test";
import { isWebSearch, WebSearch } from "../src/websearch.ts";

test("web search tools are recognised by name or description", () => {
	for (const name of ["web_search", "source_check", "websearch", "WebSearch", "search_web", "google_search", "bing_search", "brave_web_search", "brave_news_search", "tavily-search", "tavily_research", "kagi_search_fetch", "mcp__exa__web_search_exa", "mcp__exa__search", "mcp__web-search__search"])
		assert.equal(isWebSearch({ name }), true, name);
	for (const [name, description] of [
		["search", "Search the web for current information."],
		["lookup", "Search the web"],
		["ask", "Searches the web and returns a summary"],
		["search", "Search online for recent news"],
		["search_news", "Search for current news on the web"],
		["mcp__my__search", "Runs a web search with my provider"],
	])
		assert.equal(isWebSearch({ name, description }), true, description);
});

test("other searches and web tools are left alone", () => {
	for (const name of ["read", "web_enable", "fetch_content", "get_search_content", "tool_search", "web_fetch", "mcp__github__search_code", "mcp__google_drive__search_files", "mcp__exa__get_contents", "mcp__web-search__fetch_page", "mcp__brave__search_bookmarks"])
		assert.equal(isWebSearch({ name }), false, name);
	for (const [name, description] of [
		["search_docs", "Search the project's docs. Prefer it over web search."],
		["web_fetch", "Fetch a page found by web search"],
		["search_code", "Search the web app's source code"],
		["search_issues", "Search issues in the web client repository"],
		["search_orders", "Search online orders by customer"],
		["mcp__docs__search", "Search the online documentation of our product"],
	])
		assert.equal(isWebSearch({ name, description }), false, description);
});

test("a tool registered while search is off comes back after a resume", () => {
	const entries: any[] = [];
	const host = () => {
		let active: string[] = [];
		const tools: any[] = [];
		const pi: any = {
			getAllTools: () => tools,
			getActiveTools: () => active,
			setActiveTools: (names: string[]) => (active = names),
			appendEntry: (customType: string, data: any) => entries.push({ type: "custom", customType, data }),
		};
		const search = new WebSearch(pi, () => undefined);
		return {
			search,
			load: () => search.load({ sessionManager: { getEntries: () => entries } } as any),
			register: (name: string, on = true) => (tools.push({ name, exposure: "direct" }), on && (active = [...active, name])),
			active: () => active,
		};
	};
	const a = host();
	a.register("web_search");
	a.load();
	assert.equal(entries.length, 0, "nothing chosen, nothing kept");
	a.search.set(false);
	a.register("tavily_search");
	a.search.prepare();
	a.search.prepare();
	assert.equal(entries.length, 2, "kept once more, for the new tool");
	assert.deepEqual(a.active(), []);

	// Resumed with the tools as they were: both inactive.
	const b = host();
	b.register("web_search", false);
	b.register("tavily_search", false);
	b.load();
	assert.equal(b.search.state, false);
	b.search.set(true);
	assert.deepEqual(b.active(), ["web_search", "tavily_search"]);
});

test("with pi-web-access: its loader counts as search, and its own choice of tools doesn't undo yours", () => {
	let active = ["read", "web_enable"];
	const tools = ["read", "web_enable", "web_search", "source_check", "fetch_content"].map((name) => ({ name, exposure: "direct" }));
	const pi: any = { getAllTools: () => tools, getActiveTools: () => active, setActiveTools: (n: string[]) => (active = n), appendEntry: () => {} };
	const search = new WebSearch(pi, () => undefined);
	search.load({ sessionManager: { getEntries: () => [] } } as any);
	search.prepare();
	assert.equal(search.state, true, "pi can load it");
	search.set(false);
	assert.equal(search.state, false);
	// pi calls web_enable all the same.
	active = tools.map((t) => t.name);
	assert.deepEqual([search.blocks("web_search"), search.blocks("source_check"), search.blocks("fetch_content")], [true, true, false]);
	search.prepare();
	assert.deepEqual(active, ["read", "web_enable", "fetch_content"]);
	search.set(true);
	assert.deepEqual(active.slice(3), ["web_search", "source_check"]);

	// Going back: the package puts the tools of then after us.
	search.back();
	active = ["read"];
	assert.equal(search.state, true);
	search.prepare();
	assert.deepEqual(active, ["read", "web_search", "source_check"]);
});
