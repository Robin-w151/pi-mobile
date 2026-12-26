<!-- A document beside the chat, on a wide window. Not a dialog: the chat stays usable. -->
<script lang="ts">
	import Icon from "../../shared/icon/Icon.svelte";
	import Document from "../Document.svelte";
	import { getDocumentsStore } from "../documents.svelte.ts";
	import type { Reader } from "../reader.svelte.ts";

	const { reader }: { reader: Reader } = $props();

	const documents = getDocumentsStore();

	/** What the pane takes of the window. What floats over the chat goes by it too (app.css). */
	function takeRoom() {
		const { style } = window.document.documentElement;
		style.setProperty("--pane", "50vw");
		return () => style.removeProperty("--pane");
	}
	const title = () => window.document.getElementById("docTitle")!;
	/** Escape in the pane; elsewhere, such as in the message box, it leaves the document open. */
	function onkeydown(e: KeyboardEvent) {
		if (e.key !== "Escape" || e.defaultPrevented) return;
		e.preventDefault();
		// A popover goes first, as in a sheet.
		const pop = (e.currentTarget as HTMLElement).querySelector<HTMLElement>("[popover][data-open]");
		if (pop) pop.hidePopover();
		else documents.close();
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (✕ does the same) -->
<section id="docPane" class="doc-pane doc-frame" aria-labelledby="docTitle" {onkeydown} {@attach takeRoom}>
	{#key reader}
		<div class="sheet-head doc-head">
			<div class="grow">
				<h2 id="docTitle" tabindex="-1" {@attach (h) => h.focus({ preventScroll: true })}>{reader.name}</h2>
				<div class="subtitle">{reader.where}</div>
			</div>
			<button class="icon-btn" aria-label="Close {reader.name}" onclick={documents.close}><Icon name="x" /></button>
		</div>
		<Document {reader} {title} />
	{/key}
</section>
