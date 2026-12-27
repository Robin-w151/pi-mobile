// What the page and the highlighter's worker say to each other.

import type { Language } from "./languages.ts";

export interface HighlightRequest {
	id: number;
	code: string;
	language: Language;
}

/** `ready` comes once, when the worker has loaded. An answer without `html`: the code can't be coloured. */
export type FromHighlighter = { kind: "ready" } | { kind: "answer"; id: number; html?: string };
