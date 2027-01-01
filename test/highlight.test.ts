// Coloured code (web/src/lib/shared/highlight/): languages by name, what highlight.js writes, and the worker's time limits.

import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { afterEach, beforeEach, mock, test } from "node:test";
import { highlight } from "../web/src/lib/shared/highlight/highlight.ts";
import { Highlighter } from "../web/src/lib/shared/highlight/highlighter.ts";
import { Language, languageOfFile, languageOfWord } from "../web/src/lib/shared/highlight/languages.ts";
import type { FromHighlighter, HighlightRequest } from "../web/src/lib/shared/highlight/messages.ts";

// ── names ──────────────────────────────────────────────────────────────────────

test("a file's language, by its ending or its whole name", () => {
	const names: Record<Language, string[]> = {
		typescript: ["app.ts", "App.TSX", "a.mts", "a.d.ts", "a.md.ts"],
		javascript: ["a.js", "a.jsx", "a.mjs", "a.cjs"],
		json: ["package.json", "tsconfig.jsonc", ".babelrc"],
		css: ["app.css"],
		scss: ["app.scss"],
		xml: ["index.html", "a.htm", "logo.svg", "pom.xml", "App.svelte", "App.vue"],
		python: ["app.py", "a.pyi"],
		go: ["main.go"],
		rust: ["main.rs"],
		java: ["Main.java"],
		kotlin: ["Main.kt", "build.gradle.kts"],
		swift: ["App.swift"],
		c: ["main.c", "main.h"],
		cpp: ["main.cpp", "main.cc", "main.hpp"],
		csharp: ["Main.cs"],
		php: ["index.php"],
		ruby: ["app.rb", "Gemfile", "Rakefile"],
		bash: ["run.sh", ".bashrc", ".zshrc", ".profile"],
		yaml: ["ci.yml", "ci.yaml"],
		ini: ["config.toml", "setup.ini", ".env", ".env.local", "Cargo.lock"],
		sql: ["schema.sql"],
		dockerfile: ["Dockerfile", "Dockerfile.dev", "api.dockerfile"],
		diff: ["fix.diff", "fix.patch"],
		lua: ["init.lua"],
		makefile: ["Makefile", "makefile", "rules.mk"],
		dart: ["main.dart"],
		graphql: ["schema.graphql", "query.gql"],
		powershell: ["run.ps1"],
		markdown: ["plan.md"],
	};
	for (const [language, all] of Object.entries(names)) for (const name of all) assert.equal(languageOfFile(name), language, name);
	for (const name of ["main.tf", "a.xyz", "data", "yarn.lock", "Gemfile.lock", "ts", "constructor", "a.constructor", ".gitignore", "a.", ".", ""]) assert.equal(languageOfFile(name), undefined, name);
});

test("a code block's language, by the word after its fence", () => {
	const words = { ts: "typescript", TypeScript: "typescript", js: "javascript", sh: "bash", shell: "bash", python: "python", PY: "python", "c++": "cpp", "c#": "csharp", golang: "go", html: "xml", svelte: "xml", toml: "ini", yml: "yaml", docker: "dockerfile", diff: "diff" };
	for (const [word, language] of Object.entries(words)) assert.equal(languageOfWord(word), language, word);
	for (const language of Object.values(Language)) assert.equal(languageOfWord(language), language);
	for (const word of ["mermaid", "text", "", "constructor", '"><img']) assert.equal(languageOfWord(word), undefined, word);
});

// ── what the worker writes ──────────────────────────────────────────────────────

const ENTITIES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#x27;": "'", "&#13;": "\r", "&amp;": "&" };

/** The text a browser shows for it. Fails on any tag that isn't one of highlight.js's own spans, and on an unknown entity. */
function textOf(html: string | undefined): string {
	assert.equal(typeof html, "string");
	const text = html!.replace(/<span class="[\w -]+">|<\/span>/g, "");
	assert.doesNotMatch(text, /[<>\r]/);
	return text.replace(/&[^;\s]*;?/g, (entity) => ENTITIES[entity] ?? assert.fail(`unknown entity ${entity}`));
}

