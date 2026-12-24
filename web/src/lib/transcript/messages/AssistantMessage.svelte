<!-- pi's message once it is finished: text, thinking and tool steps. -->
<script lang="ts">
	import Icon from "../../shared/icon/Icon.svelte";
	import Markdown from "../../shared/markdown/Markdown.svelte";
	import type { MessageEntry } from "../items.svelte.ts";
	import DocumentStep from "../tools/DocumentStep.svelte";
	import ToolStep from "../tools/ToolStep.svelte";
	import Thinking from "./Thinking.svelte";

	const { entry, agent }: { entry: MessageEntry; agent: string } = $props();

	// svelte-ignore state_referenced_locally (another message gets another component)
	const { item } = entry;
</script>

<div id="i-{item.id}" class={item.old ? "msg assistant old" : "msg assistant"}>
	{#each entry.parts as part (part)}
		{#if part.t === "text"}
			<Markdown text={part.text} />
		{:else if part.t === "thinking"}
			<Thinking text={part.text} open={part.open} />
		{:else if part.docs}
			<DocumentStep step={part.step} docs={part.docs} {agent} />
		{:else}
			<ToolStep step={part.step} id="t-{part.step.id}" {agent} />
		{/if}
	{/each}
	{#if item.stop === "aborted"}
		<div class="err-line stopped"><Icon name="stop" class="md" /><span>Stopped</span></div>
	{:else if item.error}
		<div class="err-line"><Icon name="alert" class="md" /><span>{item.error}</span></div>
	{/if}
</div>
