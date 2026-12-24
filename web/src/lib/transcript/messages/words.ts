// Short words in the transcript.

/** "14:02" today, else "Dec 3, 14:02". */
export function clockTime(ts: number, now = Date.now()): string {
	const t = new Date(ts);
	const time = t.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
	return t.toDateString() === new Date(now).toDateString() ? time : `${t.toLocaleDateString([], { month: "short", day: "numeric" })}, ${time}`;
}

/** "182k", "1.2M": a token count at a glance. */
export function tokenCount(n: number): string {
	return n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
}

/** Whether a message fits on one short line, so there is nothing to hide. */
export const isShort = (text: string): boolean => !text.includes("\n") && text.length <= 120;

/** The start of a text as plain words: no Markdown markers, lines run together. */
export function preview(text: string): string {
	return text
		.split("\n")
		.map((l) => l.replace(/^\s*(?:#{1,6}\s+|[-*+>]\s+|\d+[.)]\s+|```\S*)/, "").replace(/[*_`]/g, "").trim())
		.filter(Boolean)
		.join(" ")
		.slice(0, 400);
}
