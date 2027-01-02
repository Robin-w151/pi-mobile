<!--
	A Markdown file, formatted. Its code blocks that name their language are plain at first, and get their colours one after the
	other when the highlighter answers. They are the same characters in the same <code>, so nothing moves, and a block keeps
	how far you scrolled it. While you select, only the blocks in the selection wait. Messages don't use this, so they pay
	nothing for it. Diagrams take the place of their code, and what you read stays in its place.
-->
<script lang="ts">
	import { untrack } from "svelte";
	import { getConnectionStore } from "../connection/connection.svelte.ts";
	import { getImagesStore } from "../transcript/images/images.svelte.ts";
	import { showDiagrams } from "../shared/diagrams/show.ts";
	import { highlight } from "../shared/highlight/highlighter.ts";
	import { doc } from "../shared/markdown/md.ts";
	import { scrollable } from "../shared/markdown/scrollable.ts";
	import { blocksToColour, PIECES_MAX, piecesOf } from "./kind.ts";
	import type { Reader } from "./reader.svelte.ts";
	import { whenUnselected } from "../shared/unselected.svelte.ts";

	/** `text` is what `reader` shows. */
	const { reader, text }: { reader: Reader; text: string } = $props();

	let formatted: HTMLElement;
	const draw = whenUnselected();
	const connection = getConnectionStore();
	// svelte-ignore state_referenced_locally (another reader gets another component)
	const diagrams = showDiagrams({ scroller: ".doc-body", resize: reader.resize, open: getImagesStore().viewDiagram, onBack: (again) => connection.listen({ hello: again }) });
	$effect(() => {
		void text; // another one is on the page now
		return diagrams(formatted);
	});

	$effect(() => {
		const all = [...formatted.querySelectorAll<HTMLElement>("pre[data-lang]")];
		const blocks = blocksToColour(all.map((pre) => ({ pre, word: pre.dataset.lang!, code: pre.textContent! })));
		const colour = (i: number, html: string | undefined) => {
			if (html === undefined) return;
			const { pre } = blocks[i];
			// As safe as with {@html}: it comes from highlight.ts.
			draw(pre, () => void (pre.firstElementChild!.innerHTML = html));
		};
		// Coming back to a tab: those it had.
		const kept = untrack(() => reader.coloured);
		const done = kept?.text === text ? kept.html : [];
		done.forEach((html, i) => colour(i, html));

		let pieces = done.reduce((sum, html) => sum + piecesOf(html), 0);
		let current = true;
		void (async () => {
			// One at a time, so that a text you leave doesn't keep the highlighter from the next one.
			for (let i = done.length; i < blocks.length; i++) {
				const html = await highlight(blocks[i].code, blocks[i].language);
				// Another text, or it left the page. Without a worker the rest stays plain: each would wait for it again.
				if (!current || html === null) return;
				// A block that can't be coloured stays plain, and so does one with too many pieces. The others go on.
				const fits = pieces + piecesOf(html) <= PIECES_MAX;
				if (fits) pieces += piecesOf(html);
				done.push(fits ? html : undefined);
				reader.coloured = { text, html: done };
				colour(i, done[i]);
			}
		})();
		return () => void (current = false);
	});
</script>

<div bind:this={formatted} class="md doc-text">{@html scrollable(doc(text))}</div>
