<!-- One of your messages: send it again from there, as it was or edited, cite it or copy it. -->
<script lang="ts">
	import { getComposerStore } from "../../composer/composer.svelte.ts";
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import { getSessionsStore } from "../../sessions/sessions.svelte.ts";
	import { copyText } from "../../shared/clipboard.ts";
	import Group from "../../shared/sheet/Group.svelte";
	import Row from "../../shared/sheet/Row.svelte";
	import { getSheetStore, type OpenSheet } from "../../shared/sheet/sheet.svelte.ts";
	import { getToastsStore } from "../../shared/toasts/toasts.svelte.ts";
	import { whyNotRedo } from "./follow.svelte.ts";
	import { REDO_NOTE, type YourMessage } from "./message.ts";
	import { openEdit } from "./open.ts";
	import { redo } from "./redo.ts";

	const { item, agent, sheet }: { item: YourMessage; agent: string; sheet: OpenSheet } = $props();

	const sheets = getSheetStore();
	const toasts = getToastsStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const composer = getComposerStore();

	/** pi goes back. That the message leaves the session then is expected. */
	let going = $state(false);
	// svelte-ignore state_referenced_locally (one sheet is about one message)
	const whyNot = whyNotRedo(item, agent);
	const why = $derived(going ? "" : whyNot());
	const status = $derived(sessions.agents.get(agent)?.status);
	const does = $derived(status === "waiting" ? "Answer pi's question first" : status === "working" ? "Stops pi, then sends this message again" : "Sends this message again");

	async function again() {
		going = true;
		if (await redo({ connection, toasts }, item, agent)) sheet.close();
		going = false;
	}
	function cite() {
		const { text } = item;
		sheet.close();
		composer.cite(text);
	}
	async function copy() {
		if (await copyText(item.text, toasts)) sheet.close();
	}
</script>

<Group>
	<Row lead="refresh" title="Redo from here" sub={going ? undefined : does} disabled={going || !!why} onclick={again}>
		{#snippet extra()}{#if going}<span class="sub going"><span class="spinner"></span> Going back…</span>{/if}{/snippet}
	</Row>
	<Row lead="pencil" title="Edit and redo" sub="Change it, then send it from here" disabled={!!why} onclick={() => openEdit({ sheets, sessions }, item, agent)} />
	{#if item.text}
		<Row lead="quote" title="Cite" sub="Quote it in your next message" onclick={cite} />
		{#if navigator.clipboard}<Row lead="copy" title="Copy" onclick={copy} />{/if}
	{/if}
</Group>
<p class="note sheet-gone" role="status" hidden={!why}>{why}</p>
<p class="note">{REDO_NOTE}</p>
