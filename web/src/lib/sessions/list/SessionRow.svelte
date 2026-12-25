<!-- One session in the list: the row opens it, ⋯ beside it (a sibling, not nested) renames or closes it. -->
<script lang="ts">
	import type { AgentInfo } from "../../../../../src/protocol.ts";
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import Row from "../../shared/sheet/Row.svelte";
	import { getSessionsStore } from "../sessions.svelte.ts";
	import { dotState, shortPath } from "../status.ts";
	import { STATUS_WORDS } from "./sorting.ts";

	interface Props {
		info: AgentInfo;
		/** When it was last active, in words, if the list says so. */
		when: string;
		onopen: () => void;
		onmore: () => void;
	}
	const { info, when, onopen, onmore }: Props = $props();

	const connection = getConnectionStore();
	const sessions = getSessionsStore();

	const here = $derived(info.agent === sessions.current);
	/** This phone closed it: it leaves in a moment. */
	const closing = $derived(sessions.closing.has(info.agent));
	const questions = $derived(closing ? [] : [...(sessions.prompts.get(info.agent)?.values() ?? [])]);
	const where = $derived(connection.several ? connection.machineName(info.agent) : "");
	const status = $derived(closing ? "closing" : STATUS_WORDS[sessions.urgency(info)].toLowerCase());
	const label = $derived(`${info.name}${where ? ` on ${where}` : ""}, ${status}${when ? `, active ${when}` : ""}${info.task ? `: ${info.task}` : ""}`);
</script>

<div class={["row-wrap", { current: here }]} data-agent={info.agent}>
	<Row title={info.name} sub={[where, when, closing ? "Closing…" : info.task || shortPath(info.cwd)].filter(Boolean).join(" · ")} cls={here ? "current" : ""} {label} onclick={onopen}>
		{#snippet lead()}<span class="lead dot {closing ? 'gone' : dotState(info)}"></span>{/snippet}
		{#snippet extra()}
			{#if questions.length}<span class="ask">{questions[0].title}</span>
			{:else if info.status === "waiting" && !closing}<span class="ask">Waiting for input in the terminal</span>
			{:else if info.last}<span class="last">{info.last}</span>{/if}
		{/snippet}
		{#snippet trail()}
			{#if questions.length}<span class="badge">{questions.length}</span>{/if}
			{#if here}<Icon name="check" class="check" />{:else}<Icon name="chev-right" class="trail" />{/if}
		{/snippet}
	</Row>
	<button class="row-more" aria-label="Rename or close {info.name}" aria-haspopup="dialog" onclick={onmore}><Icon name="more" /></button>
</div>
