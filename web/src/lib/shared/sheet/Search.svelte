<!-- The search field over a long list, and what it found, for screen readers: the list changes without moving the focus. -->
<script lang="ts">
	import Icon from "../icon/Icon.svelte";

	interface Props {
		/** What is searched here: the field's words while it is empty, and its name. */
		label: string;
		/** The id of the list. */
		list: string;
		typed: string;
		/** What the search found, e.g. "3 files"; empty without one. */
		found: string;
		hidden: boolean;
		onsearch: (words: string) => void;
	}
	const { label, list, typed, found, hidden, onsearch }: Props = $props();

	let input: HTMLInputElement;

	export function focus(): void {
		input.focus({ preventScroll: true });
	}
	// Escape with words in the field clears them; only an empty field lets it close the sheet.
	function onkeydown(e: KeyboardEvent): void {
		if (e.key !== "Escape" || !input.value) return;
		e.preventDefault();
		onsearch("");
	}
</script>

<label class="sheet-search" {hidden}>
	<Icon name="search" />
	<input
		bind:this={input}
		type="search"
		placeholder={label}
		aria-label={label}
		aria-controls={list}
		autocomplete="off"
		spellcheck="false"
		enterkeyhint="search"
		value={typed}
		oninput={() => onsearch(input.value)}
		{onkeydown}
	/>
</label>
<p class="sr-only" role="status">{found}</p>
