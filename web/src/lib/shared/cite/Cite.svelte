<!--
	Cite: a button beside the text you selected in `area`, to quote it in your message. The phone's own menu (Copy, Look Up)
	stays; a page can't add to it, so the button goes below the selection, where that menu usually isn't.
	The chat has one (transcript/CiteTranscript.svelte), and so has an open document (documents/CiteDocument.svelte). Each
	shows only for text in its own area, so there is never more than one button.
-->
<script lang="ts">
	import { flushSync, untrack } from "svelte";
	import Icon from "../icon/Icon.svelte";
	import { clean } from "./cite.ts";
	import { citePosition, inView } from "./position.ts";
	import { edgeOf, selectedIn } from "./selection.ts";

	interface Props {
		id?: string;
		/** What scrolls the text. The button stays inside it. */
		area: () => HTMLElement;
		/** There is a message to quote in, and nothing over the text. */
		usable: boolean;
		/** What the area shows: once it is something else, the button goes with the text it was for. */
		shows: unknown;
		/** Calls `listener` whenever the text may have moved: by scrolling, new content, another size. Returns how to stop. */
		follow: (listener: () => void) => () => void;
		/** What may lie over the area's top edge. The button stays below it while it shows. */
		cover?: () => HTMLElement | null;
		/** What else floats over the area. The button goes to its left. */
		beside?: () => readonly (HTMLElement | null)[];
		/** You chose it: quote `text`. Still in the tap, so a field can be focused. */
		oncite: (text: string) => void;
	}
	const { id, area, usable, shows, follow, cover, beside, oncite }: Props = $props();

	let pill: HTMLButtonElement;
	let shown = $state(false);
	let at = $state.raw<{ x: number; y: number } | null>(null);

	// Read once for each change of the selection; a frame only measures its two ends.
	let text = "";
	let ends: { first: Range; last: Range } | null = null;
	let changed = true;
	/** A press on the button may clear the selection before its click, so meanwhile the button stays. */
	let held = false;
	let waiting = 0;

	const boxOf = (node: HTMLElement | null | undefined) => (node && !node.hidden ? node.getBoundingClientRect() : undefined);

	/** Shows, moves or hides the button for the selection now: once a frame. */
	function place() {
		if (!shown && getSelection()?.isCollapsed !== false) return; // nothing selected, nothing shown: no layout reads
		cancelAnimationFrame(waiting);
		waiting = requestAnimationFrame(() => {
			if (held) return;
			const scroller = area();
			const range = usable ? selectedIn(scroller) : null;
			if (range && changed) {
				changed = false;
				text = clean(range.toString());
				ends = { first: edgeOf(range, true), last: edgeOf(range, false) };
			}
			if (!range || !ends || !text.trim()) return void (shown = false);
			const [first, last, view] = [ends.first, ends.last, scroller].map((n) => n.getBoundingClientRect());
			if (!first.height || !last.height || !inView({ first, last, view })) return void (shown = false);
			if (!shown) {
				shown = true;
				flushSync(); // so it has a size
			}
			const { x, y } = citePosition({
				first,
				last,
				view,
				pill: { width: pill.offsetWidth, height: pill.offsetHeight },
				// Clear of the selection's end handle: iOS's knob, and Android's taller teardrop under a touch.
				gap: matchMedia("(pointer: coarse)").matches ? 28 : 14,
				cover: boxOf(cover?.()),
				beside: (beside?.() ?? []).map(boxOf).filter((b) => b !== undefined),
			});
			// Its place is in the window, or in the frame it goes with (.doc-read).
			const frame = pill.offsetParent?.getBoundingClientRect();
			at = { x: x - (frame?.left ?? 0), y: y - (frame?.top ?? 0) };
		});
	}
	function hide() {
		cancelAnimationFrame(waiting);
		held = false;
		shown = false;
	}

	$effect(() => follow(place));
	// It gives way to what comes over the text, and comes back for a selection that is still there.
	$effect(() => {
		void usable;
		untrack(place);
	});
	$effect(() => {
		void shows;
		untrack(hide);
	});
	// A document closes with its button.
	$effect(() => hide);

	function onselectionchange() {
		changed = true;
		place();
	}
	// A mouse press would take the selection away, and focus the button.
	function onpointerdown(e: PointerEvent) {
		held = true;
		if (e.pointerType === "mouse") e.preventDefault();
	}
	function release() {
		held = false;
		place();
	}
	/** A press that ends anywhere else (dragged off the button) gives the button back to the selection. */
	function onpointerup() {
		if (held) setTimeout(() => held && release(), 300);
	}
	function onclick() {
		hide();
		if (text && usable) oncite(text);
	}
</script>

<svelte:document {onselectionchange} />
<svelte:window onresize={place} {onpointerup} />

<button
	bind:this={pill}
	{id}
	class="cite-btn"
	type="button"
	hidden={!shown}
	aria-label="Cite: quote the selected text in your message"
	style:left={at && `${at.x}px`}
	style:top={at && `${at.y}px`}
	{onpointerdown}
	onpointercancel={release}
	{onclick}><Icon name="quote" class="md" />Cite</button
>
