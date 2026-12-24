<!--
	Reads one document. When pi changes it meanwhile, the text stays where you are reading and a button offers the latest.
	Deleted, or its session left: the text stays too, and the note says so.
-->
<script lang="ts">
	import { getConnectionStore } from "../connection/connection.svelte.ts";
	import { getSessionsStore } from "../sessions/sessions.svelte.ts";
	import { copyText } from "../shared/clipboard.ts";
	import Icon from "../shared/icon/Icon.svelte";
	import { doc } from "../shared/markdown/md.ts";
	import Markdown from "../shared/markdown/Markdown.svelte";
	import { getSheetStore } from "../shared/sheet/sheet.svelte.ts";
	import { getToastsStore } from "../shared/toasts/toasts.svelte.ts";
	import Contents from "./Contents.svelte";
	import { followSession } from "./follow.svelte.ts";
	import { openDocuments } from "./open.ts";
	import type { Reader } from "./reader.svelte.ts";

	const { reader }: { reader: Reader } = $props();
	// svelte-ignore state_referenced_locally (one sheet shows one document)
	const { agent } = reader;

	const toasts = getToastsStore();
	const stores = { sheets: getSheetStore(), connection: getConnectionStore(), sessions: getSessionsStore() };

	let body: HTMLElement;
	let fresh: HTMLElement;

	const text = $derived(reader.shown?.text);
	const refresh = followSession(agent, () => reader.load());

	// The note, or a second line in the head, takes room above the text: scroll as far, so the lines you are reading stay
	// put. The latest text starts where you were in the one before.
	const redrawn = () => [reader.note, reader.where, text];
	/** Where the text's top is in the sheet, however the sheet itself moves. */
	const top = () => body.getBoundingClientRect().top - body.closest(".sheet-panel")!.getBoundingClientRect().top;
	let before: { top: number; scrolled: number } | null = null;
	$effect.pre(() => {
		redrawn();
		if (before) before.scrolled = body.scrollTop;
	});
	$effect(() => {
		redrawn();
		const scrolled = before ? before.scrolled + top() - before.top : 0;
		if (body.scrollTop !== scrolled) body.scrollTop = scrolled;
		before = { top: top(), scrolled };
	});

	function showLatest() {
		reader.showLatest();
		body.focus({ preventScroll: true });
	}
	function again() {
		reader.retry();
		document.getElementById("sheetTitle")!.focus({ preventScroll: true });
		refresh();
	}
</script>

<p class="note doc-note" role="status" hidden={!reader.note}>{reader.note}</p>
<!-- Said aloud too, as the focus stays in the text. -->
<p class="sr-only" role="status">{reader.next ? "Document updated" : ""}</p>
<div class="doc-read">
	<button bind:this={fresh} class="pill primary doc-fresh" hidden={!reader.next} onclick={showLatest}><Icon name="refresh" class="sm" />Updated · Show latest</button>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex (it scrolls, so the keyboard must reach it) -->
	<div bind:this={body} class="doc-body" role="region" aria-label="Document" tabindex="0">
		{#if text?.trim()}<Markdown {text} render={doc} />{:else if text !== undefined}<p class="note">This document is empty.</p>{/if}
	</div>
</div>
<div class="doc-actions">
	<Contents {text} body={() => body} cover={() => (reader.next ? fresh.offsetTop + fresh.offsetHeight : 0)} />
	<button class="pill" onclick={() => openDocuments(stores, agent)}><Icon name="file" class="sm" />All documents</button>
	<button class="pill only-icon" aria-label="Copy" hidden={text === undefined || !navigator.clipboard} onclick={() => copyText(text ?? "", toasts)}><Icon name="copy" class="md" /></button>
	<button class="pill" hidden={!reader.canRetry} onclick={again}>Try again</button>
</div>
