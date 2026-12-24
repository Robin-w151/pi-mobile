<!--
	The session on screen, scrolling: messages and tool steps, one component for each kind, with the message pi is writing
	(live/). Below them, tools that run without a step among them, and that pi compacts.
-->
<script lang="ts">
	import type { Snippet } from "svelte";
	import { getConnectionStore } from "../connection/connection.svelte.ts";
	import { getSessionsStore } from "../sessions/sessions.svelte.ts";
	import { getSheetStore } from "../shared/sheet/sheet.svelte.ts";
	import { getToastsStore, ToastLevel } from "../shared/toasts/toasts.svelte.ts";
	import type { YourMessage } from "./actions/message.ts";
	import { openMessage } from "./actions/open.ts";
	import { canRedo } from "./actions/redo.ts";
	import Empty from "./Empty.svelte";
	import Compacting from "./live/Compacting.svelte";
	import LiveMessage from "./live/LiveMessage.svelte";
	import AssistantMessage from "./messages/AssistantMessage.svelte";
	import BranchSummary from "./messages/BranchSummary.svelte";
	import Compaction from "./messages/Compaction.svelte";
	import CustomMessage from "./messages/CustomMessage.svelte";
	import UserMessage from "./messages/UserMessage.svelte";
	import Arrows from "./scroll/Arrows.svelte";
	import Bash from "./tools/Bash.svelte";
	import ToolStep from "./tools/ToolStep.svelte";
	import { getTranscriptStore } from "./transcript.svelte.ts";

	/** `children`: what comes between the arrows in the page. */
	const { children }: { children?: Snippet } = $props();

	const connection = getConnectionStore();
	const transcript = getTranscriptStore();
	const toasts = getToastsStore();
	const sheets = getSheetStore();
	const sessions = getSessionsStore();

	const agent = $derived(transcript.view?.agent ?? "");
	const redo = $derived(canRedo(connection, agent));
	const onopen = (item: YourMessage) => openMessage({ sheets, sessions }, item, agent);
	let loadingOlder = $state(false);

	async function loadOlder() {
		loadingOlder = true;
		try {
			await transcript.loadOlder();
		} catch (e: any) {
			toasts.show(e.message, ToastLevel.Error);
		} finally {
			loadingOlder = false;
		}
	}
</script>

<main id="scroller" {@attach transcript.scroll.attach}>
	<Empty />
	<button id="olderBtn" class="older" hidden={!transcript.view?.start} disabled={loadingOlder} onclick={loadOlder}>Load earlier messages</button>
	<div id="transcript" aria-live="polite">
		{#each transcript.pages as page (page)}
			{#each page.entries as entry (entry)}
				{#if entry.kind === "message"}
					<AssistantMessage {entry} {agent} />
				{:else if entry.kind === "step"}
					<ToolStep step={entry.step} id={entry.id} old={entry.old} {agent} />
				{:else if entry.kind === "live"}
					<LiveMessage message={entry} {agent} />
				{:else if entry.item.k === "user"}
					<UserMessage item={entry.item} {agent} {redo} {onopen} />
				{:else if entry.item.k === "bash"}
					<Bash item={entry.item} />
				{:else if entry.item.k === "custom"}
					<CustomMessage id="i-{entry.item.id}" from={entry.item.customType} text={entry.item.text ?? ""} old={entry.item.old} />
				{:else if entry.item.kind === "compaction"}
					<Compaction item={entry.item} fresh={transcript.fresh === entry.item.id} />
				{:else}
					<BranchSummary item={entry.item} />
				{/if}
			{/each}
		{/each}
	</div>
	<div id="liveTools">
		{#each transcript.stepless as step (step)}
			<ToolStep {step} id="t-{step.id}" {agent} />
		{/each}
		<Compacting />
	</div>
</main>
<Arrows {children} />