const TS = 'import { a } from "./a.ts";\n\n/** Doc & more. */\nexport class B<T> extends C {\n\tn = 1;\n\tok = (x: T) => `v ${x && true}`;\n}\n';

test("TypeScript gets spans, and its text stays the same", () => {
	const html = highlight(TS, Language.TypeScript);
	for (const cls of ["hljs-keyword", "hljs-string", "hljs-comment", "hljs-number", "hljs-title class_"]) assert.ok(html!.includes(`<span class="${cls}`), cls);
	assert.equal(textOf(html), TS);
});

test("every language is there, and keeps the text and escapes markup, wherever it is", () => {
	assert.equal(Object.keys(Language).length, 29);
	const img = "<img src=x onerror=alert(1)>";
	const codes = [
		img,
		`"${img}"`,
		`// ${img}\n# ${img}\n/* ${img} */\n-- ${img}\n<!-- ${img} -->`,
		`<script>const a = "${img}";</script><style>a { b: "${img}" }</style>`,
		`\`${img}\` \${${img}} {{${img}}}\n\`\`\`html\n${img}\n\`\`\`\n+${img}\n-${img}\n@@ ${img}`,
		`<?php echo '${img}'; ?>${img}</span><span class="x" onclick='y'>&amp;&#13;&lt;`,
		'"never closed <b>\n/* nor this',
		TS,
	];
	for (const language of Object.values(Language)) {
		for (const code of codes) {
			const html = highlight(code, language);
			assert.equal(textOf(html), code, language);
			assert.ok(!html!.includes("<img"), language);
		}
	}
});

