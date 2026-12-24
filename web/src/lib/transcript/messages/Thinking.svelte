<!-- What pi thought, collapsed. Its icons are written out, as in ToolStep.svelte. -->
<script lang="ts">
	import Markdown from "../../shared/markdown/Markdown.svelte";

	/** `open`: how it starts. */
	const { text, open }: { text: string; open: boolean } = $props();
</script>

<details class="thinking" {open}>
	<summary><svg class="i sm" aria-hidden="true"><use href="#i-sparkle" /></svg><span>Thought</span><svg class="i chev" aria-hidden="true"><use href="#i-chev-right" /></svg></summary>
	{#if text}<Markdown {text} />{/if}
</details>
