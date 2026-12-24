<!-- The last line of a message that didn't end by itself: you stopped it, or it failed. -->
<script lang="ts">
	import type { Item } from "../../../../../src/protocol.ts";
	import Icon from "../../shared/icon/Icon.svelte";

	const { item }: { item: Extract<Item, { k: "assistant" }> } = $props();
</script>

{#if item.stop === "aborted"}
	<div class="err-line stopped"><Icon name="stop" class="md" /><span>Stopped</span></div>
{:else if item.error}
	<div class="err-line"><Icon name="alert" class="md" /><span>{item.error}</span></div>
{/if}
