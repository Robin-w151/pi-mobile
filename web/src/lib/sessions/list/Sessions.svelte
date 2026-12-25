<!-- The session list: sorted by status, recent activity or name, and searchable once it's long. The list scrolls by
     itself, so New session stays in reach under it. -->
<script lang="ts">
	import { onMount } from "svelte";
	import type { AgentInfo } from "../../../../../src/protocol.ts";
	import { openComputer } from "../../computers/open.ts";
	import { awayLine } from "../../connection/away.ts";
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import { MachineState } from "../../connection/fleet.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import Group from "../../shared/sheet/Group.svelte";
	import Row from "../../shared/sheet/Row.svelte";
	import Section from "../../shared/sheet/Section.svelte";
	import Segmented from "../../shared/sheet/Segmented.svelte";
	import { getSheetStore, type OpenSheet } from "../../shared/sheet/sheet.svelte.ts";
	import { store } from "../../shared/storage.ts";
	import { getTranscriptStore } from "../../transcript/transcript.svelte.ts";
	import { getSessionsStore } from "../sessions.svelte.ts";
	import { type ListPlace, openNewSession, openSession, openSessions } from "./open.ts";
	import SessionRow from "./SessionRow.svelte";
	import { ago, sessionGroups, sessionMatches, sessionSort, SORTS, Sort } from "./sorting.ts";

	const SORT_KEY = "pi-mobile-session-sort";

	const { place, sheet }: { place?: ListPlace; sheet: OpenSheet } = $props();

	const sheets = getSheetStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const transcript = getTranscriptStore();
	const stores = { sheets, connection, sessions };

	let list: HTMLElement;
	let input: HTMLInputElement;

	let sort = $state(sessionSort(store.get(SORT_KEY)));
	/** You come back from a session that the search no longer finds, as you renamed it: the search goes, not the session. */
	// svelte-ignore state_referenced_locally
	const lost = !!place && !finds(place);
	// svelte-ignore state_referenced_locally
	let typed = $state(lost ? "" : (place?.typed ?? ""));
	const query = $derived(typed.trim());
	/** The list's height when the search began: the sheet keeps it, so its top doesn't jump under your typing. */
	// svelte-ignore state_referenced_locally
	let height = $state(place?.height ?? 0);
	let now = $state(Date.now());

	const all = $derived(sessions.sorted);
	const shown = $derived(all.filter((a) => matches(a, query)));
	// One that is closing needs nothing from you any more.
	const groups = $derived(sessionGroups(shown, sort, (a) => (sessions.closing.has(a.agent) ? 2 : sessions.urgency(a))));
	/** A computer that can't be reached says so, instead of its sessions silently vanishing. */
	const away = $derived(query ? [] : connection.machines.filter((m) => m.state !== MachineState.Online && m.state !== MachineState.Connecting));
	/** What a search found, for screen readers: the list changes without moving the focus. */
	const found = $derived(!query ? "" : !shown.length ? "No session matches" : shown.length === 1 ? "1 session" : `${shown.length} sessions`);

	// Sorting a single session is no choice; searching a short list is no help.
	const sortable = $derived(all.length > 1);
	const searchable = $derived(all.length > 4 || !!typed);

	function matches(info: AgentInfo, words: string): boolean {
		return sessionMatches(info, words, connection.several ? connection.machineName(info.agent) : "");
	}
	/** Whether the search still finds the session you come back from. One that is leaving doesn't change the search. */
	function finds({ agent, typed }: ListPlace): boolean {
		const info = sessions.agents.get(agent);
		return !info || sessions.closing.has(agent) || matches(info, typed);
	}
	function sortBy(key: Sort): void {
		sort = key;
		store.set(SORT_KEY, key);
		now = Date.now();
		list.scrollTop = 0;
	}
	function search(words: string): void {
		height ||= list.clientHeight;
		typed = words;
		list.scrollTop = 0;
	}
	// Escape with words in the field clears them; only an empty field lets it close the sheet.
	function onkeydown(e: KeyboardEvent): void {
		if (e.key !== "Escape" || !input.value) return;
		e.preventDefault();
		search("");
	}

	onMount(() => {
		if (!place) return;
		if (lost) rows().find((w) => w.dataset.agent === place.agent)?.scrollIntoView({ block: "nearest" });
		else list.scrollTop = place.scroll;
	});

	/** Renames or closes a session, and comes back to the same place in the list, so you can go on with the next one. */
	function more(agent: string): void {
		const here: ListPlace = { typed, height, scroll: list.scrollTop, agent };
		openSession(stores, agent, () => openSessions(stores, here));
	}

	// "9 min ago" keeps up while the list is open.
	$effect(() => {
		const tick = setInterval(() => (now = Date.now()), 60_000);
		return () => clearInterval(tick);
	});

	// The focus follows its session. A row that moves within its group, or to another one, loses it. When the session
	// is gone, the one that takes its place gets the focus.
	let focused: { agent?: string; index: number; more: boolean } | null = null;
	const rows = () => [...list.querySelectorAll<HTMLElement>(".row-wrap")];
	const redrawn = () => [groups, away];
	$effect.pre(() => {
		redrawn();
		const at = document.activeElement;
		const wrap = at?.closest<HTMLElement>(".row-wrap");
		focused = at && list?.contains(at) ? { agent: wrap?.dataset.agent, index: wrap ? rows().indexOf(wrap) : -1, more: at.classList.contains("row-more") } : null;
	});
	$effect(() => {
		redrawn();
		if (!focused || list.contains(document.activeElement)) return;
		const { agent, index } = focused;
		const now = rows();
		const wrap = now.find((w) => w.dataset.agent === agent) ?? now[Math.min(index, now.length - 1)];
		(wrap?.querySelector<HTMLElement>(focused.more ? ".row-more" : ".row") ?? list.querySelector<HTMLElement>(".row") ?? input).focus({ preventScroll: true });
	});
