<!-- Starts pi in a herdr tab on a computer: pick it (if several can), a folder, and maybe a first prompt. -->
<script lang="ts">
	import { tick } from "svelte";
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import Field from "../../shared/sheet/Field.svelte";
	import Group from "../../shared/sheet/Group.svelte";
	import Row from "../../shared/sheet/Row.svelte";
	import Section from "../../shared/sheet/Section.svelte";
	import Segmented from "../../shared/sheet/Segmented.svelte";
	import { getSheetStore, type OpenSheet } from "../../shared/sheet/sheet.svelte.ts";
	import { getToastsStore, ToastLevel } from "../../shared/toasts/toasts.svelte.ts";
	import { takesModel } from "../model/default.ts";
	import { getModelsStore } from "../model/models.svelte.ts";
	import { getSessionsStore } from "../sessions.svelte.ts";
	import { openNewSession } from "./open.ts";
	import { Trust } from "./trust.ts";

	interface Props {
		/** The computer it starts on. */
		machine: string | undefined;
		where: () => string;
		/** The first prompt typed so far. */
		typed: string;
		sheet: OpenSheet;
	}
	const { machine, where, typed, sheet }: Props = $props();

	const sheets = getSheetStore();
	const toasts = getToastsStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const models = getModelsStore();

	const there = $derived([...sessions.agents.values()].filter((a) => connection.machineOf(a.agent) === machine));
	const folders = $derived([...new Set(there.map((a) => a.cwd))].sort());
	/** Any session in herdr there carries the request. */
	const starter = $derived(there.find((a) => a.herdr && !sessions.unavailable(a.agent))?.agent);
	const why = $derived.by(() => {
		if (starter) return "";
		return there.some((a) => !connection.reachable(a.agent)) ? `${where()} can't be reached right now.` : `No pi in herdr is shared on ${where()} right now.`;
	});
	/** What it starts with, when you chose a default. */
	const model = $derived.by(() => {
		if (!models.defaultModel) return "";
		return takesModel(connection, machine) ? `Starts with your default, ${models.defaultModel.name}, if ${where()} can use it.` : `Starts with the default from pi's settings: update Pilark on ${where()} to use yours.`;
	});
	/** The computers to choose from; this one also when it can't start a session any more. */
	const computers = $derived(
		[...new Set([...sessions.agents.values()].filter((a) => a.herdr || connection.machineOf(a.agent) === machine).map((a) => connection.machineOf(a.agent)))]
			.filter((id) => id !== undefined)
			.map((id) => [id, connection.get(id)?.name || "Computer"] as const),
	);

	// Suggested once: then it's yours.
	// svelte-ignore state_referenced_locally
	let folder = $state(there.find((a) => a.agent === sessions.current)?.cwd || folders[0] || "");
	// svelte-ignore state_referenced_locally
	let prompt = $state(typed);
	/** What you tapped, until the computer answers: up to 10 seconds, while the new tab's shell starts. */
	let starting = $state<Trust>();
	/** The folder pi would ask about, as typed (`folder`) and in full (`path`). With another folder it says nothing. */
	let asked = $state<{ folder: string; path: string }>();
	const question = $derived(asked?.folder === folder.trim() ? asked : undefined);
	let trustNote = $state<HTMLElement>();
	let answers = $state<HTMLElement>();

	async function start(trust: Trust = Trust.Ask) {
		if (starting) return;
		const cwd = folder.trim();
		starting = trust;
		const spawnId = Math.random().toString(36).slice(2, 10);
		const wanted = models.defaultModel;
		try {
			sessions.setSpawning(spawnId);
			const started = await connection.call("spawn", { cwd, prompt, spawnId, trust, model: wanted ? { provider: wanted.provider, id: wanted.id } : undefined }, starter);
			if (typeof started?.trust === "string") {
				// Nothing was started: pi would wait for an answer in its terminal.
				if (sessions.spawning === spawnId) sessions.setSpawning(null);
				starting = undefined;
				if (!sheet.isOpen) return toasts.show(`pi didn't start: it needs to know if you trust ${started.trust}`, ToastLevel.Warning);
				asked = { folder: cwd, path: started.trust };
				await tick();
				// The button you tapped is gone. Not an answer: nothing should look chosen already.
				trustNote?.focus({ preventScroll: true });
				answers?.scrollIntoView({ block: "end" });
				return;
			}
			sheet.close();
			// A pi older than its computer's hub doesn't ask about trust here, but in its terminal.
			if (!wanted || started?.model) toasts.show(started?.asksTrust ? "Starting pi…" : "Starting pi… If it doesn't appear here, look at its terminal");
			else if (started?.model === false) toasts.show(`Starting pi with its own default: it can't use ${wanted.name} there`);
			// A pi older than its computer's hub doesn't know of the model, and doesn't answer.
			else toasts.show("Starting pi with its own default: update Pilark there and restart pi to use yours");
		} catch (e: any) {
			if (sessions.spawning === spawnId) sessions.setSpawning(null);
			toasts.show(e.message, ToastLevel.Error);
		}
		starting = undefined;
	}
</script>

{#snippet going(cls = "")}<span class={[cls, "going"]}><span class="spinner"></span> Starting pi…</span>{/snippet}

{#if computers.length > 1}
	<Section text="Computer" />
	<Segmented label="Computer" options={computers} value={machine} onselect={(id) => id !== machine && openNewSession({ sheets, connection, sessions }, id, prompt)} />
{/if}
<Field label="Folder">
	<input bind:value={folder} placeholder="/path/to/project" list="folders" />
	<datalist id="folders">{#each folders as f (f)}<option value={f}></option>{/each}</datalist>
</Field>
<Field label="First prompt"><textarea bind:value={prompt} rows="3" placeholder="What should pi do? (optional)"></textarea></Field>
{#if model}<p class="note">{model}</p>{/if}
<p class="note sheet-gone" role="status" hidden={!why}>{why}</p>
{#if question}
	<Section text="Trust this folder?" />
	<p class="sub-note" tabindex="-1" bind:this={trustNote}>pi found settings, extensions or skills for {question.path}. If you trust the folder, pi loads them, and they can run any code on {where()}.</p>
	<div class="answers" bind:this={answers}><Group>
		<Row title="Trust" sub={starting === Trust.Always ? undefined : "Starts pi and remembers it for this folder"} disabled={!!starting || !!why} onclick={() => start(Trust.Always)}>
			{#snippet extra()}{#if starting === Trust.Always}{@render going("sub")}{/if}{/snippet}
		</Row>
		<Row title="Trust once" sub={starting === Trust.Once ? undefined : "Starts pi, and asks again next time"} disabled={!!starting || !!why} onclick={() => start(Trust.Once)}>
			{#snippet extra()}{#if starting === Trust.Once}{@render going("sub")}{/if}{/snippet}
		</Row>
		<Row title="Don't trust" sub={starting === Trust.No ? undefined : "Starts pi without them"} disabled={!!starting || !!why} onclick={() => start(Trust.No)}>
			{#snippet extra()}{#if starting === Trust.No}{@render going("sub")}{/if}{/snippet}
		</Row>
	</Group></div>
{:else}
	<button class="btn primary" disabled={!!starting || !!why} onclick={() => start()}>{#if starting}{@render going()}{:else}Start pi{/if}</button>
{/if}
