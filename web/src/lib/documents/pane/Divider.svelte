<!--
	The line between the chat and the document, which can be moved. While you drag it only the line moves, and the two are
	laid out once, when you let go: wrapping a long chat anew takes too long to do it for every frame.
	A mouse grabs it at its right, clear of the chat's scroll bar; a finger only at its grip, so it can't happen by accident.
-->
<script lang="ts">
	import { getDocumentsStore } from "../documents.svelte.ts";
	import { fit, limits } from "./width.ts";

	/** How far an arrow key moves it. */
	const STEP = 24;

	const documents = getDocumentsStore();

	/** While it is dragged: how wide the document would be, and how far from the line it was grabbed. */
	let wanted = $state<number | null>(null);
	let grabbed = 0;
	let pointer: number | null = null;

	const width = $derived(wanted === null ? documents.width : fit(wanted, documents.room));
	/** For screen readers its position is the chat's share of the window: it grows to the right, as with a slider. */
	const share = (width: number) => Math.round((1 - width / documents.room) * 100);
	const ends = $derived(limits(documents.room));

	function onpointerdown(e: PointerEvent) {
		const onGrip = (e.target as Element).closest(".grip");
		if (pointer !== null || e.button !== 0 || (e.pointerType === "touch" && !onGrip)) return;
		// No text gets selected, and the focus stays where you write.
		e.preventDefault();
		pointer = e.pointerId;
		grabbed = documents.room - documents.width - e.clientX;
		(e.currentTarget as Element).setPointerCapture(pointer);
	}
	function onpointermove(e: PointerEvent) {
		if (e.pointerId !== pointer) return;
		const to = documents.room - e.clientX - grabbed;
		if (wanted !== null || to !== documents.width) wanted = to;
	}
	/** You let go, or the browser took the pointer away: the line stays where it is. */
	function onlostpointercapture(e: PointerEvent) {
		if (e.pointerId !== pointer) return;
		pointer = null;
		if (wanted === null) return;
		const to = width;
		wanted = null;
		documents.resize(to);
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return; // Alt ← is the browser's Back
		if (e.key === "ArrowLeft") documents.resize(documents.width + STEP);
		else if (e.key === "ArrowRight") documents.resize(documents.width - STEP);
		else if (e.key === "Home") documents.resize(ends.max);
		else if (e.key === "End") documents.resize(ends.min);
		else if (e.key === "Enter") documents.halve();
		else return;
		e.preventDefault();
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (a separator that can be focused is a control) -->
<div
	id="docDivider"
	class={["doc-divider", { dragged: wanted !== null }]}
	role="separator"
	tabindex="0"
	aria-orientation="vertical"
	aria-label="Divider between chat and document"
	aria-valuenow={share(width)}
	aria-valuemin={share(ends.max)}
	aria-valuemax={share(ends.min)}
	aria-valuetext="Chat {share(width)} %, document {100 - share(width)} %"
	style:translate={wanted === null ? undefined : `${documents.width - width}px`}
	{onpointerdown}
	{onpointermove}
	{onlostpointercapture}
	ondblclick={documents.halve}
	{onkeydown}
>
	<span class="grip"></span>
</div>
