<!-- The connection chip: the computer of the session on screen can't be reached. -->
<script lang="ts">
	import { getConnectionStore } from "./connection.svelte.ts";

	/** `onshow`: it appeared or went, and the transcript under it makes room or takes it back. */
	const { onshow }: { onshow: (shown: boolean) => void } = $props();

	const connection = getConnectionStore();

	/** The computer whose state changed last. Until one did, the app is connecting for the first time and says so itself. */
	let last = $state<string>();
	$effect(() => connection.listen({ state: (id) => (last = id) }));

	const shown = $derived(!!connection.device && !connection.online && !!connection.get(last));
	const name = $derived(connection.several ? connection.get(connection.machineOf(connection.onScreen) || last)?.name : "");

	let was = false;
	$effect(() => {
		if (shown === was) return;
		was = shown;
		onshow(shown);
	});
</script>

<div id="banner" class="banner" hidden={!shown} role="status">
	{#if shown}<span class="spinner" aria-hidden="true"></span><span>{name ? `Reconnecting to ${name}…` : "Reconnecting…"}</span>{/if}
</div>