test("each language colours its own code", () => {
	const code: Record<Language, string> = {
		typescript: "const a: number = 1;", javascript: "const a = 1;", json: '{"a": 1}', css: "a { color: red }", scss: "$a: 1px;", xml: '<a href="b">c</a>',
		python: "def a(): pass", go: "func main() {}", rust: "fn main() {}", java: "class A {}", kotlin: "fun main() {}", swift: "func a() {}", c: "int main() { return 0; }",
		cpp: "class A {};", csharp: "class A {}", php: "<?php echo 1;", ruby: "def a; end", bash: 'if true; then echo "a"; fi', yaml: "a: 1", ini: "[a]\nb = 1", sql: "SELECT 1",
		dockerfile: "FROM node", diff: "+a\n-b", lua: "local a = 1", makefile: "a: b\n\t$(CC)", dart: "class A {}", graphql: "type A { b: Int }", powershell: "$a = 1", markdown: "# a",
	};
	for (const [language, text] of Object.entries(code)) assert.match(highlight(text, language as Language)!, /<span class="hljs-/, language);
	assert.match(highlight(code.diff, Language.Diff)!, /hljs-addition.*\n.*hljs-deletion/);
});

test("spans without a colour are left out, and what is in them stays", () => {
	const code = "function add(a: string, b = 1) {\n\treturn a.length + Math.max(b, `${b}`);\n}\n";
	const html = highlight(code, Language.TypeScript)!;
	assert.equal(textOf(html), code);
	assert.match(html, /^<span class="hljs-keyword">function<\/span> <span class="hljs-title function_">add<\/span>\(<span class="hljs-attr">a<\/span>: <span class="hljs-built_in">string<\/span>, b = <span class="hljs-number">1<\/span>\) /);
	assert.match(html, /a\.length \+/);
	assert.equal(html.split("<span").length, html.split("</span>").length);
	const css = readFileSync(new URL("../web/src/app.css", import.meta.url), "utf8");
	for (const name of ["property", "params", "function", "operator", "punctuation"]) assert.ok(!css.includes(`.hljs-${name}`), `${name} has a colour, so highlight.ts must keep it`);
});

test("Windows line ends and empty code keep their characters", () => {
	const code = "// a\r\nconst b = `c\r\nd`;\r\n";
	for (const language of Object.values(Language)) {
		assert.equal(textOf(highlight(code, language)), code, language);
		assert.equal(highlight("", language), "", language);
	}
});

// ── the worker ─────────────────────────────────────────────────────────────────

class FakeWorker {
	onmessage: ((e: { data: FromHighlighter }) => void) | null = null;
	onerror: ((e: { preventDefault: () => void }) => void) | null = null;
	asked: HighlightRequest[] = [];
	ended = false;
	postMessage(request: HighlightRequest) {
		this.asked.push(request);
	}
	terminate() {
		this.ended = true;
	}
	ready() {
		this.onmessage!({ data: { kind: "ready" } });
	}
	/** Answers its newest request, or a given one. */
	answer(html?: string, id = this.asked.at(-1)!.id) {
		this.onmessage!({ data: { kind: "answer", id, html } });
	}
	/** Returns whether the page kept the error from its own handlers. */
	fail() {
		let handled = false;
		this.onerror!({ preventDefault: () => (handled = true) });
		return handled;
	}
}

function setup() {
	const workers: FakeWorker[] = [];
	const highlighter = new Highlighter(() => {
		const worker = new FakeWorker();
		workers.push(worker);
		return worker as unknown as Worker;
	});
	/** Asks, and notes the answer when it comes: `answers[code]`. */
	const answers: Record<string, string | undefined | null> = {};
	const ask = (code: string) => void highlighter.highlight(code, Language.TypeScript).then((html) => (answers[code] = html));
	return { workers, highlighter, answers, ask };
}
/** Lets the promises settle. */
const settle = () => new Promise((r) => setImmediate(r));
const after = async (ms: number) => {
	mock.timers.tick(ms);
	await settle();
};

beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
afterEach(() => mock.timers.reset());

test("an unknown language gets nothing, and starts no worker", async () => {
	const { highlighter, workers } = setup();
	assert.equal(await highlighter.highlight("a", languageOfFile("a.xyz")), undefined);
	assert.equal(workers.length, 0);
});

test("one worker answers all requests, one after the other", async () => {
	const { workers, answers, ask } = setup();
	assert.equal(workers.length, 0);
	ask("a");
	ask("b");
	const [worker] = workers;
	assert.equal(worker.asked.length, 0);
	worker.ready();
	assert.deepEqual(worker.asked.map((r) => r.code), ["a"]);
	worker.answer("A");
	assert.deepEqual(worker.asked.map((r) => r.code), ["a", "b"]);
	worker.answer("late", worker.asked[0].id);
	await settle();
	assert.deepEqual(answers, { a: "A" }, "an answer belongs to its request");
	worker.answer();
	ask("c");
	worker.answer("C");
	await after(60_000);
	assert.deepEqual(answers, { a: "A", b: undefined, c: "C" });
	assert.equal(workers.length, 1);
	assert.equal(worker.ended, false, "it stays for later");
});

test("a worker that doesn't answer is ended after 5 seconds, and a new one takes the others", async () => {
	const { workers, answers, ask } = setup();
	ask("stuck");
	ask("b");
	workers[0].ready();
	await after(4_999);
	assert.deepEqual(answers, {});
	await after(1);
	assert.deepEqual(Object.keys(answers), ["stuck"]);
	assert.equal(answers.stuck, undefined);
	assert.ok(workers[0].ended);
	assert.equal(workers.length, 2);
	workers[0].answer("too late");
	workers[1].ready();
	assert.deepEqual(workers[1].asked.map((r) => r.code), ["b"]);
	workers[1].answer("B");
	await settle();
	assert.equal(answers.b, "B");
});

test("the 5 seconds count for each request from when the worker starts on it", async () => {
	const { workers, answers, ask } = setup();
	ask("a");
	ask("b");
	workers[0].ready();
	await after(4_000);
	workers[0].answer("A");
	await after(4_000);
	workers[0].answer("B");
	await settle();
	assert.deepEqual(answers, { a: "A", b: "B" });
});

test("a worker that loads for 10 seconds still answers", async () => {
	const { workers, answers, ask } = setup();
	ask("a");
	await after(10_000);
	workers[0].ready();
	workers[0].answer("A");
	await settle();
	assert.deepEqual(answers, { a: "A" });
});

test("a worker that isn't ready after 30 seconds: those who wait get null, the next request starts a new one", async () => {
	const { workers, answers, ask } = setup();
	ask("a");
	await after(20_000);
	ask("b");
	await after(9_999);
	assert.deepEqual(Object.keys(answers), []);
	await after(1);
	assert.deepEqual({ ...answers }, { a: null, b: null });
	assert.ok(workers[0].ended);
	assert.equal(workers.length, 1, "nobody waits, so none is started");
	ask("c");
	assert.equal(workers.length, 2);
	workers[1].ready();
	workers[1].answer("C");
	await settle();
	assert.equal(answers.c, "C");
});

test("a worker that fails to load, or can't be made, gives null, one that fails while it works nothing, and the next request tries again", async () => {
	const { workers, answers, ask } = setup();
	ask("a");
	assert.ok(workers[0].fail(), "not an error of the page");
	await settle();
	assert.deepEqual({ ...answers }, { a: null });
	ask("b");
	workers[1].ready();
	assert.ok(workers[1].fail(), "while it works, too");
	await settle();
	assert.deepEqual({ ...answers }, { a: null, b: undefined });
	ask("c");
	workers[2].ready();
	workers[2].answer("C");
	await settle();
	assert.equal(answers.c, "C");

	let tries = 0;
	const broken = new Highlighter(() => {
		tries++;
		throw new Error("no workers here");
	});
	assert.equal(await broken.highlight("a", Language.TypeScript), null);
	assert.equal(await broken.highlight("a", Language.TypeScript), null);
	assert.equal(tries, 2);
});

// ── the build and the colours ───────────────────────────────────────────────────

test("highlight.js is only in the worker's file, which stays small", () => {
	const dir = new URL("../web/build/_app/immutable/", import.meta.url);
	const scripts = readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(".js"));
	// The other worker is that of the diagrams (test/diagrams.test.ts).
	const [workers, others] = [scripts.filter((f) => /^workers[\\/]worker-/.test(f)), scripts.filter((f) => !/^workers[\\/]/.test(f))];
	assert.equal(workers.length, 1);
	assert.ok(others.length > 0);
	const text = (f: string) => readFileSync(new URL(f, dir), "utf8");
	// The prefix of its classes.
	assert.match(text(workers[0]), /hljs-/);
	for (const f of others) assert.doesNotMatch(text(f), /hljs-/, f);
	assert.ok(statSync(new URL(workers[0], dir)).size < 200_000);
});

