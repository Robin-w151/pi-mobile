<!-- Other sessions that wait for you; a tap goes there. In the chat, and over a document that has the whole window. -->
<script lang="ts">
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import { getSheetStore } from "../../shared/sheet/sheet.svelte.ts";
	import { getTranscriptStore } from "../../transcript/transcript.svelte.ts";
	import { openSessions } from "../list/open.ts";
	import { getSessionsStore } from "../sessions.svelte.ts";

	const { id }: { id?: string } = $props();

	const sheets = getSheetStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const transcript = getTranscriptStore();

	const others = $derived(sessions.elsewhere);
	const first = $derived(others[0]);
	const what = $derived.by(() => {
		const [question] = (first && sessions.prompts.get(first.agent)?.values()) || [];
		return question ? `asks: ${question.title}` : "needs you";
	});
	const before = $derived.by(() => {
		if (others.length > 1) return `${others.length} sessions need you · `;
		return first && connection.several ? `${connection.machineName(first.agent)} · ` : "";
	});
	const label = $derived(others.length > 1 ? `${others.length} sessions need you. Show them` : `${first?.name} ${what}. Open`);
</script>

<button {id} class="attention" hidden={!first} aria-label={first && label} onclick={() => (others.length === 1 ? transcript.openAgent(first.agent) : openSessions({ sheets, connection }))}>
	{#if first}
		<Icon name="alert" />
		<span class="grow">{before}<b>{first.name}</b> {what}</span>
		<Icon name="chev-right" class="chev" />
	{/if}
</button>
