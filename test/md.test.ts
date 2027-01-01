// Markdown to HTML (web/src/lib/shared/markdown/md.ts).

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { chat, depths, doc, hasDiagram } from "../web/src/lib/shared/markdown/md.ts";
import { scrollable } from "../web/src/lib/shared/markdown/scrollable.ts";

test("chat keeps line breaks; a document's hard-wrapped lines flow", () => {
	assert.equal(chat("one\ntwo"), "<p>one<br>two</p>");
	assert.equal(doc("one\ntwo"), "<p>one two</p>");
	assert.equal(doc("one  \ntwo\\\nthree"), "<p>one<br>two<br>three</p>");
	assert.equal(doc("a **bold\nspan** here"), "<p>a <strong>bold span</strong> here</p>");
});

test("lists nest, and hold code and paragraphs", () => {
	assert.equal(doc("- a\n  - b\n    - c\n- d"), "<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d</li></ul>");
	assert.equal(doc("1. a\n  - b\n2. c"), "<ol><li>a<ul><li>b</li></ul></li><li>c</li></ol>", "two spaces under a number");
	assert.equal(doc("1. a\n  - b\n    - c\n    - d\n2. e"), "<ol><li>a<ul><li>b<ul><li>c</li><li>d</li></ul></li></ul></li><li>e</li></ol>", "and two more under that");
	assert.equal(doc("1. run\n\n   ```sh\n   npm test\n\n     x\n   ```\n2. done"), '<ol><li><p>run</p><pre data-lang="sh"><code>npm test\n\n  x</code></pre></li><li><p>done</p></li></ol>');
	assert.equal(doc("- a\n  wrapped\nlazy\n\nafter"), "<ul><li>a wrapped lazy</li></ul><p>after</p>");
	assert.equal(doc("- a\n\n- b"), "<ul><li><p>a</p></li><li><p>b</p></li></ul>");
	assert.equal(doc("3. c\n4. d"), '<ol start="3"><li>c</li><li>d</li></ol>');
	assert.equal(doc("- a\n\n1. b"), "<ul><li>a</li></ul><ol><li>b</li></ol>");
	assert.equal(doc("- a\n\t- b"), "<ul><li>a<ul><li>b</li></ul></li></ul>", "tabs");
	assert.equal(doc("made in\n2024. Then"), "<p>made in 2024. Then</p>");
	assert.equal(doc("-\n- b"), "<ul><li></li><li>b</li></ul>");
});

test("a diagram's code block says that it is one, also in a message, where no other block names its language", () => {
	for (const f of [chat, doc]) {
		for (const word of ["mermaid", "Mermaid", "mermaid title"]) assert.equal(f(`\`\`\`${word}\nA --> "B"\n\`\`\``), '<pre data-lang="mermaid"><code>A --&gt; &quot;B&quot;</code></pre>', word);
	}
	assert.equal(chat("```python\nx\n```"), "<pre><code>x</code></pre>");
	assert.ok(hasDiagram(chat("a\n\n> ~~~mermaid\n> A\n> ~~~")));
	for (const text of ["```python\nmermaid\n```", 'a data-lang="mermaid" b', '`<pre data-lang="mermaid">`']) assert.ok(!hasDiagram(chat(text)), text);
});

test("a document's code blocks name their language: the first word after the fence", () => {
	const x = (word: string) => `<pre data-lang="${word}"><code>x</code></pre>`;
	const plain = "<pre><code>x</code></pre>";
	assert.equal(doc("```python\nx\n```"), x("python"));
	assert.equal(doc("```  ts title=\"a b\" {1,2}  \nx\n```"), x("ts"), "not what follows it");
	assert.equal(doc("~~~~ c++\tx\nx\n~~~~"), x("c++"), "tildes");
	assert.equal(doc("~~~ `sh`\nx\n~~~"), x("`sh`"));
	assert.equal(doc("```\nx\n```"), plain);
	assert.equal(doc("```  \nx\n```"), plain);
	assert.equal(doc("    x"), plain, "indented");
	assert.equal(doc("---\nx: 1\n---"), '<pre class="md-front"><code>x: 1</code></pre>', "front matter");
	assert.equal(doc("- a\n  - b\n\n    ```go\n    x\n    ```"), `<ul><li><p>a</p><ul><li><p>b</p>${x("go")}</li></ul></li></ul>`, "in a list");
	assert.equal(doc("> ```sql\n> x\n> ```"), `<blockquote>${x("sql")}</blockquote>`, "in a quote");
	assert.equal(doc('```"><img src=x onerror=alert(1)>\nx\n```'), x("&quot;&gt;&lt;img"));
	assert.equal(doc("```'\"&<pre\nx\n```"), x("&#39;&quot;&amp;&lt;pre"));
	for (const info of ["python", " ts more", '"><img src=x onerror=alert(1)>']) assert.equal(chat(`\`\`\`${info}\nx\n\`\`\``), plain, "a message has no use for it");
});

