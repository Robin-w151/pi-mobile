// Your place in a text that scrolls: which character is at the top of the view. Not a distance in pixels, as at another
// width the lines wrap differently, and a long paragraph can start far above the view.

/** What has a box of its own on the page: an element, or a text. */
function boxOf(node: Node): DOMRect {
	if (node instanceof Element) return node.getBoundingClientRect();
	const range = document.createRange();
	range.selectNodeContents(node);
	return range.getBoundingClientRect();
}

/** The first character of `text` that ends below `y`. */
function characterAt(text: Text, y: number): Range {
	const range = document.createRange();
	range.setStart(text, 0);
	let [from, to] = [0, text.length - 1];
	while (from < to) {
		const middle = (from + to) >> 1;
		range.setEnd(text, middle + 1);
		if (range.getBoundingClientRect().bottom > y) to = middle;
		else from = middle + 1;
	}
	range.setStart(text, from);
	range.setEnd(text, from + 1);
	return range;
}

/**
 * The character at the top of `view`, or what is there instead, such as an image; null when nothing is. It is found by
 * where things are, not by a point on the screen, over which a button may lie.
 */
export function topOf(view: HTMLElement): Range | null {
	const y = view.getBoundingClientRect().top + 1;
	let found: Node = view;
	for (let next: Node | undefined = view; next; ) {
		found = next;
		const closed = found instanceof HTMLDetailsElement && !found.open;
		next = [...found.childNodes].find((n) => {
			if (!(n instanceof Element ? !closed || n.matches("summary") : n instanceof Text && !closed)) return false;
			if (n instanceof HTMLTableSectionElement && n.matches("thead")) return false; // it stays in view while its table scrolls (app.css)
			const { height, bottom } = boxOf(n);
			return height > 0 && bottom > y;
		});
	}
	if (found === view) return null;
	if (found instanceof Text) return characterAt(found, y);
	const range = document.createRange();
	range.selectNode(found);
	return range;
}

/** A place in a text, for when it is drawn anew, also at another width. It counts characters, not elements or pixels. */
export interface Place {
	/** Which block of the text, such as a paragraph or a table. */
	readonly block: number;
	/** Which character of the block. */
	readonly character: number;
	/** How far that is from the top of the view: next to nothing, or less than nothing for a line that is cut. */
	readonly top: number;
}

/** The character of `text` at `at` or after it that isn't a space, as those may have no box; else the last before it; -1 when there is none. */
export function inkAt(text: string, at: number): number {
	const next = text.slice(at).search(/\S/);
	return next < 0 ? text.trimEnd().length - 1 : at + next;
}

/** Character `at` of texts in a row: which of them has it, and its place there. */
export function within(lengths: readonly number[], at: number): [text: number, character: number] {
	let text = 0;
	while (text < lengths.length - 1 && at >= lengths[text]) at -= lengths[text++];
	return [text, at];
}

/** What is at a character of a block: that character, or the whole block when it has no text, such as a line. */
function boxAt(block: Element, character: number): DOMRect {
	const at = inkAt(block.textContent!, character);
	if (at < 0) return block.getBoundingClientRect();
	const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
	const texts: Text[] = [];
	while (walker.nextNode()) texts.push(walker.currentNode as Text);
	const [text, i] = within(texts.map((t) => t.length), at);
	const range = document.createRange();
	range.setStart(texts[text], i);
	range.setEnd(texts[text], i + 1);
	return range.getBoundingClientRect();
}

const fromTop = (view: HTMLElement, block: Element, character: number): number => boxAt(block, character).top - view.getBoundingClientRect().top;

/** Where the reader is in `view`, which scrolls the blocks of `text`; null when nothing is there to read. */
export function placeOf(view: HTMLElement, text: Element): Place | null {
	const top = topOf(view);
	const block = top ? [...text.children].findIndex((b) => top.intersectsNode(b)) : -1;
	if (!top || block < 0) return null;
	const before = document.createRange();
	before.selectNodeContents(text.children[block]);
	before.setEnd(top.startContainer, top.startOffset); // before the block's own start when it is the block: then nothing is before it
	const character = before.toString().length;
	return { block, character, top: fromTop(view, text.children[block], character) };
}

/** Scrolls `view` to a place in the same text. */
export function goTo(view: HTMLElement, text: Element, { block, character, top }: Place): void {
	const there = text.children[block];
	if (there) view.scrollTop += fromTop(view, there, character) - top;
}

/** The text at the top of a view, for when its lines wrap differently. For what keeps its elements, unlike a `Place`. */
export interface Kept {
	readonly text: Range;
	/** How far it is meant to be from the top of the view, and how far it is. That differs at the end of a text, which can't scroll further. */
	readonly top: number;
	readonly at: number;
}

/** How far a text is from the top of `view` now; null when it has left the page, or is in a step that was closed. */
function distance(view: HTMLElement, text: Range): number | null {
	const node = text.startContainer;
	const element = node instanceof Element ? node : node.parentElement;
	if (text.collapsed || !view.contains(node) || !element?.checkVisibility()) return null;
	return text.getBoundingClientRect().top - view.getBoundingClientRect().top;
}

/** Notes the text at the top of `view` now. */
export function keep(view: HTMLElement): Kept | null {
	const text = topOf(view);
	const at = text && distance(view, text);
	return text && at !== null ? { text, top: at, at } : null;
}

/** The same text where it is now, as you scrolled or something above it grew; `kept` itself when it hasn't moved. */
export function moved(view: HTMLElement, kept: Kept): Kept | null {
	const at = distance(view, kept.text);
	if (at === null) return null;
	return Math.abs(at - kept.at) < 1 ? kept : { text: kept.text, top: at, at };
}

/**
 * Scrolls `view` to what was kept, at any width; null when that isn't there any more. Go on with the answer, not with
 * another text: then many small changes don't add up, and at the old width you are back at the old place.
 */
export function goBack(view: HTMLElement, { text, top }: Kept): Kept | null {
	const at = distance(view, text);
	if (at === null) return null;
	view.scrollTop += at - top;
	return { text, top, at: distance(view, text)! };
}
