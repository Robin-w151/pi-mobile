<!-- The menu: the session on screen, notifications, voice, computers and devices. -->
<script lang="ts">
	import { untrack } from "svelte";
	import { MediaQuery } from "svelte/reactivity";
	import { getOffersStore } from "../computers/offers/offers.svelte.ts";
	import { openAddComputer, openComputer } from "../computers/open.ts";
	import { unpaired } from "../computers/pairing/connect.ts";
	import { openDevices, openPairing } from "../computers/pairing/open.ts";
	import { awayLine } from "../connection/away.ts";
	import { getConnectionStore } from "../connection/connection.svelte.ts";
	import { MachineState, Unauthorized } from "../connection/fleet.ts";
	import { hasDocuments, openDocuments } from "../documents/open.ts";
	import { getNotificationsStore, pushSupported } from "../notifications/notifications.svelte.ts";
	import NotifyLines from "../notifications/NotifyLines.svelte";
	import { closeSession, closeText } from "../sessions/list/close.ts";
	import { openSession } from "../sessions/list/open.ts";
	import { getModelsStore } from "../sessions/model/models.svelte.ts";
	import { openModels } from "../sessions/model/open.ts";
	import { getSessionsStore } from "../sessions/sessions.svelte.ts";
	import { shortModel } from "../sessions/status.ts";
	import Icon from "../shared/icon/Icon.svelte";
	import Group from "../shared/sheet/Group.svelte";
	import Row from "../shared/sheet/Row.svelte";
	import Section from "../shared/sheet/Section.svelte";
	import { getSheetStore, type OpenSheet } from "../shared/sheet/sheet.svelte.ts";
	import { getToastsStore, ToastLevel } from "../shared/toasts/toasts.svelte.ts";
	import { VERSION } from "../shared/version.ts";
	import { getTranscriptStore } from "../transcript/transcript.svelte.ts";
	import { getVoiceModeStore } from "../voice/mode/voice-mode.svelte.ts";
	import { openVoices } from "../voice/settings/open.ts";
	import { getVoicesStore } from "../voice/settings/voices.svelte.ts";
	import { openMenu } from "./open.ts";

	const { sheet }: { sheet: OpenSheet } = $props();

	const toasts = getToastsStore();
	const sheets = getSheetStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const models = getModelsStore();
	const transcript = getTranscriptStore();
	const notifications = getNotificationsStore();
	const offers = getOffersStore();
	const voiceMode = getVoiceModeStore();
	const voices = getVoicesStore();
	const stores = { toasts, sheets, connection, sessions, models };

	const info = $derived(sessions.session);
	const machine = $derived(connection.machineOf(sessions.current));
	const documents = $derived(hasDocuments(connection, sessions.current));
	/** Its computer's voice config allows voice mode. */
	const canTalk = $derived(!!info && !!machine && !connection.voiceOff.has(machine));
	const closing = $derived(info && closeText(info, { connection, sessions }));
	const persona = $derived(voices.current);
	/** Narrow screens hide the header's model chip (`.model-btn` in app.css), so the menu offers it. */
	const narrow = new MediaQuery("(max-width: 300px)");

	// pi doesn't say when a search tool comes, e.g. once its MCP server has connected: ask. An older pi can't tell.
	// By the session's id alone: the answer replaces its info, which would ask again.
	const asked = $derived(sessions.current && !sessions.unavailable(sessions.current) ? sessions.current : null);
	$effect(() => {
		const agent = asked;
		if (agent) untrack(() => connection.call("info", {}, agent).catch(() => {}));
	});

	/** The session whose switch waits for pi. */
	let switching = $state<string | null>(null);
	/** The menu stays open: pi's info event moves the switch. */
	async function setWebSearch(agent: string, on: boolean) {
		if (switching === agent) return;
		switching = agent;
		try {
			await connection.call("setWebSearch", { on }, agent);
		} catch (e: any) {
			toasts.show(e.message, ToastLevel.Error);
		} finally {
			if (switching === agent) switching = null;
		}
	}
	async function compact() {
		sheet.close();
		try {
			const r = await connection.call("compact");
			// A pi that reports compaction shows it in the header and transcript; an older one only here.
			if (!r?.reports) toasts.show("Compacting…");
		} catch (e: any) {
			toasts.show(e.message, ToastLevel.Error);
		}
	}
	function reload() {
		sheet.close();
		void transcript.loadCurrent();
	}
	/** In the tap: iOS asks for permission only there. */
	function setNotifications(on: boolean) {
		sheet.close();
		void (on ? notifications.turnOn() : notifications.turnOff());
	}
	function startVoiceMode() {
		sheet.close();
		voiceMode.start();
	}
	async function unpair() {
		sheet.close();
		let reason = "You unpaired this device";
		try {
			await connection.rpc("revoke", { ids: [connection.device?.d] });
		} catch (e) {
			// The computer may be gone for good, so this phone forgets it anyway. Unauthorized: it probably removed this phone, but a wrong clock looks the same.
			reason = e instanceof Unauthorized ? "Unpaired. If your computer still lists this phone, revoke it with /remote devices" : "Unpaired on this phone only. To revoke its access, run /remote devices on your computer";
		}
		unpaired({ connection, transcript, offers }, reason);
	}
