// Coloured code without blocking the page: starts the worker with the first request, and gives up on it when it takes
// too long. Whoever asks shows the plain text meanwhile, and keeps it when the answer is nothing.

import type { Language } from "./languages.ts";
import type { FromHighlighter, HighlightRequest } from "./messages.ts";

/** How long the worker may load. The hub sends it uncompressed, which takes a while on a slow connection. */
const LOAD_MS = 30_000;
/** How long it may work on one request. */
const ANSWER_MS = 5_000;

interface Job extends HighlightRequest {
	resolve: (html: string | undefined | null) => void;
}

/** The app uses the one below. Tests make their own, with a worker they control. */
export class Highlighter {
	private readonly start: () => Worker;
	private worker?: Worker;
	private ready = false;
	private waiting: Job[] = [];
	/** What the worker is busy with. It gets one request at a time, so its time counts from when it starts on it. */
	private current?: Job;
	private timer?: ReturnType<typeof setTimeout>;
	private asked = 0;

	constructor(start: () => Worker) {
		this.start = start;
	}

	/**
	 * HTML with the same characters as `code`, safe for {@html} (highlight.ts). Undefined when this code can't be coloured:
	 * the language is unknown, or the worker fails at it or takes too long. Null when there is no worker, as it didn't load:
	 * more code won't be coloured now either. Never rejects.
	 */
	highlight = (code: string, language: Language | undefined): Promise<string | undefined | null> => {
		if (!language) return Promise.resolve(undefined);
		return new Promise((resolve) => {
			this.waiting.push({ id: ++this.asked, code, language, resolve });
			this.next();
		});
	};

	private next(): void {
		if (this.current || !this.waiting.length) return;
		if (!this.worker) return this.load();
		if (!this.ready) return;
		const job = this.waiting.shift()!;
		this.current = job;
		this.timer = setTimeout(this.giveUp, ANSWER_MS);
		this.worker.postMessage({ id: job.id, code: job.code, language: job.language } satisfies HighlightRequest);
	}

	private load(): void {
		let worker: Worker;
		try {
			worker = this.start();
		} catch {
			return this.giveUp();
		}
		this.worker = worker;
		this.timer = setTimeout(this.giveUp, LOAD_MS);
		worker.onmessage = ({ data }: MessageEvent<FromHighlighter>) => {
			if (worker === this.worker) this.hear(data);
		};
		worker.onerror = (event) => {
			// Handled here, so it isn't an error of the page.
			event.preventDefault();
			if (worker === this.worker) this.giveUp();
		};
	}

	private hear(message: FromHighlighter): void {
		if (message.kind === "ready") this.ready = true;
		else if (message.id === this.current?.id) {
			this.current.resolve(message.html);
			this.current = undefined;
		} else return;
		clearTimeout(this.timer);
		this.next();
	}

	/**
	 * Ends the worker. If it was loading, everyone who waits gets null, and the next request tries again. If it was
	 * working, only that request does, and a new worker takes the others.
	 */
	private giveUp = (): void => {
		clearTimeout(this.timer);
		this.worker?.terminate();
		if (this.ready) this.current?.resolve(undefined);
		else for (const job of this.waiting.splice(0)) job.resolve(null);
		this.worker = undefined;
		this.ready = false;
		this.current = undefined;
		this.next();
	};
}

/** The app's highlighter. Vite puts the worker and highlight.js in a file of their own because of this very form. */
export const { highlight } = new Highlighter(() => new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }));
