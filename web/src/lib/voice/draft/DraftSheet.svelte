<!--
	The draft of a long dictation, in the composer: it forms while you talk, then waits for changes by voice or as text,
	and for Send, which is the composer's.
-->
<script lang="ts">
	import { getComposerStore } from "../../composer/composer.svelte.ts";
	import { chat } from "../../shared/markdown/md.ts";
	import { scrollable } from "../../shared/markdown/scrollable.ts";
	import { motionless } from "./blocks.svelte.ts";
	import { DraftState, getDraftStore } from "./draft.svelte.ts";

	const composer = getComposerStore();
	const draft = getDraftStore();

	const STATE: Record<DraftState, string> = { idle: "", forming: "Listening", checking: "Checking…", changing: "Changing…", ready: "Ready to send", text: "Editing" };
	const asText = $derived(draft.state === DraftState.Text);

	/** Follows the latest change, unless you scrolled the draft yourself just now. */
	function follow(body: HTMLElement) {
		const { latest } = draft.blocks;
		if (!latest || !draft.follows()) return;
		const node = [...body.children].find((n) => (n as HTMLElement).dataset.id === latest.block.id);
		node?.scrollIntoView({ block: "nearest", behavior: motionless() ? "auto" : "smooth" });
	}
	function watchScrolling(body: HTMLElement) {
		for (const type of ["touchmove", "wheel"]) body.addEventListener(type, draft.scrolled, { passive: true });
		return () => {
			for (const type of ["touchmove", "wheel"]) body.removeEventListener(type, draft.scrolled);
		};
	}
</script>

<section id="draftSheet" class="draft" hidden={!draft.open()} data-ui={draft.open() ? draft.state : undefined} aria-labelledby="draftTitle">
	{#if draft.open()}
		<div class="draft-head">
			<div class="grow">
				<p class="draft-eyebrow">Draft</p>
				<h2 id="draftTitle" class="draft-title">{draft.title}</h2>
			</div>
			<p id="draftState" class="draft-state" role="status"><span class="draft-live"></span><span class="spinner"></span><span class="draft-state-text">{STATE[draft.state]}</span></p>
		</div>
		<!-- Without motion, the margin marks stay until you touch the draft. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (it scrolls, so the keyboard must reach it) -->
		<div id="draftBody" class="draft-body md" role="region" aria-labelledby="draftTitle" tabindex="0" hidden={asText} onpointerdown={draft.blocks.unmark} {@attach watchScrolling} {@attach follow}>
			{#each draft.blocks.list as block (block.id)}
				<div class={["draft-block", block.kind, block.tint, { removed: block.removed, marked: block.marked }]} data-id={block.id}>{@html scrollable(chat(block.src))}</div>
			{/each}
		</div>
		<textarea id="draftText" class="draft-text" hidden={!asText} spellcheck="true" aria-label="Draft as Markdown" readonly={composer.sending} {@attach draft.attach}></textarea>
		<p id="draftHearing" class={["draft-hearing", { quiet: !draft.hearing }]} hidden={draft.state !== DraftState.Forming || draft.lost}><span class="draft-hearing-label">Hearing</span><span class="draft-hearing-words">{draft.hearing}</span></p>
		<p id="draftNote" class={["draft-note", { warn: draft.warns }]} aria-live="polite" hidden={!draft.note}>{draft.note}</p>
		<div id="draftActions" class="draft-actions" hidden={!draft.refining}>
			<button id="draftKeep" class="pill" title="Put the draft in the message box" disabled={composer.sending} onclick={draft.keepAsText}>Keep as text</button>
			<button id="draftEdit" class="pill" aria-pressed={asText} disabled={composer.sending} onclick={asText ? draft.saveText : draft.editText}>{asText ? "Done" : "Edit as text"}</button>
		</div>
	{/if}
</section>
