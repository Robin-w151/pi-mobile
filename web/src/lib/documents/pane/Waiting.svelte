<!--
	Over a document that has the whole window: what the hidden chat would tell you. Always in the page, also empty, so a
	screen reader hears what comes into it: a question at once, as in the chat.
-->
<script lang="ts">
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import Attention from "../../sessions/attention/Attention.svelte";
	import { getSessionsStore } from "../../sessions/sessions.svelte.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import { getDocumentsStore } from "../documents.svelte.ts";
	import { Waits } from "./waits.ts";

	const { what }: { what: Waits | null } = $props();

	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const documents = getDocumentsStore();

	/** The oldest, which is the first card in the chat. */
	const question = $derived(sessions.questions[0]);

	let bar: HTMLElement;

	function toQuestion() {
		const card = () => document.querySelector<HTMLElement>("#prompts .prompt");
		documents.showChat(card);
		card()?.scrollIntoView({ block: "nearest" }); // several may need more room than there is
	}

	// When the button you are on goes, the focus goes to the document's tab instead of nowhere.
	let had = false;
	$effect.pre(() => {
		void what;
		had = !!bar?.contains(document.activeElement);
	});
	$effect(() => {
		void what;
		if (had && document.activeElement === document.body) document.getElementById("docTab")?.focus({ preventScroll: true });
	});
</script>

<div bind:this={bar} class="doc-waits" aria-live={what === Waits.Question ? "assertive" : "polite"}>
	{#if what === Waits.Question && question}
		<button class="attention" aria-label="pi asks: {question.title} Show the question" onclick={toQuestion}>
			<Icon name="alert" /><span class="grow">pi asks: <b>{question.title}</b></span><Icon name="chev-right" class="chev" />
		</button>
	{:else if what === Waits.Elsewhere}
		<Attention />
	{:else if what === Waits.Refused && connection.refused[0]}
		<button class="attention" onclick={() => documents.showChat(() => document.querySelector<HTMLElement>(".refused .primary"))}>
			<Icon name="alert" /><span class="grow"><b>{connection.refused[0].name || "Your computer"}</b> refused this phone</span><Icon name="chev-right" class="chev" />
		</button>
	{:else if what === Waits.Connection}
		<div class="attention offline"><span class="spinner" aria-hidden="true"></span><span class="grow">{connection.reconnecting}</span></div>
	{/if}
</div>
