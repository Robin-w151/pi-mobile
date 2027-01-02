// Coloured code without blocking the page, from a worker. Whoever asks shows the plain text meanwhile, and keeps it when
// the answer is nothing.

import { WorkerQueue } from "../worker-queue.ts";
import type { Language } from "./languages.ts";
import type { Coloured, HighlightRequest } from "./messages.ts";

/** The app uses the one below. Tests make their own, with a worker they control. */
export class Highlighter {
	private readonly queue: WorkerQueue<Omit<HighlightRequest, "id">, Coloured>;

	constructor(start: () => Worker) {
		this.queue = new WorkerQueue(start);
	}

	/**
	 * HTML with the same characters as `code`, safe for {@html} (highlight.ts). Undefined when this code can't be coloured:
	 * the language is unknown, or the worker fails at it or takes too long. Null when there is no worker, as it didn't load:
	 * more code won't be coloured now either. Never rejects.
	 */
	highlight = async (code: string, language: Language | undefined): Promise<string | undefined | null> => {
		if (!language) return undefined;
		const answer = await this.queue.ask({ code, language });
		return answer && answer.html;
	};
}

/** The app's highlighter. Vite puts the worker and highlight.js in a file of their own because of this very form. */
export const { highlight } = new Highlighter(() => new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }));
