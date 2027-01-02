// Mermaid diagrams (web/src/lib/shared/diagrams/): what the worker draws, and where Mermaid is in the build. How they come
// on the page is checked in a browser: `diagrams` in test/ui/live.mjs.

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { test } from "node:test";
import { draw as drawn } from "../web/src/lib/shared/diagrams/draw.ts";
import type { Look } from "../web/src/lib/shared/diagrams/messages.ts";

const look: Look = { dark: false, font: "-apple-system, \"Segoe UI\", sans-serif", surface: "#fffffe", text: "#17181a", muted: "#5d6066", fill: "#e9effd", soft: "#efefeb", line: "#d0d0c9", note: "#fdf3e4" };
const draw = async (code: string, look: Look) => (await drawn(code, look)).svg;

test("the usual types are drawn", async () => {
	const codes = {
		flowchart: "graph LR\n  A[Read] --> B{Any?}\n  B -->|no| C",
		sequence: "sequenceDiagram\n  Phone->>Hub: hello",
		class: "classDiagram\n  class Hub {\n    +listen()\n  }",
		state: "stateDiagram-v2\n  [*] --> Idle",
		er: "erDiagram\n  PHONE ||--o{ SESSION : shows",
		gantt: "gantt\n  dateFormat YYYY-MM-DD\n  section A\n  One :a, 2026-01-01, 3d",
		pie: 'pie\n  "a" : 1\n  "b" : 2',
		gitGraph: "gitGraph\n  commit\n  branch b\n  commit",
		mindmap: "mindmap\n  root\n    a\n    b",
		timeline: "timeline\n  2026 : one",
	};
	for (const [type, code] of Object.entries(codes)) assert.match((await draw(code, look)) ?? "", /^<svg [^>]*viewBox="/, type);
});

test("in the app's colours, as they are: an image sees no variables of the page", async () => {
	const svg = (await draw("graph LR\n  A --> B", look))!;
	for (const colour of [look.fill, look.text, look.muted]) assert.ok(svg.includes(colour), colour);
	assert.doesNotMatch(svg, /var\(--/);
	assert.match((await draw("graph LR\n  A --> B\n  style A fill:#abcdef", look))!, /#abcdef/, "the code may choose its own");
});

test("what isn't a diagram isn't drawn, and the next one is", async () => {
	for (const code of ["", "nonsense", "graph LR\n  A[Read --> ", `graph LR\n${"  A --> B\n".repeat(10_000)}`]) assert.deepEqual(await drawn(code, look), { failed: false }, code.slice(0, 20));
	assert.ok(await draw("graph LR\n  A --> B", look));
});

test("a diagram can't ask for less strict rules, and its words stay words", async () => {
	const code = (init: string) => `%%{init: ${init}}%%\ngraph LR\n  A["<img src=x onerror=alert(1)><script>alert(2)</script>"] --> B\n  click B "javascript:alert(3)"\n  click A call alert()`;
	for (const init of ["{}", '{"securityLevel": "loose", "htmlLabels": true, "flowchart": {"htmlLabels": true}, "imageLabels": true}']) {
		const svg = (await draw(code(init), look))!;
		assert.ok(svg.includes("&lt;script"), "shown as written");
		assert.doesNotMatch(svg, /<(script|img|image|foreignObject|iframe)\b|\son\w+=|"javascript:/i, init);
	}
});

test("Mermaid is only in the worker's files, and a phone starts it with little of it", () => {
	const dir = new URL("../web/build/_app/immutable/", import.meta.url);
	const scripts = readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(".js"));
	const worker = scripts.filter((f) => /^workers[\\/]mermaid-worker-/.test(f));
	assert.equal(worker.length, 1);
	assert.ok(statSync(new URL(worker[0], dir)).size < 400_000);
	const text = (f: string) => readFileSync(new URL(f, dir), "utf8");
	assert.match(text(worker[0]), /stateDiagram/);
	for (const f of scripts.filter((f) => !/^workers[\\/](mermaid-worker-|chunks)/.test(f))) assert.doesNotMatch(text(f), /stateDiagram/, f);
});

test("the licence file has the notices of every Mermaid package", () => {
	const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
	const ours = read("../web/static/mermaid.LICENSE");
	const packages = ["mermaid", ...readdirSync(new URL("../node_modules/@mermaid-js/", import.meta.url)).map((name) => `@mermaid-js/${name}`)];
	const notices = packages.flatMap((name) => {
		const file = `../node_modules/${name}/THIRD_PARTY_NOTICES`;
		return existsSync(new URL(file, import.meta.url)) ? [[name, read(file)]] : [];
	});
	assert.ok(notices.length > 1);
	for (const [name, text] of notices) for (const [line] of text.matchAll(/^Copyright .*$/gm)) assert.ok(ours.includes(line), `${name}: ${line}`);
});
