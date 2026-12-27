// How a file is shown, by its name. No runes, so tests can import it.

import { type Language, languageOfFile } from "../shared/highlight/languages.ts";

/** `Text` is prose, whose lines wrap. `Source` is everything that isn't known to be something else. */
export const Kind = { Markdown: "markdown", Text: "text", Source: "source" } as const;
export type Kind = (typeof Kind)[keyof typeof Kind];

const MARKDOWN = /\.(md|markdown|mdown|mdx)$/i;
/** By its ending, or a whole name that has none. */
const TEXT = /\.(txt|text|log|rst|adoc)$|^(license|readme|notice|authors|changelog)$/i;

export function kindOf(name: string): Kind {
	if (MARKDOWN.test(name)) return Kind.Markdown;
	return TEXT.test(name) ? Kind.Text : Kind.Source;
}

/** Longer texts stay plain: a phone would take too long to draw their colours. In characters. */
const COLOURS_MAX = 150_000;

/** The language to colour a file in; nothing when it stays plain. */
export function languageToColour(name: string, text: string): Language | undefined {
	return kindOf(name) === Kind.Source && text.length <= COLOURS_MAX ? languageOfFile(name) : undefined;
}
