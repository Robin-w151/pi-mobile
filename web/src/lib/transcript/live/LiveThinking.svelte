<!-- What pi thinks while it streams, and in the message it finishes. Looks like messages/Thinking.svelte. -->
<script lang="ts">
	import Icon from "../../shared/icon/Icon.svelte";
	import Markdown from "../../shared/markdown/Markdown.svelte";
	import type { LiveThinking } from "./live.svelte.ts";

	const { part }: { part: LiveThinking } = $props();
</script>

<details class="thinking" ontoggle={(e) => part.toggled(e.currentTarget.open)}>
	<summary><Icon name="sparkle" class="sm" /><span>{part.final === null ? "Thinking" : "Thought"}</span><Icon name="chev-right" class="chev" /></summary>
	{#if part.final !== null}
		<Markdown text={part.final} />
	{:else if part.begun}
		<div class="md thinking-live" {@attach part.attach}></div>
	{/if}
</details>
