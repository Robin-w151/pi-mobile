// Work for a worker, away from the page: starts it with the first request, and gives up on it when it takes too long.

/** How long the worker may load. The hub sends it uncompressed, which takes a while on a slow connection. */
const LOAD_MS = 30_000;
/** How long it may work on one request, unless it says otherwise. */
const ANSWER_MS = 5_000;

/** What such a worker says: `ready` once, when it has loaded, then an answer to each request. */
export type FromWorker<Answer> = { kind: "ready" } | ({ kind: "answer"; id: number } & Answer);

interface Waiting<Request, Answer> {
	request: Request & { id: number };
	resolve: (answer: Answer | undefined | null) => void;
}

export class WorkerQueue<Request extends object, Answer extends object> {
	private readonly start: () => Worker;
	private readonly answerMs: number;
	private worker?: Worker;
	private ready = false;
	private waiting: Waiting<Request, Answer>[] = [];
	/** What the worker is busy with. It gets one request at a time, so its time counts from when it starts on it. */
	private current?: Waiting<Request, Answer>;
	private timer?: ReturnType<typeof setTimeout>;
	private asked = 0;

	constructor(start: () => Worker, answerMs = ANSWER_MS) {
		this.start = start;
		this.answerMs = answerMs;
	}

	/**
	 * The worker's answer. Undefined when it fails at this request or takes too long. Null when there is no worker, as it
	 * didn't load: it won't answer more requests now either. Never rejects.
	 */
	ask = (request: Request): Promise<Answer | undefined | null> =>
		new Promise((resolve) => {
			this.waiting.push({ request: { ...request, id: ++this.asked }, resolve });
			this.next();
		});

	private next(): void {
		if (this.current || !this.waiting.length) return;
		if (!this.worker) return this.load();
		if (!this.ready) return;
		this.current = this.waiting.shift()!;
		this.timer = setTimeout(this.giveUp, this.answerMs);
		this.worker.postMessage(this.current.request);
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
		worker.onmessage = ({ data }: MessageEvent<FromWorker<Answer>>) => {
			if (worker === this.worker) this.hear(data);
		};
		worker.onerror = (event) => {
			// Handled here, so it isn't an error of the page.
			event.preventDefault();
			if (worker === this.worker) this.giveUp();
		};
	}

	private hear(message: FromWorker<Answer>): void {
		if (message.kind === "ready") this.ready = true;
		else if (message.id === this.current?.request.id) {
			this.current.resolve(message);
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
		else for (const { resolve } of this.waiting.splice(0)) resolve(null);
		this.worker = undefined;
		this.ready = false;
		this.current = undefined;
		this.next();
	};
}