test("task lists", () => {
	assert.equal(
		doc("- [ ] to do\n- [x] done"),
		'<ul><li class="task"><span class="md-box" role="img" aria-label="To do"></span>to do</li><li class="task"><span class="md-box done" role="img" aria-label="Done"></span>done</li></ul>',
	);
});

test("headings, rules, front matter, comments", () => {
	assert.equal(doc("###### six ##"), "<h6>six</h6>");
	assert.equal(doc("Title\n===\nSub\n---"), "<h1>Title</h1><h2>Sub</h2>");
	assert.equal(doc("---\ntitle: a <b>\n---\n# H"), '<pre class="md-front"><code>title: a &lt;b&gt;</code></pre><h1>H</h1>');
	assert.equal(doc("---\n\ntext"), "<hr><p>text</p>");
	assert.equal(doc("<!-- hidden\nmore -->\nseen"), "<p>seen</p>");
	assert.equal(doc("<!-- a --> seen <!-- b -->too"), "<p>seen too</p>", "text beside a comment stays");
	assert.equal(doc("<!-- a -->\n# H"), "<h1>H</h1>");
	assert.equal(doc("one\n\n<!-- never closed\n\ntwo"), "<p>one</p><p>&lt;!-- never closed</p><p>two</p>", "nothing disappears");
	assert.equal(doc("```\n<!-- code -->\n```"), "<pre><code>&lt;!-- code --&gt;</code></pre>");
});

test("contents: a heading sits under the nearest higher one, without gaps", () => {
	assert.deepEqual(depths([1, 2, 3, 2, 1, 2]), [0, 1, 2, 1, 0, 1]);
	assert.deepEqual(depths([2, 2, 4, 3]), [0, 0, 1, 1], "no h1, a skipped level");
	assert.deepEqual(depths([3, 1, 2]), [0, 0, 1], "a small heading first");
	assert.deepEqual(depths([]), []);
});

test("quotes, alerts, tables, code", () => {
	assert.equal(doc("> a\nb\n>\n> - c"), "<blockquote><p>a b</p><ul><li>c</li></ul></blockquote>");
	assert.equal(doc("> [!NOTE]\n> x"), "<blockquote><p><strong>Note</strong></p><p>x</p></blockquote>");
	assert.equal(doc("a | b\n--|:-:\n`x|y` | 1 \\| 2"), "<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td><code>x|y</code></td><td>1 | 2</td></tr></tbody></table>");
	assert.equal(doc("| a |\n|---|\n| `x\\|y`<br>z |"), "<table><thead><tr><th>a</th></tr></thead><tbody><tr><td><code>x|y</code><br>z</td></tr></tbody></table>");
	assert.equal(doc("````md\n```\n````"), '<pre data-lang="md"><code>```</code></pre>');
	assert.equal(doc("p\n\n    code <x>"), "<p>p</p><pre><code>code &lt;x&gt;</code></pre>");
});

test("inline", () => {
	assert.equal(doc("***x*** ~~y~~ snake_case_name 2 * 3 * 4 \\*z\\*"), "<p><strong><em>x</em></strong> <del>y</del> snake_case_name 2 * 3 * 4 *z*</p>");
	assert.equal(doc("`a**b**` ``c`d``"), "<p><code>a**b**</code> <code>c`d</code></p>");
	assert.equal(doc("[**s**](https://x.y/a_(b)?q=1&r=2 \"t\")"), '<p><a href="https://x.y/a_(b)?q=1&amp;r=2" target="_blank" rel="noopener noreferrer"><strong>s</strong></a></p>');
	const a = '<a href="https://x.y" target="_blank" rel="noopener noreferrer">';
	assert.equal(doc("[plan][1], [Plan][], [plan], [other], [a][b]\n\n[1]: https://x.y\n[plan]: <https://x.y> 'T'"), `<p>${a}plan</a>, ${a}Plan</a>, ${a}plan</a>, [other], [a][b]</p>`);
	assert.equal(doc("```\n[1]: https://x.y\n```\n[1]"), "<pre><code>[1]: https://x.y</code></pre><p>[1]</p>");
	assert.equal(doc("[see https://z.w now](https://x.y)"), `<p>${a}see https://z.w now</a></p>`, "no link in a link");
	assert.equal(doc("\\`not code\\`"), "<p>`not code`</p>");
	assert.equal(doc("see https://x.y/a_b_c."), '<p>see <a href="https://x.y/a_b_c" target="_blank" rel="noopener noreferrer">https://x.y/a_b_c</a>.</p>');
	assert.equal(doc("[plan](docs/plan.md) ![a chart](x.png)"), '<p>plan <span class="md-img">Image: a chart</span></p>');
});

