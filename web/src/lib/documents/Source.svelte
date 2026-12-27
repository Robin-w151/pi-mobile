<!--
	A file as it is, character by character: source code, whose lines don't wrap, or plain text. It has no scroll bar of its
	own, as that would be at the end of the file: .doc-body scrolls it, also sideways (app.css). One text in one <pre>, not an
	element for each line: placeOf (shared/place.ts) and selecting stay fast in a long file.
-->
<script lang="ts">
	/** `wrap`: for prose. */
	const { text, wrap }: { text: string; wrap: boolean } = $props();

	/** Without a byte order mark, and with the line ends of a page. */
	const shown = $derived(text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n"));
</script>

<div class={["doc-text", "source", { wrap }]}><pre>{shown}</pre></div>
