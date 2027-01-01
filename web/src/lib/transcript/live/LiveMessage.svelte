<!--
	The message pi is writing. Once it is finished it stays this component, so nothing closes or loses its selection; a
	message that was loaded is an AssistantMessage.
-->
<script lang="ts">
	import { chatDiagrams } from "../diagrams.ts";
	import Outcome from "../messages/Outcome.svelte";
	import DocumentStep from "../tools/DocumentStep.svelte";
	import ToolStep from "../tools/ToolStep.svelte";
	import type { LiveMessage } from "./live.svelte.ts";
	import LiveCall from "./LiveCall.svelte";
	import LiveThinking from "./LiveThinking.svelte";

	const { message, agent }: { message: LiveMessage; agent: string } = $props();

	const diagrams = chatDiagrams();
</script>

<div id="i-{message.item?.id ?? message.key}" class="msg assistant" data-ts={message.item?.ts}>
	{#each message.parts as part (part)}
		{#if part.t === "text"}
			<div class="md" {@attach part.attach} {@attach message.item && diagrams}></div>
		{:else if part.t === "thinking"}
			<LiveThinking {part} />
		{:else if !part.step}
			<LiveCall {part} />
		{:else if part.docs}
			<DocumentStep step={part.step} docs={part.docs} {agent} />
		{:else}
			<ToolStep step={part.step} id="t-{part.step.id}" {agent} />
		{/if}
	{/each}
	{#if message.item}<Outcome item={message.item} />{/if}
</div>
