// What the page and the diagrams' worker say to each other.

import type { FromWorker } from "../worker-queue.ts";

/** The app's colours and font, for a diagram that doesn't choose its own. */
export interface Look {
	readonly dark: boolean;
	readonly font: string;
	/** The names are those of app.css. */
	readonly surface: string;
	readonly text: string;
	readonly muted: string;
	readonly fill: string;
	readonly soft: string;
	readonly line: string;
	readonly note: string;
}

export interface DiagramRequest {
	id: number;
	/** The Mermaid code. */
	code: string;
	look: Look;
}

/** Without `svg`: the code isn't a diagram Mermaid can draw, or, with `failed`, it couldn't try, as a file of it didn't load. */
export interface Drawn {
	svg?: string;
	failed?: boolean;
}
export type FromDiagrams = FromWorker<Drawn>;
