// How a file is shown, by its name (web/src/lib/documents/kind.ts).

import assert from "node:assert/strict";
import { test } from "node:test";
import { Kind, kindOf, languageToColour } from "../web/src/lib/documents/kind.ts";

test("Markdown, prose that wraps, and everything else as source", () => {
	const names = {
		[Kind.Markdown]: ["plan.md", "README.MD", "a.markdown", "a.mdown", "a.mdx", "notes.txt.md"],
		[Kind.Text]: ["notes.txt", "a.text", "run.log", "RUN.LOG", "a.rst", "a.adoc", "LICENSE", "README", "readme", "NOTICE", "AUTHORS", "CHANGELOG"],
		[Kind.Source]: ["app.ts", "Makefile", "Dockerfile", ".env", "data", "a.xyz", "page.html", "logo.svg", "a.md.ts", "LICENSE.ts", "MY-README", "md", "txt", ""],
	};
	for (const [kind, all] of Object.entries(names)) for (const name of all) assert.equal(kindOf(name), kind, name);
});

test("source code is coloured by its name, up to 150,000 characters; the rest stays plain", () => {
	const names = { "app.ts": "typescript", "app.py": "python", "App.svelte": "xml", "config.toml": "ini", Dockerfile: "dockerfile", "a.xyz": undefined, "run.log": undefined, "Dockerfile.txt": undefined, "plan.md": undefined };
	for (const [name, language] of Object.entries(names)) assert.equal(languageToColour(name, "a"), language, name);
	assert.equal(languageToColour("app.ts", "a".repeat(150_000)), "typescript");
	assert.equal(languageToColour("app.ts", "a".repeat(150_001)), undefined);
});
