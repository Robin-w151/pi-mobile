<!--
	The strip over the text field: the recorder with its waveform and time, then how the dictation went. It says each
	thing in the same place. The waveform is drawn on its canvas in every frame by the store.
-->
<script lang="ts">
	import { getDraftStore } from "../draft/draft.svelte.ts";
	import { getDictationStore, StripKind } from "./dictation.svelte.ts";

	const dictation = getDictationStore();
	const draft = getDraftStore();

	const strip = $derived(dictation.strip);
	/** The recording feeds the draft on screen. */
	const drafting = $derived(strip?.kind === StripKind.Recording && draft.forming);
	const change = $derived(strip?.kind === StripKind.Recording && strip.change);
</script>

<div id="dictBar" class={["dict-bar", { drafting }]} hidden={!strip} data-kind={strip?.kind} aria-live="polite">
	{#if strip?.kind === StripKind.Recording}
		<button class="rec-x" title="Cancel" aria-label={change ? "Cancel the change" : drafting ? "Stop and keep the draft as text" : "Cancel dictation"} onclick={() => dictation.finish(false)}
			><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button
		>
		<canvas class="wave" aria-hidden="true" {@attach dictation.wave}></canvas>
		<span class={["rec-time", { warn: dictation.warns }]}>{dictation.time}</span>
		<span class="rec-hint">{dictation.hint}</span>
		<button class="rec-done" title="Done" aria-label={change ? "Apply the change" : drafting ? "Finish the draft" : "Finish dictation"} onclick={() => dictation.finish(true)}
			><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></button
		>
	{:else if strip}
		<span class="grow">{dictation.wordForWord && strip.kind === StripKind.Review ? "What you said, word for word." : strip.text}</span>
		{#if strip.kind === StripKind.Review}
			<button class="chip" title="Show what you said word for word" onclick={dictation.toggleRaw}>{dictation.wordForWord ? "distilled" : "raw"}</button>
			<button class="chip" title="Put back what you had typed" onclick={dictation.undo}>undo</button>
		{/if}
	{/if}
</div>
