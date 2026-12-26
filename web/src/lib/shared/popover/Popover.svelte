<!--
	A button, and the rows it opens above itself, over what is there. It is the browser's own popover; a browser without
	popovers (iOS before 17, which isn't supported) shows neither.
-->
<script lang="ts">
	import { flushSync, type Snippet } from "svelte";
	import type { AriaRole } from "svelte/elements";

	interface Props {
		/** The list's id, and what it is called. */
		id: string;
		label: string;
		/** What a screen reader calls the button, when it has no words. */
		buttonLabel?: string;
		/** The button's classes, besides `pill`. */
		buttonCls?: string;
		cls?: string;
		/** What the list is to a screen reader. */
		role?: AriaRole;
		hidden?: boolean;
		/** The list ends where its button ends, instead of starting where it starts. */
		end?: boolean;
		/** Right before it shows: the time to fill it. */
		onopen?: () => void;
		button: Snippet;
		children: Snippet;
	}
	const { id, label, buttonLabel, buttonCls, cls, role = "group", hidden = false, end = false, onopen, button: words, children }: Props = $props();

	const HAS_POPOVERS = "popover" in HTMLElement.prototype;

	let button = $state.raw<HTMLButtonElement>()!;
	let list = $state.raw<HTMLElement>()!;
	let open = $state(false);
	/** The button's corner, from which the list grows: how far it is from the screen's left (or right) and top. */
	let corner = $state.raw({ x: 0, y: 0 });

	export function close(): void {
		if (open) list.hidePopover();
	}

	/** By its button, a tap outside, Escape or a choice. */
	function onbeforetoggle(e: ToggleEvent) {
		open = e.newState === "open";
		if (!open) return;
		onopen?.();
		const { left, right, top: y } = button.getBoundingClientRect();
		corner = { x: end ? document.documentElement.clientWidth - right : left, y };
		flushSync(); // it shows right after this
	}
	/** The focus goes to where you are in the list, else to its start. */
	function ontoggle(e: ToggleEvent) {
		if (e.newState !== "open" || !open) return;
		const at = (list.querySelector("[aria-current]") ?? list.firstElementChild) as HTMLElement | null;
		if (!at) return;
		list.scrollTop = at.offsetTop - (list.clientHeight - at.offsetHeight) / 2;
		at.focus({ preventScroll: true });
	}
	/** iOS before 18.3 has popovers but doesn't close them on a tap outside. The button toggles by itself. */
	function onpointerdowncapture({ target }: PointerEvent) {
		if (open && !list.contains(target as Node) && !button.contains(target as Node)) close();
	}
</script>

<!-- It is placed once: turning the phone closes it. -->
<svelte:window onresize={close} {onpointerdowncapture} />

{#if HAS_POPOVERS}
	<button bind:this={button} class={["pill", buttonCls]} popovertarget={id} aria-label={buttonLabel} aria-expanded={open} {hidden}>{@render words()}</button>
	<div
		bind:this={list}
		{id}
		class={["popover", { end }, cls]}
		popover="auto"
		{role}
		aria-label={label}
		data-open={open ? "" : undefined}
		style:--x="{corner.x}px"
		style:--y="{corner.y}px"
		{onbeforetoggle}
		{ontoggle}
	>
		{@render children()}
	</div>
{/if}
