<!--
	While pi compacts the session on screen, the transcript ends in a still line that says so: the work bar carries the
	motion. The transcript loads again when it is done, with the real line (messages/Compaction.svelte).
-->
<script lang="ts">
	import { untrack } from "svelte";
	import { getSessionsStore } from "../../sessions/sessions.svelte.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import { getTranscriptStore } from "../transcript.svelte.ts";

	const sessions = getSessionsStore();
	const transcript = getTranscriptStore();

	const session = $derived(sessions.session);
	const loaded = $derived(!!transcript.view && !transcript.view.loading);
</script>

{#if session?.compacting && !sessions.leaving.has(session.agent) && loaded}
	<div id="compactingRow" class="compact-mark pending" {@attach () => untrack(transcript.scroll.follow)}>
		<div class="compact-rule"><span><Icon name="compact" class="sm" />Compacting context</span></div>
		<p class="compact-note">pi is summarising older messages to free up context</p>
	</div>
{/if}
