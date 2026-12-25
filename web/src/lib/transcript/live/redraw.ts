// Draws text that grew by changing only what is new. What stays keeps its elements, and with them what the reader does
// there: a table scrolled sideways, a finger on it, selected words.

/** Makes what is in `node` the same as `html`, which must come from md.ts: it escapes everything. */
export function redraw(node: HTMLElement, html: string): void {
	const next = document.createElement("template");
	next.innerHTML = html;
	update(node, next.content);
}

function update(node: Node, next: Node): void {
	let old = node.firstChild;
	for (let want = next.firstChild; want; ) {
		const following = want.nextSibling;
		if (!old) node.appendChild(want);
		else {
			const after: ChildNode | null = old.nextSibling;
			if (!old.isEqualNode(want)) {
				if (alike(old, want)) update(old, want);
				else if (old instanceof Text && want instanceof Text) write(old, want.data);
				else old.replaceWith(want);
			}
			old = after;
		}
		want = following;
	}
	while (old) {
		const after: ChildNode | null = old.nextSibling;
		old.remove();
		old = after;
	}
}

/** The same element, whatever is in it. */
const alike = (a: Node, b: Node): boolean => a instanceof Element && b instanceof Element && a.cloneNode().isEqualNode(b.cloneNode());

/** Adding to a text keeps a selection in it, replacing it doesn't. */
function write(text: Text, data: string): void {
	if (data.startsWith(text.data)) text.appendData(data.slice(text.length));
	else text.data = data;
}
