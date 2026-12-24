<!-- The two buttons that float over the transcript: up to your previous message, down to the end. -->
<script lang="ts">
	import { type Snippet, tick, untrack } from "svelte";
	import Icon from "../../shared/icon/Icon.svelte";
	import { getTranscriptStore } from "../transcript.svelte.ts";

	/** `children`: what comes between them in the page. */
	const { children }: { children?: Snippet } = $props();

	const { scroll } = getTranscriptStore();
	let up: HTMLElement;
	let down: HTMLElement;

	// An arrow that hides itself while focused (the oldest message reached, the end reached) would drop the focus to the
	// page: it goes to the other one, else, for keyboard use, to the message field.
	$effect.pre(() => {
		const { hasPrevious, awayFromEnd } = scroll;
		untrack(() => {
			const focused = document.activeElement;
			if (!focused || !((focused === up && !hasPrevious) || (focused === down && !awayFromEnd))) return;
			const other = focused === down ? up : down;
			const keyboard = focused.matches(":focus-visible");
			void tick().then(() => {
				if (!other.hidden) other.focus({ preventScroll: true });
				else if (keyboard) document.querySelector<HTMLElement>("#composer:not([hidden]) #input")?.focus({ preventScroll: true });
			});
		});
	});
</script>

<button bind:this={up} id="prevBtn" class="jump prev" hidden={!scroll.hasPrevious} aria-label="Go to your previous message" onclick={scroll.toPrevious}><Icon name="arrow-up" /></button>
{@render children?.()}
<button bind:this={down} id="jumpBtn" class="jump" hidden={!scroll.awayFromEnd} aria-label="Go to the end" onclick={scroll.toEnd}><Icon name="arrow-down" /></button>
