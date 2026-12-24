<!-- The mic: hold it to talk, or tap to start and stop. Drafts and dictations both begin here. -->
<script lang="ts">
	import { getComposerStore } from "../../composer/composer.svelte.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import { getDictationStore } from "./dictation.svelte.ts";

	const composer = getComposerStore();
	const dictation = getDictationStore();

	function onpointerdown(e: PointerEvent & { currentTarget: HTMLButtonElement }) {
		if (e.button !== 0) return;
		e.preventDefault();
		e.currentTarget.setPointerCapture?.(e.pointerId);
		dictation.press();
	}
	function onclick(e: MouseEvent) {
		// Pointers are handled above; a click from the keyboard has no detail.
		if (e.detail === 0) dictation.toggle();
	}
</script>

<button
	id="micBtn"
	class={["icon-btn mic", { rec: dictation.recording }]}
	aria-label={dictation.recording ? "Finish dictation" : "Dictate: hold to talk, or tap to start and stop"}
	aria-pressed={dictation.recording}
	title="Speak instead of typing: hold to talk, or tap to start and stop"
	disabled={composer.sending}
	{onpointerdown}
	onpointerup={dictation.lift}
	onpointercancel={dictation.lift}
	oncontextmenu={(e) => e.preventDefault()}
	{onclick}><Icon name="mic" /></button
>