</script>

<div class="sessions-controls" hidden={!sortable && !searchable}>
	{#if sortable}<Segmented label="Sort sessions" options={SORTS} value={sort} onselect={sortBy} />{/if}
	<label class="sheet-search" hidden={!searchable}>
		<Icon name="search" />
		<input
			bind:this={input}
			type="search"
			placeholder="Search sessions"
			aria-label="Search sessions"
			aria-controls="sessionsList"
			autocomplete="off"
			spellcheck="false"
			enterkeyhint="search"
			value={typed}
			oninput={() => search(input.value)}
			{onkeydown}
		/>
	</label>
	<p class="sr-only" role="status">{found}</p>
</div>
<div bind:this={list} id="sessionsList" class="sessions-list" style:min-height={height ? `${height}px` : undefined}>
	{#if !all.length}<p class="note">No pi session is shared right now. Run /remote in pi on your computer.</p>
	{:else if !shown.length}<p class="note">No session matches “{query}”.</p>{/if}
	{#each groups as group (group.name)}
		{#if group.name}<Section text={group.name} count={group.sessions.length} />{/if}
		<Group>
			{#each group.sessions as info (info.agent)}
				<SessionRow
					{info}
					when={sort === Sort.Recent && info.active ? ago(info.active, now) : ""}
					onopen={() => {
						sheet.close();
						transcript.openAgent(info.agent);
					}}
					onmore={() => more(info.agent)}
				/>
			{/each}
		</Group>
	{/each}
	{#if away.length}
		<Section text="Offline" count={away.length} />
		<Group>
			{#each away as m (m.id)}
				<Row title={m.name || "Computer"} sub={awayLine(m)} cls="plain" onclick={() => openComputer(stores, m.id)}>
					{#snippet lead()}<span class="lead dot gone"></span>{/snippet}
				</Row>
			{/each}
		</Group>
	{/if}
</div>
<button class="btn" hidden={!all.some((a) => a.herdr)} onclick={() => openNewSession(stores)}><Icon name="plus" />New session</button>
