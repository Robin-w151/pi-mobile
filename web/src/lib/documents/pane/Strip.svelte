<!-- The open documents as tabs. The arrow keys change the document at once, so Tab stops here only once. -->
<script lang="ts">
	import { getDocumentsStore } from "../documents.svelte.ts";
	import type { Reader } from "../reader.svelte.ts";
	import { labels, moveTo } from "../tabs.ts";

	const documents = getDocumentsStore();
	const tabs = $derived.by(() => {
		const says = labels(documents.tabs);
		return documents.tabs.map((reader, i) => ({ reader, ...says[i], here: reader === documents.current }));
	});

	let strip: HTMLElement;

	/** Scrolls the document on screen into view. Not with scrollIntoView, which may scroll what is around it too. */
	function reveal() {
		const tab = strip.querySelector("[aria-selected=true]")?.getBoundingClientRect();
		if (!tab) return;
		const { left, right } = strip.getBoundingClientRect();
		if (tab.left < left) strip.scrollLeft += tab.left - left;
		else if (tab.right > right) strip.scrollLeft += tab.right - right;
	}
	$effect(() => {
		void tabs;
		reveal();
	});
	function whenResized(node: HTMLElement) {
		const sizes = new ResizeObserver(reveal);
		sizes.observe(node);
		return () => sizes.disconnect();
	}

	function onkeydown(e: KeyboardEvent, reader: Reader) {
		if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return; // Alt ← is the browser's Back
		const to = moveTo(e.key, documents.tabs.indexOf(reader), documents.tabs.length);
		if (to !== undefined) documents.show(documents.tabs[to]);
		else if (e.key === "Delete") documents.close(reader);
		else return;
		e.preventDefault();
	}
	/** A middle click closes. Pressing it would start the browser's own scrolling, where the strip scrolls. */
	const isMiddle = (e: MouseEvent) => e.button === 1;
	function onauxclick(e: MouseEvent, reader: Reader) {
		if (isMiddle(e)) documents.close(reader);
	}
	const onmousedown = (e: MouseEvent) => isMiddle(e) && e.preventDefault();
	/** A mouse's wheel turns only up and down. */
	function onwheel(e: WheelEvent) {
		if (!e.deltaX) strip.scrollLeft += e.deltaY;
	}
</script>

<div bind:this={strip} class="doc-tabs" role="tablist" aria-label="Open documents" {onwheel} {@attach whenResized}>
	{#each tabs as { reader, name, folder, here } (reader)}
		<!-- What names the text below and gets the focus is the tab on screen, so only that one has the id. -->
		<button
			id={here ? "docTab" : undefined}
			class="doc-tab"
			role="tab"
			aria-selected={here}
			aria-controls={here ? "docPanel" : undefined}
			tabindex={here ? 0 : -1}
			title={reader.path}
			onclick={() => documents.show(reader)}
			onauxclick={(e) => onauxclick(e, reader)}
			{onmousedown}
			onkeydown={(e) => onkeydown(e, reader)}
		>
			<span><span class="name">{name}</span>{#if folder}<span class="folder">&nbsp;· {folder}</span>{/if}</span>
		</button>
	{/each}
</div>
