// Your place in a text that scrolls: which character is at the top of the view. Not a distance in pixels, as at another
// width the lines wrap differently, and a long paragraph can start far above the view.

/**
 * The first of the things from `from` on, up to `to`, that ends below the top of the view; `to` when none before it does. Each
 * must end as low as those before it, or lower. `reaches`: whether one of `from` to `last` does.
 */
export function firstBelow(from: number, to: number, reaches: (from: number, last: number) => boolean): number {
	while (from < to) {
		const middle = (from + to) >> 1;
		if (reaches(from, middle)) to = middle;
		else from = middle + 1;
	}
	return from;
}

/** The box of the characters of `text` from `start` up to `end`. */
function charactersBox(text: Text, start: number, end: number): DOMRect {
	const range = document.createRange();
	range.setStart(text, start);
	range.setEnd(text, end);
	return range.getBoundingClientRect();
}

/**
 * Whether one of the characters `from` to `last` of `text` ends below `y`; undefined when they don't say. The last one does, or
 * those before it when its box has no width, as at a line's end. Not all of them together: that box takes long in a long text,
 * as it is put together from all its lines. Characters without a width only count where the text starts with them.
 */
function textReaches(text: Text, y: number, from: number, last: number): boolean | undefined {
	for (let count = 1; ; count *= 8) {
		const start = Math.max(from, last + 1 - count);
		const { width, height, bottom } = charactersBox(text, start, last + 1);
		if (width > 0 && height > 0) return bottom > y;
		if (start === from) return from === 0 && height > 0 ? bottom > y : undefined;
	}
}

/** Whether a child ends below `y`; undefined when it has no box. */
function childReaches(child: Node, y: number): boolean | undefined {
	if (child instanceof Text) return textReaches(child, y, 0, child.length - 1);
	if (!(child instanceof Element)) return undefined;
	const { height, bottom } = child.getBoundingClientRect();
	return height > 0 ? bottom > y : undefined;
}

/** The first child of `node` that ends below `y`. */
function childAt(node: Node, y: number, column: boolean): Node | undefined {
	const children = node.childNodes;
	if (column) {
		const first = firstBelow(0, children.length, (from, last) => {
			let reaches: boolean | undefined;
			while (last >= from && reaches === undefined) reaches = childReaches(children[last--], y);
			return !!reaches;
		});
		return children[first];
	}
	const closed = node instanceof HTMLDetailsElement && !node.open;
	return [...children].find((child) => {
		if (closed && !(child instanceof Element && child.matches("summary"))) return false;
		if (child instanceof HTMLTableSectionElement && child.matches("thead")) return false; // it stays in view while its table scrolls (app.css)
		return childReaches(child, y);
	});
}

/**
 * What is at the top of `view`: a text, or an element without any, such as an image; `view` itself when nothing is. It is
 * found by where things are, not by a point on the screen, over which a button may lie.
 *
 * `column` has blocks one below the other, and maybe thousands. So have lists and tables, and code and output are the lines
 * of one text, whatever elements colour them: there only a few are asked where they are. Not in a table's row, for example.
 */
function nodeAt(view: HTMLElement, y: number, column?: Element): Node {
	let found: Node = view;
	for (let next: Node | undefined = view; next; ) {
		found = next;
		next = childAt(found, y, found === column || (found instanceof Element && found.matches("pre, pre > code, ul, ol, tbody")));
	}
	return found;
}

/** The first character of `text` that ends below `y`: where it is in the text. */
const characterAt = (text: Text, y: number): number => firstBelow(0, text.length - 1, (from, last) => !!textReaches(text, y, from, last));

/** Where the line starts that is `part` of the way down `text`, whose lines are equally high: 0 is its top, 1 its end. */
export function lineAt(text: string, part: number): number {
	let lines = text.endsWith("\n") ? 0 : 1;
	for (let i = -1; (i = text.indexOf("\n", i + 1)) >= 0; ) lines++;
	let start = 0;
	for (let n = Math.min(Math.floor(part * lines), lines - 1); n > 0; n--) start = text.indexOf("\n", start) + 1;
	return start;
}

/**
 * Where `y` is in the only text of `block`, if that is a <pre> that doesn't wrap; undefined for another block. The browser isn't
 * asked where the text is, as each answer takes long in one with very many lines.
 */
function plainAt(block: Element, y: number): [text: Text, character: number] | undefined {
	if (!block.matches("pre") || block.childElementCount || getComputedStyle(block).whiteSpace !== "pre") return undefined;
	// Svelte leaves empty texts and comments beside it.
	const texts = [...block.childNodes].filter((node): node is Text => node instanceof Text && node.length > 0);
	const { top, height, bottom } = block.getBoundingClientRect();
	return texts.length === 1 && bottom > y ? [texts[0], lineAt(texts[0].data, (y - top) / height)] : undefined;
}

/** Just below the top edge of `view`. */
const edgeOf = (view: HTMLElement): number => view.getBoundingClientRect().top + 1;

/** The character at the top of `view`, or what is there instead, such as an image; null when nothing is. */
export function topOf(view: HTMLElement): Range | null {
	const y = edgeOf(view);
	const found = nodeAt(view, y);
	if (found === view) return null;
	const range = document.createRange();
	if (!(found instanceof Text)) {
		range.selectNode(found);
		return range;
	}
	const character = characterAt(found, y);
	range.setStart(found, character);
	range.setEnd(found, character + 1);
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
	return charactersBox(texts[text], i, i + 1);
}

const fromTop = (view: HTMLElement, box: DOMRect): number => box.top - view.getBoundingClientRect().top;

/** Where the reader is in `view`, which scrolls the blocks of `text`; null when nothing is there to read. */
export function placeOf(view: HTMLElement, text: Element): Place | null {
	const y = edgeOf(view);
	const only = text.childElementCount === 1 ? plainAt(text.firstElementChild!, y) : undefined;
	const found = only?.[0] ?? nodeAt(view, y, text);
	if (!text.contains(found)) return null;
	let block = found === text ? text.firstElementChild : found;
	while (block && block.parentNode !== text) block = block.parentNode;
	if (!(block instanceof Element)) return null;
	const at = only?.[1] ?? (found instanceof Text ? characterAt(found, y) : 0);
	const before = document.createRange();
	before.setStart(block, 0);
	if (block.contains(found)) before.setEnd(found, at);
	const character = before.toString().length;
	// Mostly the text that was found has it: looking for it in the whole block takes a while in coloured code.
	const ink = found instanceof Text ? inkAt(found.data, at) : -1;
	const box = found instanceof Text && ink >= at ? charactersBox(found, ink, ink + 1) : boxAt(block, character);
	return { block: [...text.children].indexOf(block), character, top: fromTop(view, box) };
}

/** Scrolls `view` to a place in the same text. */
export function goTo(view: HTMLElement, text: Element, { block, character, top }: Place): void {
	const there = text.children[block];
	if (there) view.scrollTop += fromTop(view, boxAt(there, character)) - top;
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
