<!--
	Contents: a button, and over the text the document's headings, with the section being read marked. A tap goes there. It
	is the browser's own popover; a browser without popovers has no Contents.
-->
<script lang="ts">
	import { flushSync } from "svelte";
	import Icon from "../shared/icon/Icon.svelte";
	import { depths } from "../shared/markdown/md.ts";
	import Row from "../shared/sheet/Row.svelte";

	interface Props {
		/** The document. */
		text: string | undefined;
		/** What it is drawn in, and scrolls. */
		body: () => HTMLElement;
		/** How much of its top something lies over, in pixels. */
		cover: () => number;
	}
	const { text, body, cover }: Props = $props();

	const HAS_POPOVERS = "popover" in HTMLElement.prototype;

	let button: HTMLButtonElement;
	let list: HTMLElement;
	/** Whether there is something to choose from. */
	let useful = $state(false);
	let open = $state(false);
	/** The button's corner, from which the list grows. */
	let corner = $state.raw({ x: 0, y: 0 });
	let entries = $state.raw<readonly { heading: HTMLElement; words: string; depth: number; here: boolean }[]>([]);
	/** The heading last chosen, and where that scrolled to. */
	let chosen: { heading: HTMLElement; top: number } | null = null;

	// Another text has other headings.
	$effect(() => {
		void text;
		close();
		useful = HAS_POPOVERS && headings().length > 1;
	});

	/** The document's own headings, not ones inside a quote or a list. */
	const headings = () => [...body().querySelectorAll<HTMLElement>(":scope > .md > :is(h1, h2, h3, h4, h5, h6)")].filter((h) => h.textContent!.trim());
	/** A heading's words on one line: a line break in it is a space. */
	function wordsOf(heading: HTMLElement): string {
		const copy = heading.cloneNode(true) as HTMLElement;
		for (const br of copy.querySelectorAll("br")) br.replaceWith(" ");
		return copy.textContent!;
	}
	/** Where a chosen heading lands: at the text's top, clear of what lies over it. */
	const landing = () => (cover() ? cover() + 10 : 14);

	function close() {
		if (open) list.hidePopover();
	}
	function goTo(heading: HTMLElement) {
		close();
		const text = body();
		text.scrollTop += heading.getBoundingClientRect().top - text.getBoundingClientRect().top - landing();
		chosen = { heading, top: text.scrollTop };
		heading.tabIndex = -1;
		heading.focus({ preventScroll: true });
	}
	function fill() {
		const all = headings();
		const text = body();
		// A short last section can't reach the top: until you scroll, you are where you chose to go.
		const line = text.getBoundingClientRect().top + landing() + 2;
		const here = chosen?.heading.isConnected && chosen.top === text.scrollTop ? chosen.heading : all.findLast((h) => h.getBoundingClientRect().top <= line);
		const depth = depths(all.map((h) => Number(h.tagName[1])));
		entries = all.map((heading, i) => ({ heading, words: wordsOf(heading), depth: Math.min(depth[i], 4), here: heading === here }));
		const { left: x, top: y } = button.getBoundingClientRect();
		corner = { x, y };
	}

	/** By its button, a tap outside, Escape or a choice. */
	function onbeforetoggle(e: ToggleEvent) {
		open = e.newState === "open";
		if (!open) return;
		fill();
		flushSync(); // it shows right after this
	}
	function ontoggle(e: ToggleEvent) {
		if (e.newState !== "open" || !open) return;
		const at = (list.querySelector("[aria-current]") ?? list.firstElementChild) as HTMLElement | null;
		if (!at) return;
		list.scrollTop = at.offsetTop - (list.clientHeight - at.offsetHeight) / 2;
		at.focus({ preventScroll: true });
	}
	/** iOS before 18.3 has popovers but doesn't close them on a tap outside. The button toggles by itself. */
	function onpointerdowncapture({ target }: PointerEvent) {
		if (!list.contains(target as Node) && !button.contains(target as Node)) close();
	}
</script>

<!-- It is placed once: turning the phone closes it. -->
<svelte:window onresize={close} {onpointerdowncapture} />

<button bind:this={button} class="pill" popovertarget="docContents" aria-expanded={open} hidden={!useful}><Icon name="list" class="sm" />Contents</button>
<nav
	bind:this={list}
	id="docContents"
	class="doc-toc"
	popover="auto"
	aria-label="Contents"
	data-open={open ? "" : undefined}
	style:--x="{corner.x}px"
	style:--y="{corner.y}px"
	{onbeforetoggle}
	{ontoggle}
>
	{#each entries as { heading, words, depth, here } (heading)}
		<Row title={words} cls={here ? "plain current" : "plain"} style="--depth: {depth}" aria-current={here ? "location" : undefined} onclick={() => goTo(heading)}>
			{#snippet trail()}<Icon name="check" class="check" />{/snippet}
		</Row>
	{/each}
</nav>