test("each colour of code has a contrast of at least 4.5:1 on what code stands on, in light and dark", () => {
	const css = readFileSync(new URL("../web/src/app.css", import.meta.url), "utf8");
	const value = (token: string) => new RegExp(`^\\t--${token}: (#[0-9a-f]{6});`, "m").exec(css)?.[1] ?? assert.fail(`no --${token}`);
	const light = (hex: string) => {
		const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	const contrast = (a: string, b: string) => {
		const [x, y] = [light(a), light(b)].sort((m, n) => n - m);
		return (x + 0.05) / (y + 0.05);
	};
	const colours = [...new Set([...css.matchAll(/^\t--(hl-[a-z]+):/gm)].map((m) => m[1]))];
	assert.equal(colours.length, 6);
	for (const theme of ["", "d-"]) {
		for (const colour of [...colours, "add-ink", "del-ink", "text"]) {
			for (const ground of ["surface", "code-bg"]) {
				const ratio = contrast(value(theme + colour), value(theme + ground));
				assert.ok(ratio >= 4.5, `--${theme}${colour} on --${theme}${ground}: ${ratio.toFixed(2)}`);
			}
		}
	}
	for (const colour of colours) assert.ok(css.includes(`--${colour}: var(--d-${colour});`), `--${colour} is mapped in dark`);
});
