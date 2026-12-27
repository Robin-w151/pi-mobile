// How a file is shown, by its name. No runes, so tests can import it.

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
