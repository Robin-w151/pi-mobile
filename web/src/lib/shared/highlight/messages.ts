// What the page and the highlighter's worker say to each other.

import type { FromWorker } from "../worker-queue.ts";
import type { Language } from "./languages.ts";

export interface HighlightRequest {
	id: number;
	code: string;
	language: Language;
}

/** Without `html`: the code can't be coloured. */
export interface Coloured {
	html?: string;
}
export type FromHighlighter = FromWorker<Coloured>;
