<!--
	Reads one document. When pi changes it meanwhile, the text stays where you are reading and a button offers the latest.
	Deleted, or its session left: the text stays too, and the note says so.
	It doesn't know what it is in, only that it is marked .doc-frame (app.css).
-->
<script lang="ts">
	import { untrack } from "svelte";
	import { getSessionsStore } from "../sessions/sessions.svelte.ts";
	import Icon from "../shared/icon/Icon.svelte";
	import { doc } from "../shared/markdown/md.ts";
	import Markdown from "../shared/markdown/Markdown.svelte";
	import { getSheetStore } from "../shared/sheet/sheet.svelte.ts";
	import Actions from "./Actions.svelte";
	import CiteDocument from "./CiteDocument.svelte";
	import Contents from "./Contents.svelte";
	import { followSession } from "./follow.svelte.ts";
	import { Kind, kindOf } from "./kind.ts";
	import { openDocuments } from "./open.ts";
	import type { Reader } from "./reader.svelte.ts";
	import Source from "./Source.svelte";

	interface Props {
		reader: Reader;
		/** The document's title in the frame. It gets the focus when Try again goes away. */
		title: () => HTMLElement;
		/** Closes all documents, where there are several. */
		oncloseall?: () => void;
		/** What the frame shows above the text, besides what is here: when it changes, the text's top may move. Call `hold` before. */
		above?: unknown;
		/** Something lies over the frame. */
		covered?: boolean;
	}
	const { reader, title, oncloseall, above, covered = false }: Props = $props();
	// svelte-ignore state_referenced_locally (one frame shows one document)
	const { agent } = reader;

	const stores = { sheets: getSheetStore(), sessions: getSessionsStore() };

	let body: HTMLElement;
	let fresh: HTMLElement;

	const text = $derived(reader.shown?.text);
	const kind = $derived(kindOf(reader.name));
	const refresh = followSession(agent, () => reader.load());

	// The note, a second line in the head, or a bar over it takes room above the text: scroll as far, so the lines you are reading stay
	// put. The latest text starts where you were in the one before.
	const redrawn = () => [reader.note, reader.where, above, text];
	/** Where the text's top is in the frame, however the frame itself moves. */
	const top = () => body.getBoundingClientRect().top - body.closest(".doc-frame")!.getBoundingClientRect().top;
	let before: { top: number; scrolled: number } | null = null;
	let held: number | null = null;
	/** The frame is about to change what is above the text. Once it has, a text at its end may have scrolled by itself already. */
	export const hold = (): void => void (held = body.scrollTop);
	$effect.pre(() => {
		redrawn();
		if (before) before.scrolled = held ?? body.scrollTop;
		held = null;
	});
	$effect(() => {
		redrawn();
		const scrolled = before ? before.scrolled + top() - before.top : 0;
		if (body.scrollTop !== scrolled) body.scrollTop = scrolled;
		before = { top: top(), scrolled };
	});
	// At another width the lines above the text wrap differently.
	$effect(() => {
		const sizes = new ResizeObserver(() => before && (before.top = top()));
		sizes.observe(body);
		return () => sizes.disconnect();
	});
	$effect(() => untrack(() => reader.attach(body)));

	function showLatest() {
		reader.showLatest();
		body.focus({ preventScroll: true });
	}
	function again() {
		reader.retry();
		title().focus({ preventScroll: true });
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
		{#if text?.trim()}
			{#if kind === Kind.Markdown}<Markdown {text} render={doc} cls="doc-text" />{:else}<Source {reader} {text} wrap={kind === Kind.Text} />{/if}
		{:else if text !== undefined}<p class="note">This document is empty.</p>{/if}
	</div>
	<CiteDocument {reader} body={() => body} fresh={() => fresh} {covered} />
</div>
<div class="doc-actions">
	<Contents {text} body={() => body} cover={() => (reader.next ? fresh.offsetTop + fresh.offsetHeight : 0)} />
	<button class="pill" hidden={!reader.canRetry} onclick={again}>Try again</button>
	<Actions shown={reader.shown} onall={() => openDocuments(stores, agent)} {oncloseall} />
</div>
