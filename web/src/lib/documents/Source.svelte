<!--
	A file as it is, character by character: source code, whose lines don't wrap, or plain text. It has no scroll bar of its
	own, as that would be at the end of the file: .doc-body scrolls it, also sideways (app.css). All of it is in one <pre>, without an
	element for each line: placeOf (shared/place.ts) and selecting stay fast in a long file.

	Source code is plain at first, and gets its colours when the highlighter answers. They are the same characters in the same
	<pre>, so nothing moves. Drawing them would drop what you selected, so they wait while you select.
-->
<script lang="ts">
	import { untrack } from "svelte";
	import { highlight } from "../shared/highlight/highlighter.ts";
	import { languageToColour } from "./kind.ts";
	import type { Reader } from "./reader.svelte.ts";

	/** `text` is what `reader` shows. `wrap`: for prose. */
	const { reader, text, wrap }: { reader: Reader; text: string; wrap: boolean } = $props();

	let pre: HTMLElement;
	/** Without a byte order mark, and with the line ends of a page. */
	const shown = $derived(text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n"));
	const language = $derived(languageToColour(reader.name, text));

	/** The colours that may be drawn. Coming back to a tab, those it had. */
	let drawn = $state.raw(untrack(() => reader.coloured));
	/** Never those of another text. */
	const html = $derived(drawn?.text === shown ? drawn.html : undefined);
	/** A press in the text: a selection may start with it. */
	let pressed = false;

	$effect(() => {
		const code = shown;
		if (!language || untrack(() => reader.coloured)?.text === code) return;
		let current = true;
		void highlight(code, language).then((html) => {
			if (!current || html === undefined) return;
			reader.coloured = { text: code, html };
			draw();
		});
		// Another text, or it left the page.
		return () => void (current = false);
	});

	/** Draws the colours that came, unless you are selecting. Called again when that is over. */
	function draw() {
		const selection = getSelection();
		if (drawn === reader.coloured || pressed || (selection && !selection.isCollapsed && selection.containsNode(pre, true))) return;
		drawn = reader.coloured;
	}
	function release() {
		pressed = false;
		draw();
	}
</script>

<svelte:document onselectionchange={draw} />
<svelte:window onpointerdown={(e) => (pressed = pre.contains(e.target as Node))} onpointerup={release} onpointercancel={release} />

<div class={["doc-text", "source", { wrap }]}><pre bind:this={pre}>{#if html === undefined}{shown}{:else}{@html html}{/if}</pre></div>
