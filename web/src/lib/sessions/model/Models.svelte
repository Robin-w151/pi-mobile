<!-- The model picker: thinking levels, if the model has them, and the models. The star beside one makes it the default. -->
<script lang="ts">
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import Group from "../../shared/sheet/Group.svelte";
	import Row from "../../shared/sheet/Row.svelte";
	import Section from "../../shared/sheet/Section.svelte";
	import type { OpenSheet } from "../../shared/sheet/sheet.svelte.ts";
	import { getToastsStore, ToastLevel } from "../../shared/toasts/toasts.svelte.ts";
	import { getSessionsStore } from "../sessions.svelte.ts";
	import Chips from "./Chips.svelte";
	import { sameModel, takesModel } from "./default.ts";
	import { getModelsStore, type Model } from "./models.svelte.ts";

	interface Props {
		/** Whose model it is: another session can come on screen meanwhile. */
		agent: string;
		sheet: OpenSheet;
	}
	const { agent, sheet }: Props = $props();

	const toasts = getToastsStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const models = getModelsStore();

	let content: HTMLElement;

	const list = $derived(models.list);
	const info = $derived(sessions.agents.get(agent));
	// The session's own words are newer than the list's.
	const current = $derived(info?.model ?? list?.current);
	const thinking = $derived(info?.thinking ?? list?.thinking);
	const why = $derived(sessions.unavailable(agent));
	/** Whether the phone can start sessions at all, and this computer starts them with the default chosen here. */
	const starts = $derived(takesModel(connection, connection.machineOf(agent)) && [...sessions.agents.values()].some((a) => a.herdr));

	const listed = $derived(!!list?.models.some((m) => sameModel(m, models.defaultModel)));
	const note = $derived.by(() => {
		if (!models.defaultModel) return "New sessions start with the default from pi's settings. Tap a star to choose your own on this phone.";
		const { name } = models.defaultModel;
		return listed ? `New sessions from this phone start with ${name}.` : `Your default for new sessions is ${name}, which isn't in this list. Where it can't be used, they start with the default from pi's settings.`;
	});

	/** For a default without a star here. The button goes with it, so the focus moves on. */
	function clear() {
		models.setDefaultModel(null);
		content.querySelector<HTMLElement>(".row-more")?.focus({ preventScroll: true });
	}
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
				{const active = $derived(sameModel(m, current))}
				{const starred = $derived(sameModel(m, models.defaultModel))}
				<div class={["row-wrap plain", { current: active }]}>
					<Row title={m.name} sub="{m.provider} · {m.id}" cls={active ? "plain current" : "plain"} label="{m.name}{active ? ', current' : ''}" disabled={!!why} onclick={() => pick(m)}>
						{#snippet trail()}{#if active}<Icon name="check" class="check" />{/if}{/snippet}
					</Row>
					{#if starts}
						<button class="row-more" aria-pressed={starred} aria-label="Start new sessions with {m.name}" onclick={() => models.setDefaultModel(starred ? null : m)}><Icon name="star" /></button>
					{/if}
				</div>
			{/each}
		</Group>
		{#if starts}
			<p class="note" role="status">{note}</p>
			{#if models.defaultModel && !listed}<button class="btn" onclick={clear}>Clear default</button>{/if}
		{/if}
	{/if}
</div>
