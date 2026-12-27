// Drawing in the text of a file you may be selecting in: that would drop what you selected.

import { on } from "svelte/events";

/**
 * Call it while a component initialises. The answer calls `draw`, which draws in `element`, once you don't select in it:
 * mostly now, or when that is over. Only the last `draw` of an element is called, and none once it has left the page.
 */
export function whenUnselected(): (element: Element, draw: () => void) => void {
	const waiting = new Map<Element, () => void>();
	/** What a finger or the mouse is on: a selection may start with it. */
	let pressed: Node | null = null;

	function selecting(element: Element): boolean {
		const selection = getSelection();
		return element.contains(pressed) || (!!selection && !selection.isCollapsed && selection.containsNode(element, true));
	}
	function drawWaiting() {
		for (const [element, draw] of waiting) {
			if (element.isConnected && selecting(element)) continue;
			waiting.delete(element);
			if (element.isConnected) draw();
		}
	}
	function release() {
		pressed = null;
		drawWaiting();
	}

	$effect(() => {
		const off = [
			on(document, "selectionchange", drawWaiting),
			on(window, "pointerdown", (e) => void (pressed = e.target as Node)),
			on(window, "pointerup", release),
			on(window, "pointercancel", release),
		];
		return () => off.forEach((stop) => stop());
	});
	return (element, draw) => {
		waiting.set(element, draw);
		drawWaiting();
	};
}
