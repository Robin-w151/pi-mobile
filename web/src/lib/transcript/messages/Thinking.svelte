<!-- What pi thought, collapsed. Its icons are written out, as in ToolStep.svelte. -->
<script lang="ts">
	import Markdown from "../../shared/markdown/Markdown.svelte";

	const { text }: { text: string } = $props();
</script>

<details class="thinking">
	<summary><svg class="i sm" aria-hidden="true"><use href="#i-sparkle" /></svg><span>Thought</span><svg class="i chev" aria-hidden="true"><use href="#i-chev-right" /></svg></summary>
	{#if text}<Markdown {text} />{/if}
</details>