</script>

<Section text={info ? `Session · ${info.name}` : "Session"} />
<Group>
	{#if info?.model && narrow.current}
		<Row lead="chip" title="Model" sub="{shortModel(info.model.name || info.model.id)}{info.thinking ? ` · thinking ${info.thinking}` : ''}" onclick={() => openModels(stores)} />
	{/if}
	{#if info?.webSearch !== undefined}
		{const { agent, webSearch } = $derived(info)}
		{const why = $derived(sessions.unavailable(agent))}
		<Row
			lead="globe"
			title="Web search"
			sub={why || "For this session"}
			role="switch"
			aria-checked={webSearch}
			aria-busy={switching === agent}
			disabled={!!why}
			onclick={() => setWebSearch(agent, !webSearch)}
		>
			{#snippet trail()}<span class="switch"></span>{/snippet}
		</Row>
	{/if}
	{#if documents}<Row lead="file" title="Files" sub="Text files pi wrote in this session" onclick={() => sessions.current && openDocuments(stores, sessions.current)} />{/if}
	{#if info}
		<Row lead="pencil" title="Rename session" sub={info.name} onclick={() => openSession(stores, info.agent, () => openMenu(stores))} />
	{/if}
	{#if sessions.current}<Row lead="compact" title="Compact context" sub="Summarise older messages to free context" onclick={compact} />{/if}
	<Row lead="refresh" title="Reload transcript" onclick={reload} />
	{#if info && closing}
		<Row lead={closing.icon} title={closing.label} sub={closing.short} cls="danger" disabled={sessions.closing.has(info.agent)} onclick={() => closeSession(info.agent, stores, sheet.close)} />
	{/if}
</Group>

<Section text="Notifications" />
{#if pushSupported()}
	<Group>
		{#if notifications.on}
			<Row lead="bell" title="Turn off notifications" sub="You get one when pi finishes or asks" onclick={() => setNotifications(false)} />
		{:else}
			<Row
				lead="bell"
				title="Turn on notifications"
				sub={Notification.permission === "denied" ? "Allow notifications for this site in the browser settings first" : "When pi finishes or needs you"}
				onclick={() => setNotifications(true)}
			/>
		{/if}
	</Group>
	<NotifyLines />
{:else}
	<p class="note">On iPhone, add this page to your Home Screen (Share → Add to Home Screen) and open pi from there to get lock-screen notifications.</p>
{/if}

<Section text="Voice" />
<Group>
	<!-- The same as the composer's voice button, for when there's text in the composer. -->
	{#if canTalk}<Row lead="wave" title="Voice mode" sub="Talk with {info?.name} hands-free" onclick={startVoiceMode} />{/if}
	<Row
		lead="voice"
		title={persona ? persona.name : "Choose a voice"}
		sub={persona ? `${persona.blurb} · how pi sounds in voice mode` : "How pi sounds in voice mode"}
		onclick={() => openVoices({ sheets, toasts, voices })}
	/>
</Group>

<Section text="Computers" />
<Group>
	{#each connection.machines as m (m.id)}
		{const count = $derived(connection.agentsOf(m.id).length)}
		<Row title={m.name || "Computer"} sub={m.state === MachineState.Online ? `${count} session${count === 1 ? "" : "s"}` : awayLine(m)} onclick={() => openComputer(stores, m.id)}>
			{#snippet lead()}<span class="lead dot {m.state === MachineState.Online ? 'idle' : 'gone'}"></span>{/snippet}
			{#snippet trail()}<Icon name="chev-right" class="trail" />{/snippet}
		</Row>
	{/each}
	<Row lead="plus" title="Add a computer" sub="Or run /remote add <host> in pi" onclick={() => openAddComputer(stores)} />
</Group>

<!-- The computer that serves the app keeps the devices; it alone can be unpaired while others stay. -->
<Section text={connection.several && connection.primary() ? `Devices on ${connection.device?.host || "this computer"}` : "Devices"} />
<Group>
	{#if connection.primary()}
		<Row lead="qr" title="Pair another device" onclick={() => openPairing(stores)} />
		<Row lead="phone" title="Manage devices" onclick={() => openDevices(stores)} />
	{/if}
	<Row lead="logout" title="Unpair this device" cls="danger" onclick={unpair} />
</Group>
<p class="note"><Icon name="lock" />End-to-end encrypted · Pilark {VERSION}</p>
