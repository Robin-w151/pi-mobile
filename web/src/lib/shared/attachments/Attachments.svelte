<!-- The strip of attachments with their remove buttons: the composer's, or an edit's. Hidden while there are none. -->
<script lang="ts">
	import { flushSync } from "svelte";
	import Icon from "../icon/Icon.svelte";
	import type { AttachmentList } from "./attachments.svelte.ts";
	import FileChip from "./FileChip.svelte";
	import { type Attachment, isNew } from "./files.ts";

	interface Props {
		attachments: AttachmentList;
		/** They are on their way: none can be removed. */
		disabled?: boolean;
		/** Gets the focus once the last one is removed. Not a text field: that would bring up the keyboard. */
		next: () => HTMLElement;
		id?: string;
		class?: string;
	}
	const { attachments, disabled = false, next, id, class: cls }: Props = $props();

	let box: HTMLElement;
	const images: readonly Attachment[] = $derived(attachments.list.filter((a) => a.kind === "image"));
	/** " 2", when there are several images. */
	const number = (a: Attachment) => (images.length > 1 ? ` ${images.indexOf(a) + 1}` : "");

	function remove(a: Attachment, i: number) {
		const focused = box.contains(document.activeElement);
		attachments.remove([a]);
		flushSync();
		// On an iPhone a tap leaves the focus where it was, maybe in the text with the keyboard up.
		if (!focused) return;
		// The button is gone with its attachment: keep the focus in the strip, or on what adds another.
		const left = box.querySelectorAll<HTMLElement>(".att-x");
		(left[Math.min(i, left.length - 1)] ?? next()).focus({ preventScroll: true });
	}
</script>

<div bind:this={box} {id} class={["attachments", cls]} hidden={!attachments.list.length}>
	{#each attachments.list as a, i (a)}
		<div class="att">
			{#if a.kind === "file"}
				<FileChip name={a.name} size={"size" in a ? a.size : undefined} />
			{:else if isNew(a)}
				<img src={a.preview} alt="Attached image{number(a)}" />
			{:else}
				<!-- Still coming from pi's computer. -->
				{#await a.load}
					<img alt="Attached image{number(a)}" />
				{:then src}
					<img {src} alt="Attached image{number(a)}" />
				{:catch}
					<img class="missing" alt="Attached image{number(a)}" />
				{/await}
			{/if}
			<!-- A 44 px target over the thumbnail's corner; the visible 24 px disc sits in its top-right. -->
			<button class="att-x" {disabled} aria-label="Remove {a.kind === 'file' ? a.name : `image${number(a)}`}" onclick={() => remove(a, i)}><span class="att-x-face"><Icon name="x" /></span></button>
		</div>
	{/each}
</div>
