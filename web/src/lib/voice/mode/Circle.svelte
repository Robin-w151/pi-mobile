<!--
	The stage: the orb with the state under it, one big target. Push to talk: hold it while you talk, or tap to start and
	tap to stop. A press that started a turn swallows its click; keyboard Space/Enter keep plain taps.
-->
<script lang="ts">
	import type { VoiceView } from "./engine/types.ts";
	import { Orb } from "./orb.ts";
	import { getVoiceModeStore } from "./voice-mode.svelte.ts";
	import { circleAction, hint, stateLabel } from "./words.ts";

	const { view }: { view: VoiceView | null } = $props();

	const voiceMode = getVoiceModeStore();

	/** A longer press is a hold. */
	const HOLD_MS = 350;

	let canvas: HTMLCanvasElement;
	let orb: Orb | undefined;
	const open = $derived(!!view);
	$effect(() => {
		if (!open) return;
		const drawn = (orb = new Orb(canvas, voiceMode.orb));
		drawn.start();
		return () => drawn.stop();
	});
	// On every report, as the phone may also turn dark meanwhile.
	$effect(() => {
		if (view) orb?.retint();
	});

	let press: { at: number; id: number } | null = null;
	let swallow = false;
	function onpointerdown(e: PointerEvent & { currentTarget: HTMLElement }) {
		// The last press may have ended without a click.
		swallow = false;
		if (e.button > 0 || !voiceMode.press()) return;
		press = { at: performance.now(), id: e.pointerId };
		try {
			e.currentTarget.setPointerCapture(e.pointerId);
		} catch {}
	}
	function release(e: PointerEvent) {
		if (!press || e.pointerId !== press.id) return;
		const held = performance.now() - press.at >= HOLD_MS;
		press = null;
		swallow = true;
		voiceMode.lift(held);
	}
	function onclick() {
		if (swallow) return void (swallow = false);
		voiceMode.tap();
	}
</script>

<button
	id="vOrb"
	class="v-stage connecting"
	aria-label={view ? circleAction(view) : undefined}
	aria-describedby="vState vHint"
	{onpointerdown}
	onpointerup={release}
	onpointercancel={release}
	oncontextmenu={(e) => e.preventDefault()}
	{onclick}
>
	<canvas bind:this={canvas} id="vCanvas" class="v-canvas" aria-hidden="true"></canvas>
	<span class="v-icon" aria-hidden="true"></span>
	<span id="vState" class="v-state" aria-live="polite">{view ? stateLabel(view) : ""}</span>
	<span id="vHint" class="v-hint">{view ? hint(view) : ""}</span>
</button>
