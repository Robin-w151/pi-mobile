<!-- The voices. A tap picks one and lets you hear it: from pi itself in voice mode, else as a sample. -->
<script lang="ts">
	import Icon from "../../shared/icon/Icon.svelte";
	import Group from "../../shared/sheet/Group.svelte";
	import Row from "../../shared/sheet/Row.svelte";
	import type { OpenSheet } from "../../shared/sheet/sheet.svelte.ts";
	import { getVoiceModeStore } from "../mode/voice-mode.svelte.ts";
	import type { Persona } from "./personas.ts";
	import { getVoicesStore } from "./voices.svelte.ts";

	const { sheet }: { sheet: OpenSheet } = $props();

	const voices = getVoicesStore();
	const voiceMode = getVoiceModeStore();
	// svelte-ignore state_referenced_locally (a content keeps its sheet)
	sheet.onGone(voices.stop);

	function choose(persona: Persona) {
		voices.pick(persona);
		if (voiceMode.active) voiceMode.setPersona(persona);
		else void voices.play(persona);
	}
</script>

<Group>
	{#each voices.list?.personas ?? [] as p (p.id)}
		<Row title={p.name} sub={p.blurb} aria-pressed={p.id === voices.current?.id} onclick={() => choose(p)}>
			{#snippet trail()}<Icon name="check" class="check" />{/snippet}
		</Row>
	{/each}
</Group>
<p class="note">
	Tap a voice to hear it. It changes how pi sounds, never what it says or how much.{#if !voices.list?.sample}{" "}This computer has no speech set up, so samples play in this
		phone's closest voice; realtime voice mode uses the voice itself.{/if}
</p>
