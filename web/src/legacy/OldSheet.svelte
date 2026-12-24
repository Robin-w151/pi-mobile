<!-- The content of a sheet the old scripts build: an element that they fill and Svelte leaves alone. -->
<script>
	import { untrack } from "svelte";

	const { build } = $props();

	/** Once: what `build` reads from the stores must not build it again. */
	const fill = (node) => untrack(() => build(node));
</script>

<div class="sheet-old" {@attach fill}></div>
