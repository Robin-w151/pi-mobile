<!-- What pi is doing, and what your next message does meanwhile. Compacting between runs there is nothing to stop or steer: only what is happening. -->
<script lang="ts">
	import { getConnectionStore } from "../connection/connection.svelte.ts";
	import { everySecond } from "../sessions/clock.ts";
	import { getSessionsStore } from "../sessions/sessions.svelte.ts";
	import { workLine } from "../sessions/status.ts";
	import Icon from "../shared/icon/Icon.svelte";
	import { getToastsStore, ToastLevel } from "../shared/toasts/toasts.svelte.ts";
	import { getTranscriptStore } from "../transcript/transcript.svelte.ts";
	import { getComposerStore, Mode } from "./composer.svelte.ts";

	/** `busy` without `working`: it compacts. */
	const { working, busy }: { working: boolean; busy: boolean } = $props();

	const toasts = getToastsStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const transcript = getTranscriptStore();
	const composer = getComposerStore();

	let seconds = $state(0);
	$effect(() => {
		if (busy) return everySecond(() => seconds++);
	});
	const line = $derived.by(() => {
		void seconds;
		return busy && sessions.session ? workLine(sessions.session, transcript.phase) : "";
	});

	const stop = () => connection.call("abort").catch((e) => toasts.show(e.message, ToastLevel.Error));
</script>

<div id="workBar" class={["work-bar", { only: busy && !working }]} hidden={!busy}>
	<Icon name="sparkle" class="sparkle" />
	<span id="workText" class="work-text" role="status">{line}</span>
	<div class="seg" role="group" aria-label="Your next message">
		<button id="modeSteer" aria-pressed={composer.mode === Mode.Steer} title="Interrupt after the current step" onclick={() => composer.setMode(Mode.Steer)}>Steer</button>
		<button id="modeQueue" aria-pressed={composer.mode === Mode.FollowUp} title="Wait until pi finishes" onclick={() => composer.setMode(Mode.FollowUp)}>Queue</button>
	</div>
	<button id="stopBtn" class="stop-btn" aria-label="Stop pi" onclick={stop}><Icon name="stop" /><span class="label">Stop</span></button>
</div>
