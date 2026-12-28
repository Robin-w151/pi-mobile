// How a file is shown, by its name. No runes, so tests can import it.

import { type Language, languageOfFile, languageOfWord } from "../shared/highlight/languages.ts";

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

/** Longer code stays plain, a file or all blocks of one: a phone would take too long to draw its colours. In characters. */
const COLOURS_MAX = 150_000;

/** Nor is code coloured in more pieces than this, a file or all blocks of one, as each costs time to draw: minified code has many. */
export const PIECES_MAX = 12_500;
/** How many coloured pieces there are in what highlight.ts wrote: in it, `<` only starts its own tags. */
export const piecesOf = (html: string | undefined): number => (html ? html.split("<span").length - 1 : 0);

/** The language to colour a file in; nothing when it stays plain. */
export function languageToColour(name: string, text: string): Language | undefined {
	return kindOf(name) === Kind.Source && text.length <= COLOURS_MAX ? languageOfFile(name) : undefined;
}

/** The blocks of a Markdown file to colour, by the word after their fence: those of a known language, from the first on, as far as the limit goes. */
export function blocksToColour<Block extends { readonly word: string; readonly code: string }>(blocks: readonly Block[]): (Block & { readonly language: Language })[] {
	let length = 0;
	return blocks.flatMap((block) => {
		const language = languageOfWord(block.word);
		if (!language) return [];
		length += block.code.length;
		return length <= COLOURS_MAX ? [{ ...block, language }] : [];
	});
}
