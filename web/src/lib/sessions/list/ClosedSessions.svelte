<!-- The closed sessions of a computer, the latest first: pick the computer (if there are several), and search once the
     list is long. It follows the sessions that open and close there while you look. A tap starts pi
     with that session; if pi has to know first whether to trust its folder, the question takes the list's place. -->
<script lang="ts">
	import { tick, untrack } from "svelte";
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import { mayHaveArrived } from "../../connection/fleet.ts";
	import Group from "../../shared/sheet/Group.svelte";
	import Row from "../../shared/sheet/Row.svelte";
	import Search from "../../shared/sheet/Search.svelte";
	import Segmented from "../../shared/sheet/Segmented.svelte";
	import { getSheetStore, type OpenSheet } from "../../shared/sheet/sheet.svelte.ts";
	import { getToastsStore, ToastLevel } from "../../shared/toasts/toasts.svelte.ts";
	import { getTranscriptStore } from "../../transcript/transcript.svelte.ts";
	import { getSessionsStore } from "../sessions.svelte.ts";
	import { shortPath } from "../status.ts";
	import { canAskAgain, canResume, closedError, type ClosedList, closedMatches, closedName, closedSub, type Resumed, updateToResume } from "./closed.ts";
	import { openClosedSessions } from "./open.ts";
	import { computersFor, needsTrust, sessionsOn, starterOn, startPi } from "./start.ts";
	import Starting from "./Starting.svelte";
	import { Trust } from "./trust.ts";
	import TrustQuestion from "./TrustQuestion.svelte";

	interface Props {
		machine: string | undefined;
		where: () => string;
		/** What you searched for on the computer you come from. */
		words: string;
		sheet: OpenSheet;
	}
	const { machine, where, words, sheet }: Props = $props();

	const sheets = getSheetStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const transcript = getTranscriptStore();
	const toasts = getToastsStore();
	const stores = { sheets, connection, sessions };

	let list: HTMLElement;

	const computers = $derived(computersFor(machine, stores));
	/** The pis there that don't know closed sessions: they were started before an update, maybe others weren't. */
	let tooOld = $state.raw<ReadonlySet<string>>(new Set());
	const starter = $derived(starterOn(machine, where(), stores, tooOld));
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

	/** What you tapped, until the computer answers: that can take a minute, while the new tab's shell starts. */
	let tapped = $state.raw<{ id: string; trust: Trust } | null>(null);
	// Not any more once the phone has stopped waiting: a request can hang on a dead connection.
	const starting = $derived(tapped && sessions.resuming === tapped.id ? tapped : null);
	/** The session whose folder pi would ask about. The question goes when the session leaves the list. */
	let untrusted = $state.raw<{ id: string; path: string } | null>(null);
	const question = $derived(untrusted && all.some((s) => s.id === untrusted!.id && !s.missing) ? untrusted : null);
	let trustQuestion = $state<TrustQuestion>();
	let backButton = $state<HTMLButtonElement>();
	/** How far the list was scrolled when the question took its place, and where the row you tapped was. */
	let place = { scroll: 0, top: 0 };
	/** The last session this sheet asked for. */
	let wanted = $state("");

	const loading = $derived(!why && !trouble && !answer);
	const note = $derived(why || trouble || (answer && !all.length ? `No closed sessions on ${where()}.` : ""));

	async function load(): Promise<void> {
		const mine = ++asked;
		const { agent } = starter;
		try {
			const sessions: ClosedList = await connection.call("closedSessions", {}, agent);
			if (mine !== asked) return;
			answer = sessions;
			now = Date.now();
			trouble = "";
			retry = false;
		} catch (e: any) {
			if (mine !== asked) return;
			if (agent && !canAskAgain(e.message)) {
				tooOld = new Set([...tooOld, agent]);
				// Another pi is asked next, by the effect below.
				if (starter.agent !== agent) return;
			}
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

	async function resume(id: string, trust: Trust = Trust.Ask): Promise<void> {
		const { agent } = starter;
		if (starting || !agent) return;
		const mine = (tapped = { id, trust });
		wanted = id;
		// An earlier tap may have started it, though its answer got lost.
		const before = sessions.resuming === id;
		const waiting = {
			begin: () => sessions.setResuming(id),
			end: () => {
				if (sessions.resuming === id) sessions.setResuming(null);
			},
			goesOn: (e: any) => mayHaveArrived(e) || (before && !e.answered),
		};
		try {
			const attempt = Math.random().toString(36).slice(2, 10);
			const answer = await startPi(waiting, (): Promise<Resumed> => connection.call("resume", { id, trust, attempt }, agent));
			if (answer.trust !== undefined) {
				if (!sheet.isOpen) return void toasts.show(needsTrust(answer.trust), ToastLevel.Warning);
				if (!question) place = { scroll: list.scrollTop, top: topOf(id) };
				untrusted = { id, path: answer.trust };
				await tick();
				// The row you tapped is hidden.
				trustQuestion?.focus();
				// Back stands under the answers. To the sheet's end, which also clears the home indicator.
				const panel = backButton?.closest(".sheet-panel");
				if (panel) panel.scrollTop = panel.scrollHeight;
				return;
			}
			const { reply } = answer;
			sheet.close();
			// It has arrived already, or you tapped another one since.
			if (sessions.resuming !== id) return;
			if (!("open" in reply)) return void toasts.show("Starting pi…");
			// Opened elsewhere meanwhile. If the phone hasn't heard of it yet, it waits for it.
			if (!sessions.agents.has(reply.open)) return void toasts.show("That session is open already");
			waiting.end();
			transcript.openAgent(reply.open);
		} catch (e: any) {
			if (!mayHaveArrived(e)) {
				toasts.show(closedError(e.message, where()), ToastLevel.Error);
				// The session or its folder may be gone.
				if (e.answered && sheet.isOpen && !why) void load();
			} else if (sessions.resuming === id) toasts.show("The connection dropped. If pi started, the session opens here.", ToastLevel.Warning);
		} finally {
			if (tapped === mine) tapped = null;
		}
	}
	// When the session leaves the list, its question doesn't come back with it.
	$effect(() => {
		if (untrusted && !question) untrusted = null;
	});
	/** From the question to the list as you left it. */
	async function back(): Promise<void> {
		const { id } = untrusted!;
		untrusted = null;
		await tick();
		list.scrollTop = place.scroll;
		const row = rowOf(id);
		if (!row) return;
		list.scrollTop += topOf(id) - place.top;
		row.focus({ preventScroll: true });
	}

	// The session you tapped is on screen, maybe before the answer, or without one: nothing is left to do here.
	$effect(() => {
		// Not at once: closing draws, which an effect can't.
		if (wanted && sessions.session?.sessionId === wanted) queueMicrotask(sheet.close);
	});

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
	const rows = () => [...list.querySelectorAll<HTMLButtonElement>(".row")];
	const rowOf = (id: string | undefined) => rows().find((r) => r.dataset.id === id);
	/** How far a row is below the list's top. */
	const topOf = (id: string | undefined) => (rowOf(id)?.getBoundingClientRect().top ?? 0) - list.getBoundingClientRect().top;
	$effect.pre(() => {
		void shown;
		const first = list?.scrollTop ? rows().find((r) => r.getBoundingClientRect().bottom > list.getBoundingClientRect().top) : undefined;
		read = first ? { id: first.dataset.id, top: topOf(first.dataset.id) } : null;
	});
	$effect(() => {
		void shown;
		if (read && rowOf(read.id)) list.scrollTop += topOf(read.id) - read.top;
	});

	// The focus follows its row, or goes to the one that takes its place. When what had it is hidden or disabled, it goes
	// to the title.
	const offered = $derived(retry && !why && !question);
	let focused: { at: HTMLElement; id?: string; index: number } | null = null;
	const redrawn = () => [shown, why, starting, question, offered, searchable];
	$effect.pre(() => {
		redrawn();
		const at = document.activeElement as HTMLElement | null;
		const row = at?.closest<HTMLButtonElement>("#closedList .row");
		focused = at?.closest("#sheetBody") ? { at, id: row?.dataset.id, index: row ? rows().indexOf(row) : -1 } : null;
	});
	$effect(() => {
		redrawn();
		const usable = (e: HTMLElement | null | undefined): boolean => !!e?.offsetParent && !e.matches(":disabled");
		if (!focused || (usable(focused.at) && document.activeElement === focused.at)) return;
		const { id, index } = focused;
		const row = index < 0 ? undefined : (rowOf(id) ?? rows()[Math.min(index, rows().length - 1)]);
		const next = usable(row) ? row : document.getElementById("sheetTitle");
		next?.focus({ preventScroll: true });
	});
</script>

<div class="sheet-controls" hidden={!!question || (computers.length < 2 && !searchable)}>
	{#if computers.length > 1}
		<Segmented label="Computer" options={computers} value={machine} onselect={(id) => id !== machine && openClosedSessions(stores, id, typed)} />
	{/if}
	<Search label="Search closed sessions" list="closedList" {typed} {found} hidden={!searchable} onsearch={search} />
</div>
<!-- Hidden under the question, not gone: you come back to it as it was. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex (it scrolls, so it must be reachable by keyboard, also when no row is) -->
<div bind:this={list} id="closedList" class="sheet-list closed-list" role="region" aria-label="Closed sessions" tabindex={why ? 0 : undefined} hidden={!!question || !all.length} style:--held={height ? `${height}px` : undefined}>
	{#if !shown.length}<p class="note">No closed session matches “{query}”.</p>{:else}
		<Group>
			{#each shown as s (s.id)}
				<!-- The one that starts isn't disabled, so it keeps the focus: a tap on it does nothing. -->
				<Row
					title={closedName(s)}
					sub={starting?.id === s.id ? undefined : closedSub(s, now)}
					cls={s.missing ? "plain off" : "plain"}
					data-id={s.id}
					disabled={s.missing || !!why || (!!starting && starting.id !== s.id)}
					onclick={() => resume(s.id)}
				>
					{#snippet extra()}
						{#if starting?.id === s.id}<Starting cls="sub" />{/if}
						{#if s.task}<span class="sr-only">{shortPath(s.cwd)}</span>{/if}
						{#if s.missing}<span class="last">Its folder is gone</span>{/if}
					{/snippet}
				</Row>
			{/each}
		</Group>
	{/if}
	{#if answer?.more}<p class="note">Older sessions: use /resume in pi</p>{/if}
</div>
<div class="note sheet-state" role="status" hidden={question ? !why : !loading && !note}>
	{#if loading}<span class="going"><span class="spinner"></span> Looking for closed sessions…</span>{:else}{note}{/if}
</div>
<button class="pill sheet-retry" hidden={!offered} onclick={again}>Try again</button>
{#if question}
	<TrustQuestion bind:this={trustQuestion} path={question.path} where={where()} starting={starting?.trust} disabled={!!why} onanswer={(trust) => resume(question.id, trust)} />
	<button bind:this={backButton} class="btn" disabled={!!starting} onclick={back}>Back</button>
{/if}
