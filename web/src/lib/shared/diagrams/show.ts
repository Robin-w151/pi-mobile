// Puts the diagrams of a text in the place of their code, which shows until then, and for good when it can't be drawn.

import { DIAGRAMS } from "../markdown/md.ts";
import { whenUnselected } from "../unselected.svelte.ts";
import { draw, drawn, type Drawing, onTheme } from "./diagrams.ts";

interface Options {
	/** What scrolls the text. */
	scroller: string;
	/** Does what `change` does to the height of `node`, and keeps what you read in its place. */
	resize: (node: HTMLElement, change: () => void) => void;
	/** Shows a diagram in full size. */
	open: (drawing: Drawing) => void;
}

/** How far from the view a diagram is drawn: soon enough to be there when you get to it. */
const AHEAD = "800px 0px";

/** For `{@attach}`, on an element whose Markdown is drawn already and stays as it is. Svelte components only. */
export const showDiagrams =
	({ scroller, resize, open }: Options) =>
	(text: HTMLElement): (() => void) | void => {
		const diagrams = [...text.querySelectorAll<HTMLElement>(DIAGRAMS)].map((pre) => ({ code: pre.textContent!, node: pre, button: null as HTMLButtonElement | null, drawing: null as Drawing | null }));
		if (!diagrams.length) return;
		type Diagram = (typeof diagrams)[number];
		const unselected = whenUnselected();
		let gone = false;

		function show(diagram: Diagram, drawing: Drawing) {
			const { width, height, title, src } = drawing;
			const button = diagram.button ?? Object.assign(document.createElement("button"), { type: "button", className: "diagram", onclick: () => open(diagram.drawing!) });
			const image = Object.assign(new Image(width, height), { alt: "", src });
			diagram.drawing = drawing;
			button.ariaLabel = title ? `Open diagram: ${title}` : "Open diagram";
			resize(diagram.node, () => {
				button.replaceChildren(image);
				if (!diagram.button) diagram.node.replaceWith(button);
			});
			diagram.node = diagram.button = button;
		}
		async function drawNow(diagram: Diagram) {
			const drawing = drawn(diagram.code) ?? (await draw(diagram.code));
			// The theme may have changed meanwhile: then that change draws it again.
			if (gone || !drawing || drawing !== drawn(diagram.code)) return;
			unselected(diagram.node, () => gone || show(diagram, drawing));
		}

		const near = new IntersectionObserver(
			(seen) => {
				for (const { isIntersecting, target } of seen) {
					if (!isIntersecting) continue;
					near.unobserve(target);
					void drawNow(diagrams.find(({ node }) => node === target)!);
				}
			},
			{ root: text.closest(scroller), rootMargin: AHEAD },
		);
		for (const diagram of diagrams) {
			const drawing = drawn(diagram.code);
			if (drawing) show(diagram, drawing);
			else near.observe(diagram.node);
		}
		// In the other theme: those on screen now, the others when you get to them.
		const off = onTheme(() => diagrams.forEach(({ node }) => (near.unobserve(node), near.observe(node))));
		return () => {
			gone = true;
			near.disconnect();
			off();
		};
	};
