<script lang="ts">
	import { onMount, type Snippet } from "svelte";
	import "../app.css";
	import AppLayout from "../lib/app/AppLayout.svelte";
	import { start } from "../lib/app/start.ts";
	import { setStores } from "../lib/app/stores.ts";
	import { giveToTests } from "../lib/shared/testing.ts";

	const { children }: { children: Snippet } = $props();

	const stores = setStores();

	onMount(() => {
		const stop = start(stores);
		giveToTests(stores);
		return stop;
	});
</script>

<AppLayout>{@render children()}</AppLayout>
