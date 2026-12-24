// What is attached to a message: the composer's, or an edit's. Attachments.svelte draws it.

import { type Attachment, isNew, readFiles } from "./files.ts";

export interface SentImage {
	data: string;
	mimeType: string;
}
export interface SentFile extends SentImage {
	name: string;
}

export class AttachmentList {
	list = $state.raw<readonly Attachment[]>([]);
	/** The files still being read. */
	private readonly reading = new Set<Promise<void>>();

	constructor(
		/** Tells why one was refused. */
		private readonly refuse: (why: string) => void,
		list: readonly Attachment[] = [],
		/** For old code, which doesn't follow `list` (story 10, docs/plans/0002-svelte-ui). */
		private readonly changed: () => void = () => {},
	) {
		this.list = list;
	}

	/** The new images, as pi takes them. */
	get images(): SentImage[] {
		return this.list.flatMap((a) => (isNew(a) && a.kind === "image" ? [{ data: a.data, mimeType: a.mimeType }] : []));
	}
	/** The other new files. */
	get files(): SentFile[] {
		return this.list.flatMap((a) => (isNew(a) && a.kind === "file" ? [{ name: a.name, mimeType: a.mimeType, data: a.data }] : []));
	}
	/** Whether files are still being read. Not reactive. */
	get isReading(): boolean {
		return this.reading.size > 0;
	}

	/** Attaches picked or pasted files, as far as they fit. */
	add = (files: readonly File[]): void => {
		const done = readFiles(files, { list: () => this.list, add: (a) => this.set([...this.list, a]), refuse: this.refuse });
		this.reading.add(done);
		void done.finally(() => this.reading.delete(done));
	};
	/** Waits for the files still being read. */
	settled = async (): Promise<void> => {
		while (this.reading.size) await Promise.allSettled([...this.reading]);
	};
	/** Removes these; without them, all. */
	remove = (these: readonly Attachment[] = this.list): void => {
		this.set(this.list.filter((a) => !these.includes(a)));
	};
	private set(list: readonly Attachment[]): void {
		this.list = list;
		this.changed();
	}
}
