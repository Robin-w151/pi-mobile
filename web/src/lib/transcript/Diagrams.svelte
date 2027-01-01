<!-- A message's Markdown with diagrams in it. Without one it is only shared/markdown/Markdown.svelte, which costs less. -->
<script lang="ts">
	import { chatDiagrams } from "./diagrams.ts";

	/** From Markdown.svelte. */
	const { html }: { html: string } = $props();

	const diagrams = chatDiagrams();
</script>

{#key html}<div class="md" {@attach diagrams}>{@html html}</div>{/key}
