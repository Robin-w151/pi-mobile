<!--
	Markdown, e.g. a message. It is drawn once: new text replaces everything in it, with the reader's selection. md.ts
	escapes the text, so the app may draw its HTML with {@html}, as it may that of highlight.ts (docs/ui.md, "Components").
-->
<script lang="ts">
	import { chat } from "./md.ts";
	import { scrollable } from "./scrollable.ts";

	/** `render`: `doc` of md.ts for a whole document. `cls`: more classes. */
	const { text, render = chat, cls }: { text: string; render?: (src: string) => string; cls?: string } = $props();
</script>

<div class={["md", cls]}>{@html scrollable(render(text))}</div>
