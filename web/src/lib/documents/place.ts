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

/**
 * Notes the text at the top of `view`. Returns how to go back to it, at any width, once the view was hidden for a while;
 * that answers false when the text has left the page.
 */
export function noteTop(view: HTMLElement): () => boolean {
	const at = (text: Range) => text.getBoundingClientRect().top - view.getBoundingClientRect().top;
	const text = topOf(view);
	const top = text ? at(text) : 0;
	return () => {
		if (!text || text.collapsed || !view.contains(text.startContainer)) return false;
		view.scrollTop += at(text) - top;
		return true;
	};
}

/** What `keepTop` kept in a view: the text, where it was meant to be, and where it got to. That differs at the end of a text, which can't scroll further. */
interface Kept {
	readonly text: Range;
	readonly top: number;
	readonly got: number;
}
const kept = new WeakMap<HTMLElement, Kept>();

/**
 * Does what `draw` does to the width of `view`. The text at its top stays there. For what keeps its elements.
 * With `on` it goes on from the time before, unless you scrolled: it goes by the same text, so many small changes don't
 * add up, and at the old width you are back at the old place.
 */
export function keepTop(view: HTMLElement, draw: () => void, on = false): void {
	const at = (text: Range) => text.getBoundingClientRect().top - view.getBoundingClientRect().top;
	const last = on ? kept.get(view) : undefined;
	const still = last && !last.text.collapsed && view.contains(last.text.startContainer) && Math.abs(at(last.text) - last.got) < 1;
	const text = still ? last.text : topOf(view);
	const top = still ? last.top : text && at(text);
	draw();
	if (!text || top === null) return void kept.delete(view);
	view.scrollTop += at(text) - top;
	kept.set(view, { text, top, got: at(text) });
}
