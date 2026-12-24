<!--
	pi's open question, the app's question card: answer by voice, or with a tap when you can glance. In the undo window it
	says what goes ahead, and how to stop it.
-->
<script lang="ts">
	import type { Prompt } from "../../../../../src/protocol.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import { isDestructive } from "../core.ts";
	import { GRACE_MS, type VoiceView } from "./engine/types.ts";
	import { getVoiceModeStore } from "./voice-mode.svelte.ts";

	const { question, grace }: { question: Prompt; grace: VoiceView["grace"] } = $props();

	const voiceMode = getVoiceModeStore();

	/** Your answer is on its way. The card goes once pi says the question is answered. */
	let answering = $state(false);
	async function answer(value: string | boolean | undefined, label: string) {
		answering = true;
		if (!(await voiceMode.answer(question, value, label))) answering = false;
	}

	const destructive = $derived(isDestructive(question));
	const options = $derived((question.options ?? []).slice(0, 6));

	let now = $state(Date.now());
	const left = $derived(grace?.id === question.id ? Math.max(0, grace.until - now) : null);
	const counting = $derived(left !== null);
	$effect(() => {
		if (!counting) return;
		now = Date.now();
		const timer = setInterval(() => (now = Date.now()), 200);
		return () => clearInterval(timer);
	});
</script>

{#if left !== null}
	<div class="eyebrow"><Icon name="alert" />Going ahead</div>
	<div class="ptitle">{question.title.replace(/\?\s*$/, "")}</div>
	<p class="grace-left">Going ahead in {Math.ceil(left / 1000)} s, as you asked. Say “stop” or tap Cancel.</p>
	<div class="grace-bar"><span style:width="{Math.min(1, left / GRACE_MS) * 100}%"></span></div>
	<div class="pact">
		<button class="primary" onclick={voiceMode.cancel}>Cancel</button>
		<button onclick={voiceMode.goAhead}>Do it now</button>
	</div>
{:else}
	<div class="eyebrow"><Icon name="alert" />pi asks</div>
	<div class="ptitle">{question.title}</div>
	{#if question.message}<div class="pmsg">{question.message}</div>{/if}
	{#if question.kind === "confirm"}
		{const yes = $derived(destructive ? "Yes, do it" : "Yes")}
		<div class="pact">
			<button class={destructive ? "danger" : "primary"} disabled={answering} onclick={() => answer(true, yes)}>{yes}</button>
			<button disabled={answering} onclick={() => answer(false, "No")}>No</button>
		</div>
	{:else if question.kind === "select"}
		<div class="pact col">
			{#each options as option}
				<button class={isDestructive({ title: option }) ? "danger" : ""} disabled={answering} onclick={() => answer(option, option)}>{option}</button>
			{/each}
			<button class="ghost" disabled={answering} onclick={() => answer(undefined, "Cancel")}>Cancel</button>
		</div>
	{:else}
		<p class="grace-left">Say your answer.</p>
	{/if}
{/if}
