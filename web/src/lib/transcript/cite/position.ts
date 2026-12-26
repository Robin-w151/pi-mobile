// Where the Cite button goes. It floats over the transcript beside the selected text. No DOM.

/** A rectangle on the screen, such as a `DOMRect`. */
export interface Box {
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
}
export interface Around {
	/** The boxes of the selection's first and last character. */
	first: Box;
	last: Box;
	/** What shows of the transcript. */
	view: Box;
	/** The screen's width. */
	screen: number;
	pill: { width: number; height: number };
	/** Room between the selection and the button, for the handle at its end. */
	gap: number;
	/** The connection chip over the transcript's top edge, while it shows. */
	chip?: Box;
	/** The transcript's arrows that show. They lie on the same layer as the button. */
	arrows: readonly Box[];
}

/** From the screen's and the transcript's edges, from the chip and from the arrows. */
const MARGIN = 8;

/** Whether any of the selection is in view. */
export const inView = ({ first, last, view }: Pick<Around, "first" | "last" | "view">): boolean => last.bottom >= view.top && first.top <= view.bottom;

/** The button's top left corner, in whole pixels. */
export function citePosition({ first, last, view, screen, pill, gap, chip, arrows }: Around): { x: number; y: number } {
	const top = (chip?.bottom ?? view.top) + MARGIN;
	const bottom = view.bottom - pill.height - MARGIN;
	// Below the selection's end, as the phone's own menu is above it; above its start when there is no room, else at the
	// transcript's bottom edge.
	let y = last.bottom + gap;
	const above = first.top - gap - pill.height;
	if (y > bottom) y = above >= top ? above : bottom;
	y = Math.max(top, y);

	const fit = (x: number) => Math.min(Math.max(x, MARGIN), screen - pill.width - MARGIN);
	let x = fit(last.right - pill.width / 2);
	// Never under an arrow: to its left instead.
	const under = arrows.find((a) => x < a.right + MARGIN && x + pill.width > a.left - MARGIN && y < a.bottom + MARGIN && y + pill.height > a.top - MARGIN);
	if (under) x = fit(under.left - pill.width - MARGIN);
	return { x: Math.round(x), y: Math.round(y) };
}
