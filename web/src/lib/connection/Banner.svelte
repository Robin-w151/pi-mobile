<!-- The connection chip: the computer of the session on screen can't be reached. -->
<script lang="ts">
	import { getConnectionStore } from "./connection.svelte.ts";

	/** `onshow`: it appeared or went, and the transcript under it makes room or takes it back. */
	const { onshow }: { onshow: (shown: boolean) => void } = $props();

	const connection = getConnectionStore();

	const words = $derived(connection.reconnecting);
	const shown = $derived(!!words);

	let was = false;
	$effect(() => {
		if (shown === was) return;
		was = shown;
		onshow(shown);
	});
</script>

<div id="banner" class="banner" hidden={!shown} role="status">
	{#if shown}<span class="spinner" aria-hidden="true"></span><span>{words}</span>{/if}
</div>
