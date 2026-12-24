// The images in the transcript. Its items carry only a count: the phone fetches each image when it is shown. And the
// viewer, which shows one at full size.

import { flushSync, getContext, setContext } from "svelte";
import { getConnectionStore } from "../../connection/connection.svelte.ts";

/** Whose images: a message's or a tool result's. */
export interface ImageOwner {
	agent: string;
	/** The item's id. */
	id: string;
	/** The message's timestamp, which finds it when its id was temporary. */
	ts?: number;
}
/** What the viewer shows: `index` first, of `count`. */
export interface Viewing {
	readonly image: ImageOwner;
	readonly index: number;
	readonly count: number;
}

export interface ImagesStoreInterface {
	/** What the viewer shows; null while it is closed. */
	readonly viewing: Viewing | null;

	/** An item's image as a data URL, fetched once. */
	load: (image: ImageOwner, i: number) => Promise<string>;
	/** Opens the viewer. */
	view: (image: ImageOwner, index: number, count: number) => void;
	/** Closes it, and gives the focus back to what opened it. */
	close: () => void;
}

class ImagesStore implements ImagesStoreInterface {
	private readonly connection = getConnectionStore();
	private readonly loaded = new Map<string, Promise<string>>();
	private opener: Element | null = null;

	viewing = $state.raw<Viewing | null>(null);

	load = ({ agent, id, ts }: ImageOwner, i: number): Promise<string> => {
		const key = `${agent}|${id}|${ts ?? ""}|${i}`;
		const known = this.loaded.get(key);
		if (known) return known;
		const image = this.connection.call("image", { id, ts, i }, agent).then((r) => {
			if (!/^image\/[\w.+-]+$/.test(r?.mimeType || "") || typeof r.data !== "string") throw new Error("not an image");
			return `data:${r.mimeType};base64,${r.data}`;
		});
		image.catch(() => this.loaded.delete(key));
		this.loaded.set(key, image);
		return image;
	};
	view = (image: ImageOwner, index: number, count: number): void => {
		if (!this.viewing) this.opener = document.activeElement;
		this.viewing = { image, index, count };
	};
	close = (): void => {
		if (!this.viewing) return;
		this.viewing = null;
		flushSync();
		(this.opener as HTMLElement | null)?.focus?.({ preventScroll: true });
		this.opener = null;
	};
}

const DEFAULT_KEY = Symbol("root_images_store");

export function getImagesStore(key: symbol = DEFAULT_KEY): ImagesStoreInterface {
	return getContext(key);
}

export function setImagesStore(key: symbol = DEFAULT_KEY): ImagesStoreInterface {
	return setContext(key, new ImagesStore());
}
