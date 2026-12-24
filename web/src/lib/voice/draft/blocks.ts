// Where a draft's blocks go as it changes. blocks.svelte.ts shows them.

/** How long a change glows, and a removed point stays, struck through. */
export const GLOW_MS = 3000;

/**
 * What to show: `now` (what the computer lists, in its order), and between it the blocks that are `shown` and should
 * `stay` a moment longer, each where it was.
 */
export function merge<T>(shown: readonly T[], now: readonly T[], stay: (block: T) => boolean): T[] {
	const listed = new Set(now);
	const list = [...shown];
	let at = 0;
	for (const block of now) {
		while (at < list.length && list[at] !== block && !listed.has(list[at]) && stay(list[at])) at++;
		if (list[at] !== block) {
			// From further down: everything before is in place.
			const was = list.indexOf(block, at);
			if (was >= 0) list.splice(was, 1);
			list.splice(at, 0, block);
		}
		at++;
	}
	return list.filter((b) => listed.has(b) || stay(b));
}
