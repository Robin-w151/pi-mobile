<!-- Voice mode's settings: how much pi says, how turns work, the voice. -->
<script lang="ts">
	import Icon from "../../shared/icon/Icon.svelte";
	import Group from "../../shared/sheet/Group.svelte";
	import Row from "../../shared/sheet/Row.svelte";
	import Section from "../../shared/sheet/Section.svelte";
	import Segmented from "../../shared/sheet/Segmented.svelte";
	import { getSheetStore, type OpenSheet } from "../../shared/sheet/sheet.svelte.ts";
	import { getToastsStore } from "../../shared/toasts/toasts.svelte.ts";
	import { Attention, EngineKind, Turns } from "../mode/engine/types.ts";
	import { getVoiceModeStore } from "../mode/voice-mode.svelte.ts";
	import { openVoices } from "./open.ts";
	import { getVoicesStore } from "./voices.svelte.ts";

	const {}: { sheet: OpenSheet } = $props();

	const sheets = getSheetStore();
	const toasts = getToastsStore();
	const voices = getVoicesStore();
	const voiceMode = getVoiceModeStore();

	const persona = $derived(voices.current);
	const engine = $derived.by(() => {
		const { view } = voiceMode;
		if (view?.engine === EngineKind.Cascade)
			return `Basic voice: recognition on your computer and a spoken brief${view.basicReason ? `, because realtime voice is unavailable (${view.basicReason})` : ""}. `;
		return view?.engine ? "Realtime voice. " : "";
	});
</script>

<Section text="How much pi says" />
<Segmented label="How much pi says" options={[[Attention.EyesBusy, "Eyes-free"], [Attention.Glance, "Can glance"]]} value={voiceMode.attention} onselect={voiceMode.setAttention} />
<p class="sub-note">
	{voiceMode.attention === Attention.EyesBusy ? "Shortest answers, nothing visual: driving, running, cycling." : "A little more detail; you can look at the screen."}
</p>
<Section text="Taking turns" />
<Segmented label="Taking turns" options={[[Turns.Open, "Open mic"], [Turns.Tap, "Push to talk"]]} value={voiceMode.turns} onselect={voiceMode.setTurns} />
<p class="sub-note">
	{voiceMode.turns === Turns.Open ? "Just talk; pi notices when you're done." : "Hold the circle while you talk, or tap to start and stop. For wind, traffic and noise."}
</p>
<Section text="Voice" />
<Group>
	<Row lead="voice" title={persona ? persona.name : "Choose a voice"} sub={persona ? persona.blurb : "How pi sounds"} onclick={() => openVoices({ sheets, toasts, voices })}>
		{#snippet trail()}<Icon name="chev-right" class="trail" />{/snippet}
	</Row>
</Group>
<p class="note">{engine}You can also say "push to talk", "open mic", "eyes free" or "I can glance".</p>
