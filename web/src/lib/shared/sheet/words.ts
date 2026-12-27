// How a list in a sheet sorts names and is searched. No runes, so tests can import it.

/** Names in order, with their numbers: "plan 9" before "plan 10". */
export const byWords = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

/** Whether every word of `query` is somewhere in `text`, case ignored. */
export function hasWords(text: string, query: string): boolean {
	const all = text.toLocaleLowerCase();
	return query
		.toLocaleLowerCase()
		.split(/\s+/)
		.every((word) => all.includes(word));
}
