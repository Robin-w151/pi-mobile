// Markdown to HTML.
// Everything from the text is escaped; only the tags written here reach the page. No DOM.
//
// chat() is for messages: small, and a line break stays a line break. doc() is for the files pi writes:
// hard-wrapped paragraphs flow, lists nest and hold code, plus task lists, front matter and the rest.

function esc(s: unknown): string {
	return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** What a diagram's code block has as its language. */
const DIAGRAM = "mermaid";
const isDiagram = (word: string) => word.toLowerCase() === DIAGRAM;
/** The diagrams' code blocks in what chat() and doc() write. */
export const DIAGRAMS = `pre[data-lang="${DIAGRAM}"]`;
/** Whether `html`, from chat(), has a diagram. In it, `data-lang` is never text: that would be escaped. */
export const hasDiagram = (html: string): boolean => html.includes(` data-lang="${DIAGRAM}"`);

// ── chat ───────────────────────────────────────────────────────────────────────
function inline(s: string): string {
	const codes: string[] = [];
	s = s.replace(/`([^`\n]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
	s = esc(s)
		.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
		.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, "$1<em>$2</em>")
		.replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,;:!?]|$)/g, "$1<em>$2</em>")
		.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
		.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
	return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[+i])}</code>`);
}
export function chat(src: string): string {
	const out: string[] = [];
	const lines = src.replace(/\r\n/g, "\n").split("\n");
	let i = 0;
	let para: string[] = [];
	const flush = () => {
		if (para.length) out.push(`<p>${para.map(inline).join("<br>")}</p>`);
		para = [];
	};
	while (i < lines.length) {
		const line = lines[i];
		const fence = /^\s*(```+|~~~+)\s*([\w+-]*)/.exec(line);
		if (fence) {
			flush();
			const close = fence[1];
			const body = [];
			i++;
			while (i < lines.length && !lines[i].trim().startsWith(close)) body.push(lines[i++]);
			i++;
			// Only diagrams are drawn in a message (shared/diagrams/), so only they say what they are.
			out.push(`<pre${isDiagram(fence[2]) ? ` data-lang="${DIAGRAM}"` : ""}><code>${esc(body.join("\n"))}</code></pre>`);
			continue;
		}
		const h = /^(#{1,4})\s+(.*)$/.exec(line);
		if (h) {
			flush();
			out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
			i++;
			continue;
		}
		if (/^\s*(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/.test(line)) {
			flush();
			out.push("<hr>");
			i++;
			continue;
		}
		if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
			flush();
			const row = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => inline(c.trim()));
			const head = row(line);
			i += 2;
			const rows: string[][] = [];
			while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(row(lines[i++]));
			out.push(
				`<table><thead><tr>${head.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${rows
					.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`)
					.join("")}</tbody></table>`,
			);
			continue;
		}
		const list = /^\s*([-*+]|\d+[.)])\s+/.exec(line);
		if (list) {
			flush();
			const ordered = /\d/.test(list[1]);
			const items: string[] = [];
			while (i < lines.length) {
				const m = /^\s*([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]);
				if (m) items.push(m[2]);
				else if (/^\s{2,}\S/.test(lines[i]) && items.length) items[items.length - 1] += ` ${lines[i].trim()}`;
				else break;
				i++;
			}
			const tag = ordered ? "ol" : "ul";
			out.push(`<${tag}>${items.map((t) => `<li>${inline(t)}</li>`).join("")}</${tag}>`);
			continue;
		}
		if (/^\s*>/.test(line)) {
			flush();
			const q: string[] = [];
			while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ""));
			out.push(`<blockquote>${chat(q.join("\n"))}</blockquote>`);
			continue;
		}
		if (!line.trim()) {
			flush();
			i++;
			continue;
		}
		para.push(line);
		i++;
	}
	flush();
	return out.join("");
}

// ── documents ──────────────────────────────────────────────────────────────────
const link = (href: string, html: string) => `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${html}</a>`;

/** The document's link definitions (`[id]: url`), by id; set by doc(). */
let refs = new Map<string, string>();
const refId = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
const REF = /^ {0,3}\[(?!\^)([^\][]+)\]:\s+<?([^\s<>]+)>?(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*$/;

/** One run of text. Finished pieces are set aside as \0n\0 while the rest is escaped and formatted. */
function docInline(src: string): string {
	const kept: string[] = [];
	const keep = (html: string) => `\u0000${kept.push(html) - 1}\u0000`;
	const linked = (text: string, href: string) => {
		// Other files and headings can't be opened from here: keep the words, not a dead link.
		if (!/^(https?:\/\/|mailto:)/i.test(href)) return text;
		const [open, close] = link(href, "\u0001").split("\u0001");
		// An address in the words is part of this link, not one of its own.
		return keep(open) + text.replace(/<?(https?:\/\/[^\s<>*\u0000]+)>?/g, (_, u) => keep(esc(u))) + keep(close);
	};
	/** `[words][id]`, `[id][]` and `[id]`, where the document defines the id. */
	const byRef = (all: string, text: string, id: string | undefined) => {
		const href = refs.get(refId(id || text));
		const nested = [...text.matchAll(/\u0000(\d+)\u0000/g)].some(([, i]) => kept[+i]?.startsWith("<a "));
		return href === undefined || nested ? all : linked(text, href);
	};
	let s = src
		.replace(/(?<![`\\])(`+)(?!`)(.+?)(?<!`)\1(?!`)/g, (_, _t, c) => keep(`<code>${esc(/^ .*\S.* $/.test(c) ? c.slice(1, -1) : c)}</code>`))
		.replace(/\\([!-/:-@[-`{-~])/g, (_, c) => keep(esc(c)))
		.replace(/<!--.*?-->/g, "")
		.replace(/<br\s*\/?>/gi, () => keep("<br>"))
		// The phone has no way to fetch a document's images: say what is there.
		.replace(/!\[([^\]\u0000]*)\]\([^)\u0000]*\)/g, (_, alt) => keep(`<span class="md-img">Image${alt.trim() ? `: ${esc(alt.trim())}` : ""}</span>`))
		.replace(/\[([^\][]+)\]\(\s*<?([^\s()<>\u0000]*(?:\([^\s()<>\u0000]*\)[^\s()<>\u0000]*)*)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g, (_, text, href) => linked(text, href))
		.replace(/\[([^\][]+)\](?:\[([^\][]*)\])?/g, byRef)
		.replace(/<(https?:\/\/[^\s<>\u0000]+)>/g, (_, u) => keep(link(u, esc(u))))
		.replace(/(^|[\s(])(https?:\/\/[^\s<>)\u0000]*[^\s<>).,;:!?*_'"\u0000])/g, (_, b, u) => b + keep(link(u, esc(u))));
	s = esc(s)
		.replace(/\*\*(?=\S)(.+?\*?)(?<=\S)\*\*/g, "<strong>$1</strong>")
		.replace(/(?<![\p{L}\p{N}_])__(?=\S)(.+?)(?<=\S)__(?![\p{L}\p{N}_])/gu, "<strong>$1</strong>")
		.replace(/\*(?=[^\s*])([^*]+?)(?<=\S)\*/g, "<em>$1</em>")
		.replace(/(?<![\p{L}\p{N}_])_(?=[^\s_])([^_]+?)(?<=\S)_(?![\p{L}\p{N}_])/gu, "<em>$1</em>")
		.replace(/~~(?=\S)(.+?)(?<=\S)~~/g, "<del>$1</del>");
	const back = (t: string): string => t.replace(/\u0000(\d+)\u0000/g, (_, i) => back(kept[+i] ?? ""));
	return back(s);
}

const FENCE = /^ {0,3}(`{3,}(?!.*`)|~{3,})/;
const HEADING = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/;
const RULE = /^ {0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;
const ITEM = /^( *)([-*+]|\d{1,9}[.)])(?:( +)(.*)|)$/;
const QUOTE = /^ {0,3}>/;
const DIVIDER = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const indentOf = (l: string) => /^ */.exec(l)![0].length;
const outdent = (l: string, n: number) => l.slice(Math.min(n, indentOf(l)));
const isTable = (lines: string[], i: number) => lines[i].includes("|") && i + 1 < lines.length && lines[i + 1].includes("|") && DIVIDER.test(lines[i + 1]);
/** Whether a line ends the paragraph above it. A number only starts a list there from 1: "in\n2024. Then". */
function interrupts(lines: string[], i: number): boolean {
	const l = lines[i];
	const item = ITEM.exec(l);
	return FENCE.test(l) || HEADING.test(l) || RULE.test(l) || QUOTE.test(l) || isTable(lines, i) || (!!item?.[4] && (!/\d/.test(item[2]) || parseInt(item[2], 10) === 1));
}
/** A table row's cells; `\|` and a | in code don't split. */
function cells(line: string): string[] {
	const out = [""];
	for (const [t] of line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").matchAll(/\\\||`[^`]*`|[\s\S]/g)) {
		if (t === "|") out.push("");
		else out[out.length - 1] += t.replaceAll("\\|", "|");
	}
	return out.map((c) => c.trim());
}

/** `tight`: in a list without blank lines, whose words aren't paragraphs. */
function blocks(lines: string[], depth: number, tight?: boolean): string {
	const out: string[] = [];
	let i = 0;
	let unclosed = false; // a comment without an end was seen: no later one has an end either
	while (i < lines.length) {
		const line = lines[i];
		if (!line.trim()) {
			i++;
			continue;
		}
		const fence = FENCE.exec(line);
		if (fence) {
			const [start, mark] = fence;
			// The first word after the fence: the code's language, for documents/Formatted.svelte.
			const [first] = line.slice(start.length).trim().split(/\s/);
			const word = isDiagram(first) ? DIAGRAM : first;
			const end = new RegExp(`^ {0,3}${mark[0]}{${mark.length},}\\s*$`);
			const body: string[] = [];
			for (i++; i < lines.length && !end.test(lines[i]); i++) body.push(outdent(lines[i], indentOf(line)));
			i++;
			out.push(`<pre${word ? ` data-lang="${esc(word)}"` : ""}><code>${esc(body.join("\n"))}</code></pre>`);
			continue;
		}
		if (indentOf(line) >= 4) {
			const body: string[] = [];
			while (i < lines.length && (!lines[i].trim() || indentOf(lines[i]) >= 4)) body.push(outdent(lines[i++], 4));
			out.push(`<pre><code>${esc(body.join("\n").trimEnd())}</code></pre>`);
			continue;
		}
		if (!unclosed && /^ {0,3}<!--/.test(line)) {
			let end = i;
			let at = line.indexOf("-->", line.indexOf("<!--") + 4);
			while (at < 0 && ++end < lines.length) at = lines[end].indexOf("-->");
			if (at >= 0) {
				// What follows the comment on its last line is text.
				lines[end] = lines[end].slice(at + 3).trimStart();
				i = end;
				continue;
			}
			unclosed = true; // shown as text: better too much than a document that silently stops
		}
		const ref = REF.exec(line);
		if (ref && refs.has(refId(ref[1]))) {
			i++;
			continue;
		}
		const h = HEADING.exec(line);
		if (h) {
			out.push(`<h${h[1].length}>${docInline(h[2] ?? "")}</h${h[1].length}>`);
			i++;
			continue;
		}
		if (RULE.test(line)) {
			out.push("<hr>");
			i++;
			continue;
		}
		if (isTable(lines, i)) {
			const head = cells(line);
			const tr = (tag: string, row: string[]) => `<tr>${head.map((_, c) => `<${tag}>${docInline(row[c] ?? "")}</${tag}>`).join("")}</tr>`;
			const rows: string[][] = [];
			for (i += 2; i < lines.length && lines[i].trim() && lines[i].includes("|"); i++) rows.push(cells(lines[i]));
			out.push(`<table><thead>${tr("th", head)}</thead><tbody>${rows.map((r) => tr("td", r)).join("")}</tbody></table>`);
			continue;
		}
		if (QUOTE.test(line) && depth < 20) {
			const q: string[] = [];
			while (i < lines.length && (QUOTE.test(lines[i]) || (q.at(-1)?.trim() && lines[i].trim() && !interrupts(lines, i)))) q.push(lines[i++].replace(/^ {0,3}> ?/, ""));
			// GitHub's alerts: "> [!NOTE]" above the words.
			const alert = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i.exec(q[0]);
			if (alert) q[0] = "";
			const kind = alert && alert[1][0].toUpperCase() + alert[1].slice(1).toLowerCase();
			out.push(`<blockquote>${kind ? `<p><strong>${kind}</strong></p>` : ""}${blocks(q, depth + 1)}</blockquote>`);
			continue;
		}
		if (ITEM.test(line) && depth < 20) {
			const [html, next] = list(lines, i, depth);
			out.push(html);
			i = next;
			continue;
		}
		const para = [line];
		let level = 0;
		for (i++; i < lines.length && lines[i].trim(); i++) {
			const under = /^ {0,3}(=+|-+)\s*$/.exec(lines[i]);
			if (under) {
				level = under[1][0] === "=" ? 1 : 2;
				i++;
				break;
			}
			if (interrupts(lines, i)) break;
			para.push(lines[i]);
		}
		// Lines flow together; two spaces or a backslash at the end of one break it.
		const text = para.map((l, n) => (n === para.length - 1 ? l.trim() : l.trimStart().replace(/(?: {2,}|\\)$/, "\u0001").replace(/ $/, ""))).join(" ");
		const html = docInline(text).replace(/\u0001 ?/g, "<br>");
		out.push(level ? `<h${level}>${html}</h${level}>` : tight ? html : `<p>${html}</p>`);
	}
	return out.join("");
}

/** The list starting at line `i`, and the line after it. */
function list(lines: string[], i: number, depth: number): [html: string, next: number] {
	const [, pad, first] = ITEM.exec(lines[i])!;
	const kind = (mark: string) => (/\d/.test(mark) ? mark.at(-1) : mark);
	const items: string[][] = [];
	let loose = false;
	while (i < lines.length) {
		const m = ITEM.exec(lines[i]);
		if (!m || kind(m[2]) !== kind(first) || Math.abs(m[1].length - pad.length) > 1 || RULE.test(lines[i])) break;
		// Where the item's own text starts; what is indented as far belongs to it.
		let own = m[1].length + m[2].length + (m[3] && m[3].length <= 4 ? m[3].length : 1);
		const body = [(m[3] && m[3].length > 4 ? m[3].slice(1) : "") + (m[4] ?? "")];
		let blank = false;
		let fence: string | null = null;
		for (i++; i < lines.length; i++) {
			const l = lines[i];
			if (!l.trim()) {
				blank = true;
				body.push("");
				continue;
			}
			const deep = indentOf(l);
			// A nested list is often indented less than the rule asks (two spaces under "1. ").
			const nested = !fence && deep > m[1].length + 1 && ITEM.test(l);
			if (deep < own && !nested && !(fence && deep > m[1].length) && (blank || fence || interrupts(lines, i) || ITEM.test(l))) break;
			if (blank && !fence && !nested) loose = true;
			blank = false;
			if (nested && deep < own) own = deep; // the rest of the item is indented as little
			const inner = outdent(l, own);
			body.push(inner);
			const f = FENCE.exec(inner)?.[1];
			if (!fence && f) fence = f;
			else if (fence && f && f[0] === fence[0] && f.length >= fence.length && !inner.trim().slice(f.length)) fence = null;
		}
		items.push(body);
		// A blank line between two items spaces the whole list.
		const next = blank && i < lines.length ? ITEM.exec(lines[i]) : null;
		if (next && kind(next[2]) === kind(first) && Math.abs(next[1].length - pad.length) <= 1) loose = true;
	}
	const html = items.map((body) => {
		const task = /^\[([ xX])\]\s+/.exec(body[0]);
		if (!task) return `<li>${blocks(body, depth + 1, !loose)}</li>`;
		body[0] = body[0].slice(task[0].length);
		const done = task[1] !== " ";
		return `<li class="task"><span class="md-box${done ? " done" : ""}" role="img" aria-label="${done ? "Done" : "To do"}"></span>${blocks(body, depth + 1, !loose)}</li>`;
	});
	const ordered = /\d/.test(first);
	const start = ordered ? parseInt(first, 10) : 1;
	return [ordered ? `<ol${start === 1 ? "" : ` start="${start}"`}>${html.join("")}</ol>` : `<ul>${html.join("")}</ul>`, i];
}

export function doc(src: string): string {
	const lines = src
		.replace(/^\uFEFF/, "")
		.replace(/[\u0000\u0001]/g, "")
		.replace(/\r\n?/g, "\n")
		.split("\n")
		.map((l) => l.replace(/^[ \t]+/, (w) => w.replace(/\t/g, "    ")));
	let front = "";
	if (lines[0].trimEnd() === "---" && /^[\w-]+\s*:/.test(lines[1] ?? "")) {
		const end = lines.findIndex((l, n) => n > 0 && /^(---|\.\.\.)\s*$/.test(l));
		if (end > 0) front = `<pre class="md-front"><code>${esc(lines.splice(0, end + 1).slice(1, -1).join("\n"))}</code></pre>`;
	}
	refs = new Map();
	let fence: string | null = null;
	for (const l of lines) {
		const f = FENCE.exec(l)?.[1];
		if (f && !fence) fence = f;
		else if (f && f[0] === fence![0] && f.length >= fence!.length) fence = null;
		const ref = !fence && REF.exec(l);
		if (ref && !refs.has(refId(ref[1]))) refs.set(refId(ref[1]), ref[2]);
	}
	return front + blocks(lines, 0);
}

/**
 * How deep each heading sits in a table of contents, from the headings' levels (1–6) in order: under
 * the nearest higher heading before it, so a skipped level, or no h1 at all, leaves no gap.
 */
export function depths(levels: readonly number[]): number[] {
	const above: number[] = [];
	return levels.map((level) => {
		while (above.length && above.at(-1)! >= level) above.pop();
		return above.push(level) - 1;
	});
}
