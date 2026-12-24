<!-- The Markdown files pi wrote or edited in a session, latest change first. -->
<script lang="ts">
	import type { DocumentRow } from "../../../../src/documents.ts";
	import { getConnectionStore } from "../connection/connection.svelte.ts";
	import { getSessionsStore } from "../sessions/sessions.svelte.ts";
	import Icon from "../shared/icon/Icon.svelte";
	import Group from "../shared/sheet/Group.svelte";
	import Row from "../shared/sheet/Row.svelte";
	import { getSheetStore } from "../shared/sheet/sheet.svelte.ts";
	import { followSession } from "./follow.svelte.ts";
	import { openDocument } from "./open.ts";
	import { canRetry, documentError, documentSub, NOT_SHARED } from "./reading.ts";

	const { agent }: { agent: string } = $props();

	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const stores = { sheets: getSheetStore(), connection, sessions };

	let docs = $state.raw<readonly DocumentRow[] | null>(null);
	/** Why they couldn't be listed. What was listed stays, but can't be opened. */
	let trouble = $state("");
	let retry = $state(false);
	let now = $state(Date.now());
	const note = $derived(trouble || (!docs ? "Loading documents…" : docs.length ? "" : "Markdown files pi writes in this session appear here."));

	// svelte-ignore state_referenced_locally (one sheet is about one session)
	const refresh = followSession(agent, async () => {
		try {
			if (!sessions.agents.has(agent)) throw new Error(NOT_SHARED);
			docs = (await connection.call("documents", {}, agent)).documents as DocumentRow[];
			now = Date.now();
			trouble = "";
			retry = false;
		} catch (e: any) {
			// A passing failure is retried when the session moves on.
			if (docs && !trouble && sessions.agents.has(agent)) return;
			trouble = documentError(e.message);
			retry = canRetry(e.message);
		}
	});
	function again() {
		trouble = "";
		docs = null;
		retry = false;
		title().focus({ preventScroll: true });
		refresh();
	}

	// The focus follows its document: a row that moves loses it.
	let list: HTMLElement;
	const title = () => document.getElementById("sheetTitle")!;
	const keyOf = (d: DocumentRow) => `${d.folder}/${d.name}`;
	const rows = () => [...list.querySelectorAll<HTMLElement>(".row")];
	let focused: string | undefined;
	$effect.pre(() => {
		void docs;
		focused = list?.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
	});
	$effect(() => {
		void docs;
		if (focused === undefined || list.contains(document.activeElement)) return;
		(rows().find((r) => r.dataset.key === focused) ?? rows()[0] ?? title()).focus({ preventScroll: true });
	});
</script>

<div bind:this={list} class="documents">
	{#if docs?.length}
		<Group>
			{#each docs as d (keyOf(d))}
				<Row lead="file" title={d.name} sub={documentSub(d, now)} data-key={keyOf(d)} disabled={!!trouble} onclick={() => openDocument(stores, d, agent)}>
					{#snippet trail()}<Icon name="chev-right" class="trail" />{/snippet}
				</Row>
			{/each}
		</Group>
	{/if}
</div>
<p class="note" role="status" hidden={!note}>{note}</p>
<button class="pill doc-retry" hidden={!retry} onclick={again}>Try again</button>
