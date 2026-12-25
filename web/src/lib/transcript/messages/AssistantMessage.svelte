<!-- pi's message, finished when it loaded: text, thinking and tool steps. One you saw it write is a live/LiveMessage. -->
<script lang="ts">
	import Markdown from "../../shared/markdown/Markdown.svelte";
	import type { MessageEntry } from "../items.svelte.ts";
	import DocumentStep from "../tools/DocumentStep.svelte";
	import ToolStep from "../tools/ToolStep.svelte";
	import Outcome from "./Outcome.svelte";
	import Thinking from "./Thinking.svelte";

	const { entry, agent }: { entry: MessageEntry; agent: string } = $props();

	// svelte-ignore state_referenced_locally (another message gets another component)
	const { item } = entry;
</script>

<div id="i-{item.id}" class={item.old ? "msg assistant old" : "msg assistant"} data-ts={item.ts}>
	{#each entry.parts as part (part)}
		{#if part.t === "text"}
			<Markdown text={part.text} />
		{:else if part.t === "thinking"}
			<Thinking text={part.text} />
		{:else if part.docs}
			<DocumentStep step={part.step} docs={part.docs} {agent} />
		{:else}
			<ToolStep step={part.step} id="t-{part.step.id}" {agent} />
		{/if}
	{/each}
	{#if item.stop === "aborted" || item.error}<Outcome {item} />{/if}
</div>
