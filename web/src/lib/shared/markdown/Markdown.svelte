<!--
	Markdown, e.g. a message. It is drawn once: new text replaces everything in it, with the reader's selection. md.ts
	escapes the text, so its HTML is the only one the app draws with {@html} (docs/ui.md, "Components").
-->
<script lang="ts">
	import { chat } from "./md.ts";
	import { scrollable } from "./scrollable.ts";

	/** `render`: `doc` of md.ts for a whole document. */
	const { text, render = chat }: { text: string; render?: (src: string) => string } = $props();
</script>

<div class="md">{@html scrollable(render(text))}</div>
