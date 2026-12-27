// How wide the documents beside the chat are. It is remembered as a share of the window, so it fits other windows too.

/** The least the chat and the document keep, in pixels. */
const CHAT = 400;
const DOCUMENT = 420;

export const HALF = 0.5;

/** The narrowest and the widest a document can be in a window. */
export const limits = (window: number): { min: number; max: number } => ({ min: DOCUMENT, max: window - CHAT });

/** The nearest width a document can have. */
export function fit(width: number, window: number): number {
	const { min, max } = limits(window);
	return Math.round(Math.max(min, Math.min(max, width)));
}

/** What was remembered, or half when that is missing or broken. */
export const shareFrom = (stored: unknown): number => (typeof stored === "number" && stored > 0 && stored < 1 ? stored : HALF);
