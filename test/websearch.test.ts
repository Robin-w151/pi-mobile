import assert from "node:assert/strict";
import { test } from "node:test";
import { isWebSearch } from "../src/websearch.ts";

test("web search tools are recognised by name or description", () => {
	for (const name of ["web_search", "websearch", "WebSearch", "search_web", "google_search", "brave_web_search", "tavily-search", "kagi_search_fetch", "mcp__exa__web_search_exa", "mcp__exa__search", "mcp__web-search__search"])
		assert.equal(isWebSearch({ name }), true, name);
	assert.equal(isWebSearch({ name: "search", description: "Search the web for current information." }), true);
	assert.equal(isWebSearch({ name: "mcp__my__search", description: "Runs a web search with my provider" }), true);
});

test("other searches and web tools are left alone", () => {
	for (const name of ["read", "tool_search", "web_fetch", "mcp__github__search_code", "mcp__google_drive__search_files", "mcp__exa__get_contents", "mcp__web-search__fetch_page"])
		assert.equal(isWebSearch({ name }), false, name);
	assert.equal(isWebSearch({ name: "search_docs", description: "Search the project's docs. Prefer it over web search." }), false);
	assert.equal(isWebSearch({ name: "web_fetch", description: "Fetch a page found by web search" }), false);
});
