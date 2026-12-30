<!-- One computer: its sessions, where it is reached, and removing it from this phone. -->
<script lang="ts">
	import { getConnectionStore } from "../connection/connection.svelte.ts";
	import { MachineState, type MachineWithState } from "../connection/fleet.ts";
	import { getNotificationsStore } from "../notifications/notifications.svelte.ts";
	import { everySecond } from "../sessions/clock.ts";
	import { byRecency } from "../sessions/list/sorting.ts";
	import { getSessionsStore } from "../sessions/sessions.svelte.ts";
	import { dotState, statusLine } from "../sessions/status.ts";
	import Icon from "../shared/icon/Icon.svelte";
	import Group from "../shared/sheet/Group.svelte";
	import Row from "../shared/sheet/Row.svelte";
	import Section from "../shared/sheet/Section.svelte";
	import type { OpenSheet } from "../shared/sheet/sheet.svelte.ts";
	import { getToastsStore } from "../shared/toasts/toasts.svelte.ts";
	import { getTranscriptStore } from "../transcript/transcript.svelte.ts";
	import { getOffersStore } from "./offers/offers.svelte.ts";
	import { removeComputer } from "./remove.ts";

	interface Props {
		id: string;
		/** The computer; once it is removed, what was known last. */
		machine: () => Readonly<MachineWithState>;
		sheet: OpenSheet;
	}
	const { id, machine, sheet }: Props = $props();

	const toasts = getToastsStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const transcript = getTranscriptStore();
	const notifications = getNotificationsStore();
	const offers = getOffersStore();

	const m = $derived(machine());
	const here = $derived(!!connection.get(id));
	// As everywhere, no sessions that won't answer: the head says since when the computer is away.
	const there = $derived(
		connection
			.agentsOf(id)
			.filter(connection.reachable)
			.map((agent) => sessions.agents.get(agent))
			.filter((info) => info !== undefined)
			.sort(byRecency),
	);

	/** The lines say for how long pi has worked. */
	let now = $state(Date.now());
	$effect(() => everySecond(() => (now = Date.now())));

	async function remove() {
		if (!confirm(`Remove ${m.name}? Its sessions leave your list and it can't reach this phone any more.`)) return;
		sheet.close();
		await removeComputer({ toasts, connection, sessions, transcript, notifications, offers }, id);
	}
	function open(agent: string) {
		sheet.close();
		transcript.openAgent(agent);
	}
</script>

{#if there.length}
	<Section text="Sessions" count={there.length} />
	<Group>
		{#each there as info (info.agent)}
			<Row title={info.name} sub={statusLine(info, sessions.prompts.get(info.agent)?.values().next().value, now).text} onclick={() => open(info.agent)}>
				{#snippet lead()}<span class="lead dot {dotState(info)}"></span>{/snippet}
				{#snippet trail()}<Icon name="chev-right" class="trail" />{/snippet}
			</Row>
		{/each}
	</Group>
{/if}
<div class="linkbox">{m.primary ? location.origin : m.origin}</div>
<p class="note sheet-gone" role="status" hidden={here}>This computer is no longer on this phone.</p>
{#if m.primary}
	<p class="note">This computer serves the app on this phone. {m.state === MachineState.Refused ? "It refused this phone: close this, then choose Try again or Unpair." : "To stop using it, unpair this device from the menu."}</p>
{:else}
	<button class="btn" style:color="var(--err)" disabled={!here} onclick={remove}><Icon name="logout" />Remove from this phone</button>
{/if}
