<!--
	One image, or a diagram, over the whole screen. Tap the picture to see it at full size (scroll to pan), tap again to fit, tap
	outside to close. Swipe sideways for the next image, down to close; the picture follows the finger.
-->
<script lang="ts">
	import { onMount } from "svelte";
	import { copyText } from "../../shared/clipboard.ts";
	import { draw, drawn, onTheme } from "../../shared/diagrams/diagrams.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import { getToastsStore } from "../../shared/toasts/toasts.svelte.ts";
	import { getImagesStore, type Viewing } from "./images.svelte.ts";

	const { viewing }: { viewing: Viewing } = $props();
	// What it opened with: for others it opens afresh.
	// svelte-ignore state_referenced_locally
	const { load, count, diagram } = viewing;

	const images = getImagesStore();
	const toasts = getToastsStore();
	const name = diagram ? diagram.title || "Diagram" : "Image";
	let viewer: HTMLElement;
	let closeButton: HTMLElement;

	// svelte-ignore state_referenced_locally
	let index = $state(viewing.index);
	let src = $state.raw<string>();
	let note = $state("");
	let zoomed = $state(false);
	/** The finger on the picture: where it started, and how far it moved. */
	let touch = $state.raw<{ x: number; y: number; dx: number; dy: number } | null>(null);
	/** How far the picture is off its place. */
	const pull = $derived.by(() => {
		if (!touch) return { x: 0, y: 0 };
		const sideways = Math.abs(touch.dx) > Math.abs(touch.dy);
		return { x: sideways && count > 1 ? touch.dx : 0, y: sideways ? 0 : Math.max(0, touch.dy) };
	});

	onMount(() => {
		void show(index);
		closeButton.focus({ preventScroll: true });
		return diagram && onTheme(() => void redraw(diagram.code));
	});

	/** In the theme of now; the old drawing shows until then. */
	async function redraw(code: string) {
		const now = drawn(code) ?? (await draw(code));
		if (now && now === drawn(code)) src = now.src;
	}

	async function show(i: number) {
		const want = (index = (i + count) % count);
		zoomed = false;
		src = undefined;
		note = "Loading image…";
		try {
			const loaded = await load(want);
			if (want === index) src = loaded;
		} catch (e: any) {
			if (want === index) note = `Couldn't load the image: ${e.message}`;
		}
	}
	const step = (d: number) => count > 1 && void show(index + d);

	function onkeydown(e: KeyboardEvent) {
		if (e.key === "Escape") {
			e.preventDefault(); // a sheet under it stays
			images.close();
		} else if (e.key === "ArrowLeft") step(-1);
		else if (e.key === "ArrowRight") step(1);
		else if (e.key === "Tab") {
			const f = [...viewer.querySelectorAll("button")];
			const i = f.indexOf(document.activeElement as HTMLButtonElement);
			e.preventDefault();
			f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length]?.focus();
		}
	}

	function ontouchstart(e: TouchEvent) {
		touch = e.touches.length === 1 && !zoomed ? { x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, dy: 0 } : null;
	}
	function ontouchmove(e: TouchEvent) {
		if (touch && e.touches.length === 1) touch = { ...touch, dx: e.touches[0].clientX - touch.x, dy: e.touches[0].clientY - touch.y };
	}
	function release() {
		if (!touch) return;
		const { dx, dy } = touch;
		touch = null;
		if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) && count > 1) void show(index + (dx < 0 ? 1 : -1));
		else if (dy > 90 && dy > Math.abs(dx)) images.close();
	}
	/** Runs `what` for a tap that isn't also one on the picture's surroundings. */
	const only = (what: () => void) => (e: MouseEvent) => {
		e.stopPropagation();
		what();
	};
</script>

<svelte:document {onkeydown} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus (Escape and × close it too) -->
<div
	bind:this={viewer}
	class={["viewer", { zoomed }]}
	role="dialog"
	aria-modal="true"
	aria-label={count === 1 ? name : `Image ${index + 1} of ${count}`}
	style:--pull={Math.min(1, pull.y / 300)}
	onclick={() => !zoomed && images.close()}
	{ontouchstart}
	{ontouchmove}
	ontouchend={release}
	ontouchcancel={release}
>
	<div class="viewer-stage">
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
		<img {src} alt="" hidden={!src} class={{ dragging: touch }} style:transform={pull.x || pull.y ? `translate(${pull.x}px, ${pull.y}px)` : undefined} onclick={only(() => (zoomed = !zoomed))} />
		<p class="viewer-note" hidden={!!src}>{note}</p>
	</div>
	{#if diagram}<div class="sr-only">{diagram.description} {diagram.code}</div>{/if}
	<button bind:this={closeButton} class="viewer-btn close" type="button" aria-label="Close" onclick={only(images.close)}><Icon name="x" /></button>
	{#if diagram && navigator.clipboard}<button class="viewer-btn copy" type="button" aria-label="Copy the diagram's code" onclick={only(() => void copyText(diagram.code, toasts))}><Icon name="copy" /></button>{/if}
	{#if count > 1}
		<div class="viewer-count" aria-hidden="true">{index + 1} of {count}</div>
		<button class="viewer-btn prev" type="button" aria-label="Previous image" onclick={only(() => step(-1))}><Icon name="chev-right" /></button>
		<button class="viewer-btn next" type="button" aria-label="Next image" onclick={only(() => step(1))}><Icon name="chev-right" /></button>
	{/if}
</div>
