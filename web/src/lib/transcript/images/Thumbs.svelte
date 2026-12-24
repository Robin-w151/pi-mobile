<!-- The images of a message or a tool result, as a strip of thumbnails. -->
<script lang="ts">
	import type { Snippet } from "svelte";
	import type { ImageOwner } from "./images.svelte.ts";
	import Thumb from "./Thumb.svelte";

	/** `children`: what follows the images in the strip. */
	const { image, count, class: cls = "", children }: { image: ImageOwner; count: number; class?: string; children?: Snippet } = $props();
</script>

<div class={["thumbs", { one: count === 1 }, cls]}>
	{#each { length: count }, i}<Thumb {image} {i} {count} />{/each}
	{@render children?.()}
</div>
