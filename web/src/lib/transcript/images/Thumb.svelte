<!-- One image, small. A tap opens the viewer. -->
<script lang="ts">
	import { flushSync, onMount } from "svelte";
	import Icon from "../../shared/icon/Icon.svelte";
	import { getTranscriptStore } from "../transcript.svelte.ts";
	import { getImagesStore, type ImageOwner } from "./images.svelte.ts";

	const { image, i, count }: { image: ImageOwner; i: number; count: number } = $props();

	const images = getImagesStore();
	const { scroll } = getTranscriptStore();
	let button: HTMLElement;
	/** The image once it is decoded. This element itself goes on the page: a new one with the same `src` would have no size at first. */
	let ready = $state.raw<HTMLImageElement>();
	let missing = $state(false);

	onMount(async () => {
		try {
			const img = new Image();
			img.alt = "";
			img.src = await images.load(image, i);
			await img.decode();
			// A single image takes its own shape now; at the end of the transcript, the end stays in view.
			const stick = button?.isConnected && scroll.following;
			ready = img;
			flushSync();
			if (stick) scroll.toEnd();
		} catch {
			missing = true;
		}
	});
</script>

<button bind:this={button} class={["thumb", { missing }]} type="button" aria-label={count === 1 ? "Open image" : `Open image ${i + 1} of ${count}`} onclick={() => images.view(image, i, count)} {@attach ready && ((node) => node.append(ready!))}>{#if !ready}<Icon name="image" />{/if}</button>
