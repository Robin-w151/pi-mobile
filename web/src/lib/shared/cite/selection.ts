// The text selected in the transcript or a document, and where it starts and ends.

/** The selection, when it is text in `scroller` that can be quoted. */
export function selectedIn(scroller: HTMLElement): Range | null {
	const selection = getSelection();
	if (!selection?.rangeCount || selection.isCollapsed) return null;
	const range = endingIn(scroller, selection.getRangeAt(0));
	const node = range.commonAncestorContainer;
	const host = node instanceof Element ? node : node.parentElement;
	return host?.isConnected && scroller.contains(host) && !host.closest(".empty") ? range : null;
}

/**
 * `range`, up to the end of `scroller` where nothing after that is selected: three clicks on the last paragraph select
 * up to the start of whatever comes next in the page.
 */
function endingIn(scroller: HTMLElement, range: Range): Range {
	if (!scroller.contains(range.startContainer) || scroller.contains(range.endContainer)) return range;
	const rest = range.cloneRange();
	rest.setStartAfter(scroller);
	const texts = textsIn(rest);
	for (let n: Node | null; (n = texts.nextNode()); ) {
		const host = n.parentElement!;
		// The words of a button can't be selected.
		if (!(n === range.endContainer && !range.endOffset) && host.getClientRects().length && !host.closest("button")) return range;
	}
	const inside = range.cloneRange();
	inside.setEnd(scroller, scroller.childNodes.length);
	return inside;
}

/** The words `range` touches. */
const textsIn = (range: Range): TreeWalker =>
	document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT, {
		acceptNode: (n) => ((n as Text).data.trim() && range.intersectsNode(n) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
	});

/**
 * A collapsed range at one end of `range` that has a box to measure. At an element's edge (a whole paragraph selected)
 * a collapsed range has none, so it moves into the nearest selected text.
 */
export function edgeOf(range: Range, start: boolean): Range {
	const edge = range.cloneRange();
	edge.collapse(start);
	if (edge.getBoundingClientRect().height) return edge;
	const texts = textsIn(range);
	let text = texts.nextNode() as Text | null;
	if (!start) for (let next: Node | null; (next = texts.nextNode()); ) text = next as Text;
	if (!text) return edge;
	const inside = document.createRange();
	if (start) inside.setStart(text, text === range.startContainer ? range.startOffset : 0);
	else inside.setStart(text, text === range.endContainer ? range.endOffset : text.length);
	return inside;
}
