// Citing: selected text as a Markdown quote at the end of the message box. No DOM.

/** Selected text as it should be quoted: no stray spaces, no blank lines at the ends, at most one in a row. */
export function clean(text: string | null | undefined): string {
	return String(text ?? "")
		.replace(/\r\n?/g, "\n")
		.replace(/[\u00a0\u202f]/g, " ")
		.replace(/[ \t]+$/gm, "")
		.replace(/\n{3,}/g, "\n\n")
		.replace(/^\n+|\n+$/g, "");
}

/** `text` as a Markdown quote: `> ` before each line, a bare `>` on blank lines. */
export function quote(text: string | null | undefined): string {
	const t = clean(text);
	return t && t.split("\n").map((l) => (l.trim() ? `> ${l}` : ">")).join("\n");
}

/**
 * The message box with `text` quoted after what is in it now (a blank line between), and a blank
 * line after it, where your words go. `source` names the file it is from, on a line above it: pi can't
 * tell. Unchanged when there is nothing to quote.
 */
export function appendQuote(value: string, text: string | null | undefined, source?: string): string {
	const q = quote(text);
	if (!q) return value;
	const now = String(value ?? "").replace(/\s+$/, "");
	return `${now ? `${now}\n\n` : ""}${source ? `From ${source}:\n\n` : ""}${q}\n\n`;
}
