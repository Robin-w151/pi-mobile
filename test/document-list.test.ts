// The list of a session's files: its order and its search (web/src/lib/documents/sorting.ts).

import assert from "node:assert/strict";
import { test } from "node:test";
import type { DocumentRow } from "../src/documents.ts";
import { documentGroups, documentMatches, documentSort, type Sort } from "../web/src/lib/documents/sorting.ts";

/** Files as the computer lists them, the latest change first. */
const files = (...paths: string[]): DocumentRow[] =>
	paths.map((path, n) => ({ id: `t${n}`, i: 0, name: path.split("/").at(-1)!, folder: path.split("/").slice(0, -1).join("/"), ts: 1000 - n }));
const shown = (docs: DocumentRow[], sort: Sort) => documentGroups(docs, sort).map((g) => [g.name, ...g.docs.map((d) => (d.folder ? `${d.folder}/${d.name}` : d.name))]);

test("by the latest change, as the computer lists them; by name with numbers in order, then by folder", () => {
	const docs = files("web/app.ts", "plan 10.md", "src/app.ts", "Plan 9.md", "app.ts", "Makefile");
	assert.deepEqual(shown(docs, "recent"), [["", "web/app.ts", "plan 10.md", "src/app.ts", "Plan 9.md", "app.ts", "Makefile"]]);
	assert.deepEqual(shown(docs, "name"), [["", "app.ts", "src/app.ts", "web/app.ts", "Makefile", "Plan 9.md", "plan 10.md"]]);
	assert.equal(docs[0].folder, "web", "the given list stays as it is");
	assert.deepEqual(shown([], "recent"), []);
});

test("by type: Markdown, code, text, in each the latest change first, without empty sections", () => {
	const docs = files("src/b.ts", "run.log", "a.xyz", "docs/plan.md", "LICENSE", "README.md", "Makefile");
	assert.deepEqual(shown(docs, "type"), [
		["Markdown", "docs/plan.md", "README.md"],
		["Code", "src/b.ts", "a.xyz", "Makefile"],
		["Text", "run.log", "LICENSE"],
	]);
	assert.deepEqual(shown(files("run.log", "a.ts"), "type"), [["Code", "a.ts"], ["Text", "run.log"]]);
	assert.deepEqual(shown([], "type"), []);
});

test("the remembered sort, or by the latest change", () => {
	assert.deepEqual(["recent", "name", "type", "status", null, 1].map(documentSort), ["recent", "name", "type", "recent", "recent", "recent"]);
});

test("a search finds every word in the path, name and folder as one", () => {
	const [plan, own] = files("docs/plans/rounding.md", "Makefile");
	for (const q of ["", "  ", "plans/round", "ROUND docs", ".md", "s/r", "docs\\plans"]) assert.ok(documentMatches(plan, q), q);
	for (const q of ["rounding docs/x", ".ts", "/docs", "edited"]) assert.ok(!documentMatches(plan, q), q);
	assert.ok(documentMatches(own, "make") && !documentMatches(own, "/"));
	assert.ok(documentMatches({ ...plan, folder: "docs\\plans" }, "plans/round"));
});
