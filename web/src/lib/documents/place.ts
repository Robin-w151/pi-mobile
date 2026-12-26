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

/** Does what `draw` does to the width of `view`. The text at its top stays there. */
export function keepTop(view: HTMLElement, draw: () => void): void {
	const text = topOf(view);
	const at = () => text!.getBoundingClientRect().top - view.getBoundingClientRect().top;
	const before = text && at();
	draw();
	if (before !== null) view.scrollTop += at() - before;
}
