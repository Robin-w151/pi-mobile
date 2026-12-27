<!-- What you can do with an open document, besides reading it: a ⋯ button and its popover. -->
<script lang="ts">
	import { copyText } from "../shared/clipboard.ts";
	import { downloadText } from "../shared/download.ts";
	import Icon from "../shared/icon/Icon.svelte";
	import Popover from "../shared/popover/Popover.svelte";
	import Row from "../shared/sheet/Row.svelte";
	import { getToastsStore } from "../shared/toasts/toasts.svelte.ts";
	import { Kind, kindOf } from "./kind.ts";
	import type { ShownDocument } from "./reading.ts";

	interface Props {
		/** The text on screen, once there is one. */
		shown: ShownDocument | null;
		/** Opens the list of all documents. */
		onall: () => void;
		/** Closes all that are open, where there are several. */
		oncloseall?: () => void;
	}
	const { shown, onall, oncloseall }: Props = $props();

	const toasts = getToastsStore();
	const part = $derived(shown?.truncated ? "Only the start" : undefined);

	let popover: Popover;

	const copy = () => copyText(shown!.text, toasts);
	/** Only Markdown says what it is: a browser may add an ending that fits the type, e.g. ".txt" to "Makefile". */
	const download = () => downloadText(shown!.text, shown!.name, kindOf(shown!.name) === Kind.Markdown ? "text/markdown" : "application/octet-stream");
	/** Closes first, which gives the focus back to what had it. */
	function choose(action: () => void) {
		popover.close();
		action();
	}
</script>

<Popover bind:this={popover} id="docActions" label="Document actions" buttonLabel="Document actions" buttonCls="only-icon doc-more" end>
	{#snippet button()}<Icon name="more" class="md" />{/snippet}
	<Row lead="file" title="All documents" onclick={() => choose(onall)} />
	{#if shown}
		{#if navigator.clipboard}<Row lead="copy" title="Copy to clipboard" sub={part} onclick={() => choose(copy)} />{/if}
		<Row lead="download" title="Download file" sub={part} onclick={() => choose(download)} />
	{/if}
	{#if oncloseall}<Row lead="x" title="Close all documents" onclick={() => choose(oncloseall)} />{/if}
</Popover>
