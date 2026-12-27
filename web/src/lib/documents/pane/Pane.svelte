<!-- The documents beside the chat, on a wide window: their tabs, and the one on screen. Not a dialog: the chat stays usable. -->
<script lang="ts">
	import Icon from "../../shared/icon/Icon.svelte";
	import { getSheetStore } from "../../shared/sheet/sheet.svelte.ts";
	import Document from "../Document.svelte";
	import { getDocumentsStore } from "../documents.svelte.ts";
	import type { Reader } from "../reader.svelte.ts";
	import Divider from "./Divider.svelte";
	import Strip from "./Strip.svelte";

	const { reader }: { reader: Reader } = $props();

	const documents = getDocumentsStore();
	const sheets = getSheetStore();

	/** What the pane takes of the window. What floats over the chat goes by it too (app.css). */
	function takeRoom() {
		const { style } = window.document.documentElement;
		style.setProperty("--pane", `${documents.width}px`);
		return () => style.removeProperty("--pane");
	}
	const title = () => window.document.getElementById("docTab")!;
	/** Escape in the pane; elsewhere, such as in the message box, it leaves the documents open. */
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
<section id="docPane" class="doc-pane" aria-label={reader.name} {onkeydown} {@attach takeRoom}>
	<Divider />
	<div class="doc-head">
		<Strip />
		<button class="icon-btn" aria-label="Close {reader.name}" onclick={() => documents.close()}><Icon name="x" /></button>
	</div>
	<div id="docPanel" class="doc-frame" role="tabpanel" aria-labelledby="docTab">
		{#key reader}
			<div class="subtitle">{reader.where}</div>
			<Document {reader} {title} oncloseall={documents.tabs.length > 1 ? documents.closeAll : undefined} covered={!!sheets.current} />
		{/key}
	</div>
</section>
