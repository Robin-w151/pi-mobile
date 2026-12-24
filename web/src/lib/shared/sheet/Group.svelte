<!-- A block of rows. -->
<script lang="ts">
	import type { Snippet } from "svelte";

	const { children }: { children: Snippet } = $props();
</script>

<div class="group">{@render children()}</div>
