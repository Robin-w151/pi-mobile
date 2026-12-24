<!-- The bottom sheet, open or not (docs/ui.md, "Components"). The page has one; the store says what it shows. -->
<script lang="ts">
	import { untrack } from "svelte";
	import Icon from "../icon/Icon.svelte";
	import { type DrawnSheet, getSheetStore } from "./sheet.svelte.ts";

	const sheets = getSheetStore();
	let panel: HTMLElement;

	const current = $derived(sheets.current);

	// After the content was drawn, and still inside `open` (see sheet.svelte.ts).
	$effect(() => {
		if (current) untrack(() => start(current));
	});

	/** A sheet starts at its top, with the focus on its first control or its title (`SheetOptions`). */
	function start({ options }: DrawnSheet) {
		panel.scrollTop = 0;
		const find = (selector: string) => panel.querySelector<HTMLElement>(selector);
		const first =
			options.unprompted || options.focusTitle
				? find("#sheetTitle")
				: (options.focusSel && find(options.focusSel)) || find(".row, .btn, input, button:not(.sheet-close)") || find("button");
		first?.focus({ preventScroll: true });
	}

	// On the window, so whatever is open over the sheet or in it can take the key first (`preventDefault`).
	function onkeydown(e: KeyboardEvent) {
		if (e.key !== "Escape" || e.defaultPrevented || !current) return;
		// A popover in the sheet goes first. (The browser would close it too, but only after this.)
		const pop = panel.querySelector<HTMLElement>("[popover][data-open]");
		if (!pop) return sheets.close();
		e.preventDefault();
		pop.hidePopover();
	}
</script>

<svelte:window {onkeydown} />

<div id="sheet" class="sheet" hidden={!current}>
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (Escape and × do the same) -->
	<div class="sheet-backdrop" onclick={sheets.close}></div>
	<div bind:this={panel} class={["sheet-panel", current?.options.cls]} role="dialog" aria-modal="true" aria-labelledby={current?.title ? "sheetTitle" : undefined}>
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<div class="sheet-grip" aria-hidden="true" onclick={sheets.close}></div>
		<div id="sheetBody">
			<!-- Not {#key}: there the content's `sheet` would become the next sheet once this one is replaced, and a
			     request that ends late would close that one. In a keyed list each content keeps its own. -->
			{#each current ? [current] : [] as sheet (sheet)}
				{#if sheet.title}
					<div class="sheet-head">
						<div class="grow">
							<h2 id="sheetTitle" tabindex="-1">{sheet.title}</h2>
							{#if sheet.subtitle}<div class="subtitle">{sheet.subtitle}</div>{/if}
						</div>
						<button class="sheet-close" aria-label="Close" onclick={sheets.close}><Icon name="x" /></button>
					</div>
				{/if}
				<sheet.content {...sheet.props} {sheet} />
			{/each}
		</div>
	</div>
</div>
