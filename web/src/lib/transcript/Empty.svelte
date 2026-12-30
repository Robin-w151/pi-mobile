<!-- What stands in the transcript's place: how to pair, that something loads, or what went wrong. -->
<script lang="ts">
	import { openAddComputer } from "../computers/open.ts";
	import { getConnectionStore } from "../connection/connection.svelte.ts";
	import { getSessionsStore } from "../sessions/sessions.svelte.ts";
	import { getSheetStore } from "../shared/sheet/sheet.svelte.ts";
	import { getTranscriptStore } from "./transcript.svelte.ts";

	const sheets = getSheetStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const transcript = getTranscriptStore();

	/** What it waits for refused this phone: Refused.svelte says so, and nothing is on its way. */
	const refused = $derived.by(() => {
		const kind = transcript.empty?.kind;
		if (kind === "loading") return connection.refused.some((m) => m.id === connection.machineOf(sessions.current));
		return kind === "connecting" && connection.refused.length === connection.machines.length;
	});
	const empty = $derived(refused ? null : transcript.empty);

	// A live region announces what changes in it, not what it starts with: while a session loads, the words come a frame
	// after the role.
	let said = $state.raw<typeof empty>(null);
	$effect(() => {
		if (empty?.kind !== "loading") return;
		const frame = requestAnimationFrame(() => (said = empty));
		return () => cancelAnimationFrame(frame);
	});
</script>

<!-- `.loading` fades in after a moment, so a quick load doesn't flash it. -->
<div id="empty" class={["empty", { loading: empty?.kind === "loading" }]} role={empty?.kind === "loading" ? "status" : undefined} hidden={!empty}>
	{#if empty?.kind === "pairing"}
		<h2>Pairing…</h2>
	{:else if empty?.kind === "unpaired"}
		<img class="logo" src="icon.svg" alt="" />
		<h2>Connect to pi</h2>
		<p>{empty.reason ? `${empty.reason}.` : "Use your pi sessions from this phone."}</p>
		<ol>
			<li><span>On iPhone, add this page to your Home Screen and open it from there</span></li>
			<li><span>In pi on your computer, run <code>/remote pair</code></span></li>
			<li><span>Tap Connect to pi, then scan its QR code, choose a picture of it or paste its link</span></li>
		</ol>
		<!-- A Home Screen app on iPhone has none of Safari's storage and no address bar: it pairs here. -->
		<button class="btn primary" onclick={() => openAddComputer({ sheets, connection })}>Connect to pi</button>
	{:else if empty?.kind === "connecting"}
		<span class="spinner" aria-hidden="true"></span><p>Connecting to {connection.several ? "your computers" : connection.device?.host || "your computer"}…</p>
	{:else if empty?.kind === "none"}
		<img class="logo" src="icon.svg" alt="" />
		<h2>No sessions yet</h2>
		<p>Run <code>/remote</code> in pi on your computer and its sessions appear here.</p>
	{:else if empty?.kind === "loading" && said === empty}
		<span class="spinner" aria-hidden="true"></span><p>Loading the conversation…</p>
	{:else if empty?.kind === "failed"}
		<p>Could not load the session: {empty.message}</p>
		<button class="btn" onclick={transcript.loadCurrent}>Try again</button>
	{:else if empty?.kind === "new"}
		<h2>Nothing here yet</h2>
		<p>Tell pi what to do in {sessions.session?.name || "this session"}.</p>
	{/if}
</div>
