// Puts the diagrams of a text in the place of their code, which shows until then, and for good when it can't be drawn.

import { DIAGRAMS } from "../markdown/md.ts";
import { whenUnselected } from "../unselected.svelte.ts";
import { draw, drawn, drawnBefore, type Drawing, onTheme } from "./diagrams.ts";

interface Options {
	/** What scrolls the text. */
	scroller: string;
	/** Does what `change` does to the height of `node`, and keeps what you read in its place. */
	resize: (node: HTMLElement, change: () => void) => void;
	/** Shows a diagram in full size. */
	open: (drawing: Drawing) => void;
	/** Calls `again` when what didn't load may load now: the computer is back. Returns how to stop. */
	onBack: (again: () => void) => () => void;
}

/** How far from the view a diagram is drawn: soon enough to be there when you get to it. */
const AHEAD = "800px 0px";

/** For `{@attach}`, on an element whose Markdown is drawn already and stays as it is. Svelte components only. */
export const showDiagrams =
	({ scroller, resize, open, onBack }: Options) =>
	(text: HTMLElement): (() => void) | void => {
		const diagrams = [...text.querySelectorAll<HTMLElement>(DIAGRAMS)].map((pre) => ({ code: pre.textContent!, node: pre, button: null as HTMLButtonElement | null, drawing: null as Drawing | null, failed: false }));
		if (!diagrams.length) return;
		type Diagram = (typeof diagrams)[number];
		const unselected = whenUnselected();
		let gone = false;

		function show(diagram: Diagram, drawing: Drawing) {
			const { width, height, title, description, src } = drawing;
			const button = diagram.button ?? Object.assign(document.createElement("button"), { type: "button", className: "diagram", onclick: () => open(diagram.drawing!) });
			const image = Object.assign(new Image(width, height), { alt: "", src });
			diagram.drawing = drawing;
			const words = [title, description].filter(Boolean).join(". ");
			button.ariaLabel = words ? `Open diagram: ${words}` : "Open diagram";
			const focused = document.activeElement === diagram.node;
			resize(diagram.node, () => {
				button.replaceChildren(image);
				if (!diagram.button) diagram.node.replaceWith(button);
			});
			if (focused) button.focus({ preventScroll: true });
			diagram.node = diagram.button = button;
		}
		async function drawNow(diagram: Diagram) {
			const drawing = drawn(diagram.code) ?? (await draw(diagram.code));
			if (gone) return;
			// What couldn't load stays observed: it is tried again when you come back to it.
			diagram.failed = drawing === null;
			if (diagram.failed) return;
			retry(); // it loads again, so maybe for the others too
			// The theme may have changed meanwhile: then that change draws it again.
			if (drawing && drawing !== drawn(diagram.code)) return;
			near.unobserve(diagram.node);
			if (!drawing || drawing === diagram.drawing) return;
			unselected(diagram.node, () => gone || show(diagram, drawing));
		}

		/** Those near the view now, the others when you get to them. */
		const again = ({ node }: Diagram) => (near.unobserve(node), near.observe(node));
		function retry() {
			for (const diagram of diagrams.filter(({ failed }) => failed)) {
				diagram.failed = false;
				again(diagram);
			}
		}

		const near = new IntersectionObserver(
			(seen) => {
				for (const { isIntersecting, target } of seen) {
					if (isIntersecting) void drawNow(diagrams.find(({ node }) => node === target)!);
				}
			},
			{ root: text.closest(scroller), rootMargin: AHEAD },
		);
		for (const diagram of diagrams) {
			const drawing = drawnBefore(diagram.code);
			if (drawing) show(diagram, drawing);
			if (!drawing || drawing !== drawn(diagram.code)) near.observe(diagram.node);
		}
		const off = [onTheme(() => diagrams.forEach(again)), onBack(retry)];
		return () => {
			gone = true;
			near.disconnect();
			off.forEach((stop) => stop());
		};
	};
