<!-- The files pi wrote or edited in a session: sorted by their latest change, name or type, and searchable once there are
     many. The list scrolls by itself, so the controls stay in reach over it. -->
<script lang="ts">
	import type { DocumentRow } from "../../../../src/documents.ts";
	import { getConnectionStore } from "../connection/connection.svelte.ts";
	import { getSessionsStore } from "../sessions/sessions.svelte.ts";
	import Icon from "../shared/icon/Icon.svelte";
	import Group from "../shared/sheet/Group.svelte";
	import Row from "../shared/sheet/Row.svelte";
	import Search from "../shared/sheet/Search.svelte";
	import Section from "../shared/sheet/Section.svelte";
	import Segmented from "../shared/sheet/Segmented.svelte";
	import { store } from "../shared/storage.ts";
	import { getDocumentsStore } from "./documents.svelte.ts";
	import { followSession } from "./follow.svelte.ts";
	import { canRetry, documentError, documentSub, NOT_SHARED } from "./reading.ts";
	import { documentGroups, documentMatches, documentSort, SORTS, type Sort } from "./sorting.ts";
	import { keyOf } from "./tabs.ts";

	const SORT_KEY = "pi-mobile-document-sort";

	const { agent }: { agent: string } = $props();

	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const documents = getDocumentsStore();

	let list: HTMLElement;
	let field: Search;

	let docs = $state.raw<readonly DocumentRow[] | null>(null);
	/** Why they couldn't be listed. What was listed stays, but can't be opened. */
	let trouble = $state("");
	let retry = $state(false);
	let now = $state(Date.now());
	const note = $derived(trouble || (!docs ? "Loading documents…" : docs.length ? "" : "Files pi writes in this session appear here."));

	let sort = $state(documentSort(store.get(SORT_KEY)));
	let typed = $state("");
	const query = $derived(typed.trim());
	/** The list's height when the search began: the sheet keeps it, so its top doesn't jump under your typing. */
	let height = $state(0);
	const all = $derived(docs ?? []);
	const shown = $derived(all.filter((d) => documentMatches(d, query)));
	const groups = $derived(documentGroups(shown, sort));
	const found = $derived(!query ? "" : !shown.length ? "No file matches" : shown.length === 1 ? "1 file" : `${shown.length} files`);
	// Sorting a single file is no choice; searching a short list is no help.
	const sortable = $derived(all.length > 1);
	const searchable = $derived(all.length > 4 || !!typed);

	function sortBy(key: Sort): void {
		sort = key;
		store.set(SORT_KEY, key);
		list.scrollTop = 0;
	}
	function search(words: string): void {
		height ||= list.clientHeight;
		typed = words;
		list.scrollTop = 0;
	}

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

	// The focus follows its file: a row that moves loses it. When the file isn't in the list any more, a search gets it
	// back, and without one the row that takes its place.
	let focused: { key?: string; index: number } | null = null;
	const title = () => document.getElementById("sheetTitle")!;
	const rows = () => [...list.querySelectorAll<HTMLElement>(".row")];
	$effect.pre(() => {
		void groups;
		const at = document.activeElement as HTMLElement | null;
		focused = at && list?.contains(at) ? { key: at.dataset.key, index: rows().indexOf(at) } : null;
	});
	$effect(() => {
		void groups;
		if (!focused || list.contains(document.activeElement)) return;
		const { key, index } = focused;
		const now = rows();
		const same = now.find((r) => r.dataset.key === key);
		if (!same && query) return field.focus();
		(same ?? now[Math.min(index, now.length - 1)] ?? title()).focus({ preventScroll: true });
	});
</script>

<div class="sheet-controls" hidden={!sortable && !searchable}>
	{#if sortable}<Segmented label="Sort files" options={SORTS} value={sort} onselect={sortBy} />{/if}
	<Search bind:this={field} label="Search files" list="documentsList" {typed} {found} hidden={!searchable} onsearch={search} />
</div>
<div bind:this={list} id="documentsList" class="sheet-list documents" hidden={!all.length} style:--held={height ? `${height}px` : undefined}>
	{#if all.length && !shown.length}<p class="note">No file matches “{query}”.</p>{/if}
	{#each groups as group (group.name)}
		{#if group.name}<Section text={group.name} count={group.docs.length} />{/if}
		<Group>
			{#each group.docs as d (keyOf(d))}
				<Row lead="file" title={d.name} sub={documentSub(d, now)} data-key={keyOf(d)} disabled={!!trouble} onclick={() => documents.open(d, agent)}>
					{#snippet trail()}<Icon name="chev-right" class="trail" />{/snippet}
				</Row>
			{/each}
		</Group>
	{/each}
</div>
<p class="note" role="status" hidden={!note}>{note}</p>
<button class="pill doc-retry" hidden={!retry} onclick={again}>Try again</button>
