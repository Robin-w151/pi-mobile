<script lang="ts">
	import { onMount, type Snippet } from "svelte";
	import "../app.css";
	import { share } from "../legacy/state.svelte.ts";
	import AppLayout from "../lib/app/AppLayout.svelte";
	import { setStores } from "../lib/app/stores.ts";

	const { children }: { children: Snippet } = $props();

	const stores = setStores();

	// The old scripts look up elements by ID as they load, so they start once the layout and its page are mounted.
	onMount(() => {
		share(stores);
		void import("../legacy/main.js");
	});
</script>

<AppLayout>{@render children()}</AppLayout>
