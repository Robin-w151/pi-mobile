// How a file is shown, by its name (web/src/lib/documents/kind.ts).

import assert from "node:assert/strict";
import { test } from "node:test";
import { Kind, kindOf } from "../web/src/lib/documents/kind.ts";

test("Markdown, prose that wraps, and everything else as source", () => {
	const names = {
		[Kind.Markdown]: ["plan.md", "README.MD", "a.markdown", "a.mdown", "a.mdx", "notes.txt.md"],
		[Kind.Text]: ["notes.txt", "a.text", "run.log", "RUN.LOG", "a.rst", "a.adoc", "LICENSE", "README", "readme", "NOTICE", "AUTHORS", "CHANGELOG"],
		[Kind.Source]: ["app.ts", "Makefile", "Dockerfile", ".env", "data", "a.xyz", "page.html", "logo.svg", "a.md.ts", "LICENSE.ts", "MY-README", "md", "txt", ""],
	};
	for (const [kind, all] of Object.entries(names)) for (const name of all) assert.equal(kindOf(name), kind, name);
});
