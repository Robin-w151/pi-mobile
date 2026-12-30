<!--
	The documents beside the chat, on a wide window: their tabs, and the one on screen. Not a dialog: the chat stays usable.
	In full width it has the whole window for a while, and says what waits in the chat.
-->
<script lang="ts">
	import { untrack } from "svelte";
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import { getSessionsStore } from "../../sessions/sessions.svelte.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import { getSheetStore } from "../../shared/sheet/sheet.svelte.ts";
	import { getImagesStore } from "../../transcript/images/images.svelte.ts";
	import { getDictationStore } from "../../voice/dictation/dictation.svelte.ts";
	import { getVoiceModeStore } from "../../voice/mode/voice-mode.svelte.ts";
	import Document from "../Document.svelte";
	import { getDocumentsStore } from "../documents.svelte.ts";
	import type { Reader } from "../reader.svelte.ts";
	import Divider from "./Divider.svelte";
	import Strip from "./Strip.svelte";
	import Waiting from "./Waiting.svelte";
	import { Waits } from "./waits.ts";

	const { reader }: { reader: Reader } = $props();

	const documents = getDocumentsStore();
	const sheets = getSheetStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const images = getImagesStore();
	const dictation = getDictationStore();
	const voiceMode = getVoiceModeStore();

	/** In full width: what the chat would tell you. */
	const waits = $derived.by(() => {
		if (!documents.full) return null;
		if (sessions.questions.length) return Waits.Question;
		if (sessions.elsewhere.length) return Waits.Elsewhere;
		// The session's own computer before another one that refused this phone.
		if (connection.reconnecting) return Waits.Connection;
		return connection.refused.length ? Waits.Refused : null;
	});
	let text = $state<Document>();
	$effect.pre(() => {
		void waits;
		untrack(() => text?.hold());
	});
	/** The button would hide the recorder. */
	const locked = $derived(!documents.full && dictation.recording);
	const label = $derived(documents.full ? "Show chat" : "Full width");

	/** What the pane takes of the window. What floats over the chat goes by it too (app.css). */
	function takeRoom() {
		const { style } = window.document.documentElement;
		style.setProperty("--pane", `${documents.full ? documents.room : documents.width}px`);
		return () => style.removeProperty("--pane");
	}
	const title = () => window.document.getElementById("docTab")!;
	let section: HTMLElement;
	/** Escape in the pane; elsewhere, such as in the message box, it leaves the documents open. */
	function onkeydown(e: KeyboardEvent) {
		if (e.key !== "Escape" || e.defaultPrevented) return;
		e.preventDefault();
		// A popover goes first, as in a sheet.
		const pop = section.querySelector<HTMLElement>("[popover][data-open]");
		if (pop) pop.hidePopover();
		else if (documents.full) documents.showChat();
		else documents.close();
	}
	/** In full width there is nothing else on the page, so it also counts when nothing has the focus. Before a sheet closes with it. */
	function onkeydowncapture(e: KeyboardEvent) {
		const covered = !!sheets.current || !!images.viewing || !!voiceMode.view;
		if (documents.full && !covered && e.target === window.document.body) onkeydown(e);
	}
</script>

<svelte:window {onkeydowncapture} />

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (✕ does the same) -->
<section bind:this={section} id="docPane" class="doc-pane" aria-label={reader.name} {onkeydown} {@attach takeRoom}>
	{#if !documents.full}<Divider />{/if}
	<div class="doc-head">
		<Strip />
		<button id="docFull" class="icon-btn" aria-label={label} title={locked ? "Finish your dictation first" : label} disabled={locked} onclick={() => (documents.full ? documents.showChat() : documents.fill())}><Icon name={documents.full ? "split" : "widen"} /></button>
		<button class="icon-btn" aria-label="Close {reader.name}" onclick={() => documents.close()}><Icon name="x" /></button>
	</div>
	<div id="docPanel" class="doc-frame" role="tabpanel" aria-labelledby="docTab">
		<Waiting what={waits} />
		{#key reader}
			<div class="subtitle">{reader.where}</div>
			<Document bind:this={text} {reader} {title} oncloseall={documents.tabs.length > 1 ? documents.closeAll : undefined} above={waits} covered={!!sheets.current} />
		{/key}
	</div>
</section>
