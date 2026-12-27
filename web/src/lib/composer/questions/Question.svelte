<!-- One of pi's questions: yes or no, a choice or a text. The same dialog is open in the terminal. -->
<script lang="ts">
	import type { Prompt } from "../../../../../src/protocol.ts";
	import { everySecond } from "../../sessions/clock.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import { isDestructive } from "../../voice/core.ts";
	import { getComposerStore } from "../composer.svelte.ts";

	const { question }: { question: Prompt } = $props();

	const composer = getComposerStore();

	/** Your answer is on its way. The card goes once pi says the question is answered. */
	let answering = $state(false);
	async function answer(value: unknown) {
		answering = true;
		if (!(await composer.answer(question, value))) answering = false;
	}

	/** Irreversible actions are red and say so, the same as in voice mode. */
	const destructive = $derived(isDestructive(question));
	let text = $state("");
	let ok = $state<HTMLButtonElement>();

	let now = $state(Date.now());
	const left = $derived(question.expiresAt ? Math.max(0, Math.round((question.expiresAt - now) / 1000)) : undefined);
	const counting = $derived(!!left);
	$effect(() => {
		if (counting) return everySecond(() => (now = Date.now()));
	});
</script>

<!-- It can be focused from code: the bar over a document leads here (documents/pane/Waiting.svelte). -->
<div class="prompt" role="group" tabindex="-1" aria-label="pi asks: {question.title}">
	<div class="eyebrow"><Icon name="alert" />pi asks</div>
	<div class="ptitle">{question.title}</div>
	{#if question.message}<div class="pmsg">{question.message}</div>{/if}
	{#if question.kind === "confirm"}
		<div class="pact">
			<button class={destructive ? "danger" : "primary"} disabled={answering} onclick={() => answer(true)}>{destructive ? "Yes, do it" : "Yes"}</button>
			<button disabled={answering} onclick={() => answer(false)}>No</button>
		</div>
	{:else if question.kind === "select"}
		<div class="pact col">
			{#each question.options ?? [] as option}
				<button disabled={answering} onclick={() => answer(option)}><span>{option}</span><Icon name="chev-right" /></button>
			{/each}
			<button class="ghost" disabled={answering} onclick={() => answer(undefined)}>Cancel</button>
		</div>
	{:else}
		<input bind:value={text} placeholder={question.placeholder ?? ""} enterkeyhint="send" disabled={answering} onkeydown={(e) => e.key === "Enter" && !e.isComposing && ok?.click()} />
		<div class="pact">
			<button bind:this={ok} class="primary" disabled={answering} onclick={() => answer(text)}>Submit</button>
			<button disabled={answering} onclick={() => answer(undefined)}>Cancel</button>
		</div>
	{/if}
	<div class="pfoot"><Icon name="terminal" /><span>{left === undefined ? "Also open in the terminal · first answer wins" : `First answer wins · times out in ${left}s`}</span></div>
</div>
