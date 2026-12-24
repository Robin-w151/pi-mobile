// The bottom sheet: which one is open. Sheet.svelte draws it. One at a time: opening another replaces it.
//
// `open` and `close` draw at once (`flushSync`) instead of at the next microtask: iOS raises the keyboard only for a
// field focused inside the tap itself, so the sheet must be there, and focused, before `open` returns. Don't call
// them in an effect.

import { type Component, flushSync, getContext, setContext } from "svelte";

/** Words for the head. A function is read again when the state it uses changes, so the words stay true. */
type Words = string | (() => string | undefined);

export interface SheetOptions {
	/** Without a title there is no head, and no × either. */
	title?: Words;
	subtitle?: Words;
	/** Classes for the panel, e.g. `col`: its middle scrolls by itself. */
	cls?: string;
	/** What gets the focus, instead of the first row, button or field. */
	focusSel?: string;
	/** Focus the title: the first control would only bring up the keyboard over what you came for. */
	focusTitle?: boolean;
	/** It opened by itself: focus the title, so nothing looks chosen already. */
	unprompted?: boolean;
}

/** One opened sheet. Its content gets it as the prop `sheet`. */
export interface OpenSheet {
	readonly isOpen: boolean;
	/** Closes this sheet, unless it was closed or replaced already. After an `await`, use this one, not the store's. */
	close: () => void;
	/** Calls `listener` once, when the sheet goes away (closed or replaced), e.g. to turn the camera off. */
	onGone: (listener: () => void) => void;
}

/** What Sheet.svelte draws. */
export interface DrawnSheet extends OpenSheet {
	readonly content: Component<any>;
	readonly props: object;
	readonly options: SheetOptions;
	readonly title: string | undefined;
	readonly subtitle: string | undefined;
}

export interface SheetStoreInterface {
	readonly current: DrawnSheet | null;
	/** Opens `content` with its props in place of the sheet that is open, if any. */
	open: <P extends object>(content: Component<P & { sheet: OpenSheet }>, props: P, options?: SheetOptions) => OpenSheet;
	/** Closes the sheet that is open, and gives the focus back to what opened it. */
	close: () => void;
}

const read = (words: Words | undefined): string | undefined => (typeof words === "function" ? words() : words);

class Sheet implements DrawnSheet {
	private listeners: (() => void)[] = [];

	constructor(
		private readonly store: SheetStoreInterface,
		readonly content: Component<any>,
		readonly props: object,
		readonly options: SheetOptions,
	) {}

	get isOpen(): boolean {
		return this.store.current === this;
	}
	get title(): string | undefined {
		return read(this.options.title);
	}
	get subtitle(): string | undefined {
		return read(this.options.subtitle);
	}

	close = (): void => {
		if (this.isOpen) this.store.close();
	};
	onGone = (listener: () => void): void => {
		this.listeners.push(listener);
	};
	/** For the store: it goes away. */
	end(): void {
		for (const listener of this.listeners.splice(0)) listener();
	}
}

class SheetStore implements SheetStoreInterface {
	/** Had the focus when the first of the sheets that replaced each other opened. */
	private opener: Element | null = null;

	// Kept as it is, so `isOpen` can compare it.
	current = $state.raw<Sheet | null>(null);

	open = <P extends object>(content: Component<P & { sheet: OpenSheet }>, props: P, options: SheetOptions = {}): OpenSheet => {
		if (this.current) this.current.end();
		else this.opener = document.activeElement;
		const sheet = new Sheet(this, content, props, options);
		this.current = sheet;
		flushSync();
		return sheet;
	};
	close = (): void => {
		if (!this.current) return;
		this.current.end();
		this.current = null;
		flushSync();
		const opener = this.opener as HTMLElement | null;
		this.opener = null;
		opener?.focus?.({ preventScroll: true });
	};
}

const DEFAULT_KEY = Symbol("root_sheet_store");

export function getSheetStore(key: symbol = DEFAULT_KEY): SheetStoreInterface {
	return getContext(key);
}

export function setSheetStore(key: symbol = DEFAULT_KEY): SheetStoreInterface {
	return setContext(key, new SheetStore());
}
