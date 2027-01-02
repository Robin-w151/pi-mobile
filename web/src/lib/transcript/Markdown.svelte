<!--
	Markdown of the chat, e.g. a message. It is drawn once: new text replaces everything in it, with the reader's selection. md.ts
	escapes the text, so the app may draw its HTML with {@html}, as it may that of highlight.ts (docs/ui.md, "Components").
-->
<script lang="ts">
	import Diagrams from "./Diagrams.svelte";
	import { chat, hasDiagram } from "../shared/markdown/md.ts";
	import { scrollable } from "../shared/markdown/scrollable.ts";

	const { text }: { text: string } = $props();
	const html = $derived(scrollable(chat(text)));
</script>

{#if hasDiagram(html)}<Diagrams {html} />{:else}<div class="md">{@html html}</div>{/if}
