// pi mobile cite — pure logic shared by the browser (window.PiCite) and the tests: turning selected
// text into a Markdown quote at the end of the message box. No DOM.
"use strict";

(() => {
	/** Selected text as it should be quoted: no stray spaces, no blank lines at the ends, at most one in a row. */
	function clean(text) {
		return String(text ?? "")
			.replace(/\r\n?/g, "\n")
			.replace(/[\u00a0\u202f]/g, " ")
			.replace(/[ \t]+$/gm, "")
			.replace(/\n{3,}/g, "\n\n")
			.replace(/^\n+|\n+$/g, "");
	}

	/** `text` as a Markdown quote: `> ` before each line, a bare `>` on blank lines. */
	function quote(text) {
		const t = clean(text);
		return t && t.split("\n").map((l) => (l.trim() ? `> ${l}` : ">")).join("\n");
	}

	/**
	 * The message box with `text` quoted after what is in it now (a blank line between), and a blank
	 * line after it, where your words go. Unchanged when there is nothing to quote.
	 */
	function appendQuote(value, text) {
		const q = quote(text);
		if (!q) return value;
		const now = String(value ?? "").replace(/\s+$/, "");
		return `${now ? `${now}\n\n` : ""}${q}\n\n`;
	}

	globalThis.PiCite = { clean, quote, appendQuote };
})();
