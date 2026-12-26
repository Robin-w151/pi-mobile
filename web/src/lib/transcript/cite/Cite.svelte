<!--
	Cite: a button beside the text you selected in the transcript. It quotes that at the end of your message. The phone's own
	menu (Copy, Look Up) stays; a page can't add to it, so the button goes below the selection, where that menu usually isn't.
-->
<script lang="ts">
	import { flushSync, untrack } from "svelte";
	import { getComposerStore } from "../../composer/composer.svelte.ts";
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import { getSessionsStore } from "../../sessions/sessions.svelte.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import { getSheetStore } from "../../shared/sheet/sheet.svelte.ts";
	import { getTranscriptStore } from "../transcript.svelte.ts";
	import { clean } from "./cite.ts";
	import { citePosition, inView } from "./position.ts";
	import { edgeOf, selectedIn } from "./selection.ts";

	const sheets = getSheetStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const transcript = getTranscriptStore();
	const composer = getComposerStore();

	let pill: HTMLButtonElement;
	let shown = $state(false);
	let at = $state.raw<{ x: number; y: number } | null>(null);
	/** There is a message to quote in, and nothing over it. */
	const usable = $derived(!!transcript.view && !!connection.device && !!sessions.session && !sheets.current);

	// Read once for each change of the selection; a frame only measures its two ends.
	let text = "";
	let ends: { first: Range; last: Range } | null = null;
	let changed = true;
	/** A press on the button may clear the selection before its click, so meanwhile the button stays. */
	let held = false;
	let frame = 0;

	const boxOf = (id: string) => {
		const node = document.getElementById(id);
		return node && !node.hidden ? node.getBoundingClientRect() : undefined;
	};

	/** Shows, moves or hides the button for the selection now: once a frame. */
	function place() {
		if (!shown && getSelection()?.isCollapsed !== false) return; // nothing selected, nothing shown: no layout reads
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(() => {
			if (held) return;
			const scroller = document.getElementById("scroller")!;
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
			at = citePosition({
				first,
				last,
				view,
				screen: window.innerWidth,
				pill: { width: pill.offsetWidth, height: pill.offsetHeight },
				// Clear of the selection's end handle: iOS's knob, and Android's taller teardrop under a touch.
				gap: matchMedia("(pointer: coarse)").matches ? 28 : 14,
				chip: boxOf("banner"),
				arrows: ["jumpBtn", "prevBtn"].map(boxOf).filter((b) => b !== undefined),
			});
		});
	}
	function hide() {
		cancelAnimationFrame(frame);
		held = false;
		shown = false;
	}

	// What it is on may have moved: by scrolling, new content, another size.
	$effect(() => transcript.scroll.listen(place));
	// It gives way to a sheet, and comes back for a selection that is still there.
	$effect(() => {
		void usable;
		untrack(place);
	});
	// A reload takes it away with the text it was for.
	$effect(() => {
		void transcript.view;
		untrack(hide);
	});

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
		if (text) composer.cite(text);
	}
</script>

<svelte:document {onselectionchange} />
<svelte:window onresize={place} {onpointerup} />

<button
	bind:this={pill}
	id="citeBtn"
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