test("nothing in the text becomes a tag, attribute or script link", () => {
	for (const f of [chat, doc]) {
		for (const s of [
			"<script>alert(1)</script>",
			"<img src=x onerror=alert(1)>",
			"[x](javascript:alert(1))",
			'[x](https://a" onmouseover="alert(1))',
			'![" onerror="alert(1)](x)',
			"<https://a\"onclick=alert(1)>",
			"```\n</code><script>x</script>\n```",
			'```"><img src=x onerror=alert(1)>\nx\n```',
			"~~~'`<b>\nx\n~~~",
			"| <b> |\n|---|\n| <i onclick=1> |",
			"<!-- <b> <br onclick=1> [r][1]\n\n[1]: https://a\"onclick=alert(1)",
			"- [ ] <u>\n  1. <s>",
			"\u00000\u0000 `<b>` \u00001\u0000",
		]) {
			// Without the tags this file writes, and the text's own escapes, no angle bracket is left.
			const rest = f(s).replace(/<\/?(p|br|a|pre|code|table|thead|tbody|tr|th|td|ul|ol|li|span|strong|em|del|h[1-6]|hr|blockquote)( (href="https:\/\/[^"<>]*"|target="_blank"|rel="noopener noreferrer"|class="[\w -]*"|data-lang="[^"<>]*"|role="img"|aria-label="[\w ]*"|start="\d+"))*>/g, "");
			assert.ok(!/[<>]/.test(rest), `${JSON.stringify(s)} → ${f(s)}`);
		}
	}
});

test("this repo's own documents render, with balanced tags and no stray markers", () => {
	const dirs = ["docs", "designs", "plans", "specs"].map((d) => new URL(`../${d}/`, import.meta.url));
	const files = dirs.flatMap((d) => readdirSync(d).filter((f) => f.endsWith(".md")).map((f) => new URL(f, d)));
	for (const f of [...files, new URL("../README.md", import.meta.url)]) {
		const html = doc(readFileSync(f, "utf8"));
		const open: string[] = [];
		for (const [, end, tag] of html.matchAll(/<(\/?)([a-z][a-z0-9]*)[^>]*>/g)) {
			if (tag === "br" || tag === "hr") continue;
			if (!end) open.push(tag);
			else assert.equal(open.pop(), tag, `${f.pathname}: </${tag}>`);
		}
		assert.deepEqual(open, [], f.pathname);
	}
	// Many markers in one line, deep nesting: no blow-up.
	const t = Date.now();
	doc(`${"*a ".repeat(3000)}\n\n${"`".repeat(3000)}\n\n${"> ".repeat(3000)}x\n\n${"[a](".repeat(3000)}\n\n${"<!-- x\n\n".repeat(20000)}`);
	assert.ok(Date.now() - t < 2000, `took ${Date.now() - t} ms`);
});

test("code and tables can be reached by keyboard, text that looks like them stays text", () => {
	assert.equal(scrollable(chat("```\n<pre>\n```")), '<pre tabindex="0"><code>&lt;pre&gt;</code></pre>');
	assert.equal(scrollable(doc("---\na: 1\n---\nb")), '<pre tabindex="0" class="md-front"><code>a: 1</code></pre><p>b</p>');
	assert.match(scrollable(chat("| a |\n|---|\n| <table> |")), /^<table tabindex="0"><thead>.*<td>&lt;table&gt;<\/td>/);
	assert.equal(scrollable(chat("a <pre> b")), "<p>a &lt;pre&gt; b</p>");
});
