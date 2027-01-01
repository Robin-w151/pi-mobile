<!-- Starts pi in a herdr tab on a computer: pick it (if several can), a folder, and maybe a first prompt. -->
<script lang="ts">
	import { tick } from "svelte";
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import Field from "../../shared/sheet/Field.svelte";
	import Section from "../../shared/sheet/Section.svelte";
	import Segmented from "../../shared/sheet/Segmented.svelte";
	import { getSheetStore, type OpenSheet } from "../../shared/sheet/sheet.svelte.ts";
	import { getToastsStore, ToastLevel } from "../../shared/toasts/toasts.svelte.ts";
	import { takesModel } from "../model/default.ts";
	import { getModelsStore } from "../model/models.svelte.ts";
	import { getSessionsStore } from "../sessions.svelte.ts";
	import { openNewSession } from "./open.ts";
	import { needsTrust, sessionsOn, starterOn, startPi } from "./start.ts";
	import Starting from "./Starting.svelte";
	import { Trust } from "./trust.ts";
	import TrustQuestion from "./TrustQuestion.svelte";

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

	const there = $derived(sessionsOn(machine, { connection, sessions }));
	const folders = $derived([...new Set(there.map((a) => a.cwd))].sort());
	const starter = $derived(starterOn(machine, where(), { connection, sessions }));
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
	let trustQuestion = $state<TrustQuestion>();

	async function start(trust: Trust = Trust.Ask) {
		if (starting) return;
		const cwd = folder.trim();
		starting = trust;
		const spawnId = Math.random().toString(36).slice(2, 10);
		const wanted = models.defaultModel;
		const waiting = {
			begin: () => sessions.setSpawning(spawnId),
			end: () => {
				if (sessions.spawning === spawnId) sessions.setSpawning(null);
			},
		};
		try {
			const params = { cwd, prompt, spawnId, trust, model: wanted ? { provider: wanted.provider, id: wanted.id } : undefined };
			const answer = await startPi(waiting, () => connection.call("spawn", params, starter.agent));
			if (answer.trust !== undefined) {
				starting = undefined;
				if (!sheet.isOpen) return toasts.show(needsTrust(answer.trust), ToastLevel.Warning);
				asked = { folder: cwd, path: answer.trust };
				await tick();
				// The button you tapped is gone.
				trustQuestion?.focus();
				return;
			}
			const started = answer.reply;
			sheet.close();
			// A pi older than its computer's hub doesn't ask about trust here, but in its terminal.
			if (!wanted || started?.model) toasts.show(started?.asksTrust ? "Starting pi…" : "Starting pi… If it doesn't appear here, look at its terminal");
			else if (started?.model === false) toasts.show(`Starting pi with its own default: it can't use ${wanted.name} there`);
			// A pi older than its computer's hub doesn't know of the model, and doesn't answer.
			else toasts.show("Starting pi with its own default: update Pilark there and restart pi to use yours");
		} catch (e: any) {
			toasts.show(e.message, ToastLevel.Error);
		}
		starting = undefined;
	}
</script>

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
<p class="note sheet-gone" role="status" hidden={!starter.why}>{starter.why}</p>
{#if question}
	<TrustQuestion bind:this={trustQuestion} path={question.path} where={where()} {starting} disabled={!!starter.why} onanswer={start} />
{:else}
	<button class="btn primary" disabled={!!starting || !!starter.why} onclick={() => start()}>{#if starting}<Starting />{:else}Start pi{/if}</button>
{/if}
