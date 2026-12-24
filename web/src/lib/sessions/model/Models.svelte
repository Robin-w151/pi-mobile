<!-- The model picker: thinking levels, if the model has them, and the models. -->
<script lang="ts">
	import Icon from "../../shared/icon/Icon.svelte";
	import Chips from "../../shared/sheet/Chips.svelte";
	import Group from "../../shared/sheet/Group.svelte";
	import Row from "../../shared/sheet/Row.svelte";
	import Section from "../../shared/sheet/Section.svelte";
	import type { OpenSheet } from "../../shared/sheet/sheet.svelte.ts";
	import { getToastsStore, ToastLevel } from "../../shared/toasts/toasts.svelte.ts";
	import { getSessionsStore } from "../sessions.svelte.ts";
	import { getModelsStore, type Model } from "./models.svelte.ts";

	interface Props {
		/** Whose model it is: another session can come on screen meanwhile. */
		agent: string;
		sheet: OpenSheet;
	}
	const { agent, sheet }: Props = $props();

	const toasts = getToastsStore();
	const sessions = getSessionsStore();
	const models = getModelsStore();

	let content: HTMLElement;

	const list = $derived(models.list);
	const info = $derived(sessions.agents.get(agent));
	// The session's own words are newer than the list's.
	const current = $derived(info?.model ?? list?.current);
	const thinking = $derived(info?.thinking ?? list?.thinking);
	const why = $derived(sessions.unavailable(agent));

	/** Asks pi, then closes the sheet. */
	async function choose(change: Promise<void>, done?: string) {
		try {
			await change;
			sheet.close();
			if (done) toasts.show(done);
		} catch (e: any) {
			toasts.show(e.message, ToastLevel.Error);
		}
	}
	const pick = (m: Model) => choose(models.setModel(agent, m), `Switched to ${m.name}`);
	const isCurrent = (m: Model) => m.provider === current?.provider && m.id === current.id;

	// The focus waits on × while the models load, then goes to the first choice, as in every sheet.
	$effect(() => {
		if (list) content.querySelector("button")?.focus({ preventScroll: true });
	});
</script>

<div bind:this={content}>
	{#if !list}
		<p class="note">Loading models…</p>
	{:else}
		<p class="note sheet-gone" role="status" hidden={!why}>{why}</p>
		{#if info?.model?.reasoning}
			<Section text="Thinking" />
			<Chips label="Thinking level" options={list.levels} value={thinking} disabled={!!why} onselect={(level) => choose(models.setThinking(agent, level))} />
		{/if}
		<Section text="Model" />
		<Group>
			{#each list.models as m (`${m.provider}/${m.id}`)}
				{const active = $derived(isCurrent(m))}
				<Row title={m.name} sub="{m.provider} · {m.id}" cls={active ? "plain current" : "plain"} label="{m.name}{active ? ', current' : ''}" disabled={!!why} onclick={() => pick(m)}>
					{#snippet trail()}{#if active}<Icon name="check" class="check" />{/if}{/snippet}
				</Row>
			{/each}
		</Group>
	{/if}
</div>
