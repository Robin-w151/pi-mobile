<!-- The closed sessions of a computer, the latest first: pick the computer (if there are several), and search once the
     list is long. It follows the sessions that open and close there while you look. -->
<script lang="ts">
	import { untrack } from "svelte";
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import Group from "../../shared/sheet/Group.svelte";
	import Search from "../../shared/sheet/Search.svelte";
	import Segmented from "../../shared/sheet/Segmented.svelte";
	import { getSheetStore } from "../../shared/sheet/sheet.svelte.ts";
	import { getSessionsStore } from "../sessions.svelte.ts";
	import { shortPath } from "../status.ts";
	import { canAskAgain, canResume, closedError, type ClosedList, closedMatches, closedName, closedSub, updateToResume } from "./closed.ts";
	import { openClosedSessions } from "./open.ts";
	import { computersFor, sessionsOn, starterOn } from "./start.ts";

	interface Props {
		machine: string | undefined;
		where: () => string;
		/** What you searched for on the computer you come from. */
		words: string;
	}
	const { machine, where, words }: Props = $props();

	const sheets = getSheetStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const stores = { sheets, connection, sessions };

	let list: HTMLElement;
	let tryAgain: HTMLButtonElement;

	const computers = $derived(computersFor(machine, stores));
	const starter = $derived(starterOn(machine, where(), stores));
	/** Why this computer can't be asked. What it listed before stays. */
	const why = $derived(starter.why || (canResume(connection, machine) ? "" : updateToResume(where())));
	/** The sessions open there, as far as the phone knows. */
	const open = $derived(new Set(sessionsOn(machine, stores).map((a) => a.sessionId)));

	let answer = $state.raw<ClosedList | null>(null);
	let trouble = $state("");
	let retry = $state(false);
	let now = $state(Date.now());
	/** Counts the requests: a late answer must not replace a newer one. */
	let asked = 0;

	// svelte-ignore state_referenced_locally
	let typed = $state(words);
	const query = $derived(typed.trim());
	/** The list's height when the search began: the sheet keeps it, so its top doesn't jump under your typing. */
	let height = $state(0);

	// One that opened since the answer isn't closed any more.
	const all = $derived((answer?.sessions ?? []).filter((s) => !open.has(s.id)));
	const shown = $derived(all.filter((s) => closedMatches(s, query)));
	/** What a search found, for screen readers: the list changes without moving the focus. */
	const found = $derived(!query || !answer ? "" : !shown.length ? "No closed session matches" : shown.length === 1 ? "1 session" : `${shown.length} sessions`);
	const searchable = $derived(all.length > 4 || !!typed);
	const loading = $derived(!why && !trouble && !answer);
	const note = $derived(why || trouble || (answer && !all.length ? `No closed sessions on ${where()}.` : ""));

	async function load(): Promise<void> {
		const mine = ++asked;
		try {
			const sessions: ClosedList = await connection.call("closedSessions", {}, starter.agent);
			if (mine !== asked) return;
			answer = sessions;
			now = Date.now();
			trouble = "";
			retry = false;
		} catch (e: any) {
			if (mine !== asked) return;
			trouble = closedError(e.message, where());
			retry = canAskAgain(e.message);
		}
	}
	function again(): void {
		trouble = "";
		retry = false;
		void load();
	}
	function search(words: string): void {
		height ||= list.clientHeight;
		typed = words;
		list.scrollTop = 0;
	}

	// Asks when the sheet opens, and again when a session opens or closes there, or the computer comes back.
	const reason = $derived(why ? "" : JSON.stringify([starter.agent, ...[...open].sort()]));
	$effect(() => {
		if (reason) untrack(() => void load());
		else asked++; // an answer from before it left is too old
	});

	// "9 min ago" keeps up while the list is open.
	$effect(() => {
		const tick = setInterval(() => (now = Date.now()), 60_000);
		return () => clearInterval(tick);
	});

	// A session that joins above what you read, or leaves there, doesn't move it. Not every browser sees to that itself.
	let read: { id?: string; top: number } | null = null;
	const rows = () => [...list.querySelectorAll<HTMLElement>(".row")];
	const topOf = (e: HTMLElement) => e.getBoundingClientRect().top;
	$effect.pre(() => {
		void shown;
		const first = list?.scrollTop ? rows().find((r) => r.getBoundingClientRect().bottom > topOf(list)) : undefined;
		read = first ? { id: first.dataset.id, top: topOf(first) } : null;
	});
	$effect(() => {
		void shown;
		const same = read && rows().find((r) => r.dataset.id === read!.id);
		if (same) list.scrollTop += topOf(same) - read!.top;
	});

	// Try again goes once it has worked, or the computer can't be asked: the focus it had goes to the title.
	const offered = $derived(retry && !why);
	let held = false;
	$effect.pre(() => {
		void offered;
		held = !!tryAgain && document.activeElement === tryAgain;
	});
	$effect(() => {
		if (!offered && held) document.getElementById("sheetTitle")?.focus({ preventScroll: true });
	});
</script>

<div class="sheet-controls" hidden={computers.length < 2 && !searchable}>
	{#if computers.length > 1}
		<Segmented label="Computer" options={computers} value={machine} onselect={(id) => id !== machine && openClosedSessions(stores, id, typed)} />
	{/if}
	<Search label="Search closed sessions" list="closedList" {typed} {found} hidden={!searchable} onsearch={search} />
</div>
<!-- svelte-ignore a11y_no_noninteractive_tabindex (it scrolls, so it must be reachable by keyboard) -->
<div bind:this={list} id="closedList" class="sheet-list closed-list" role="region" aria-label="Closed sessions" tabindex="0" hidden={!all.length} style:--held={height ? `${height}px` : undefined}>
	{#if !shown.length}<p class="note">No closed session matches “{query}”.</p>{:else}
		<Group>
			{#each shown as s (s.id)}
				<div class={["row plain", { off: s.missing }]} data-id={s.id}>
					<span class="grow">
						<span class="title">{closedName(s)}</span>
						<span class="sub">{closedSub(s, now)}</span>
						{#if s.task}<span class="sr-only">{shortPath(s.cwd)}</span>{/if}
						{#if s.missing}<span class="last">Its folder is gone</span>{/if}
					</span>
				</div>
			{/each}
		</Group>
	{/if}
	{#if answer?.more}<p class="note">Older sessions: use /resume in pi</p>{/if}
</div>
<div class="note sheet-state" role="status" hidden={!loading && !note}>
	{#if loading}<span class="going"><span class="spinner"></span> Looking for closed sessions…</span>{:else}{note}{/if}
</div>
<button bind:this={tryAgain} class="pill sheet-retry" hidden={!offered} onclick={again}>Try again</button>
