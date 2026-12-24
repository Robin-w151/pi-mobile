<!-- A computer another of yours offers: Add is the consent, so it names the computer, its address and who asked. -->
<script lang="ts">
	import type { OpenSheet } from "../../shared/sheet/sheet.svelte.ts";
	import { getOffersStore, type Offer } from "./offers.svelte.ts";

	const { offer, sheet }: { offer: Offer; sheet: OpenSheet } = $props();

	const offers = getOffersStore();

	const open = $derived(offers.isOpen(offer));
	const host = $derived.by(() => {
		try {
			return new URL(offer.origin).host;
		} catch {
			return offer.origin;
		}
	});
</script>

<p class="note">Its pi sessions join your list, next to the others.{#if offer.from}{" "}You asked for this on {offer.from}.{/if}</p>
<div class="linkbox">{host}</div>
<p class="note sheet-gone" role="status" hidden={open}>{offer.machine.name} was removed meanwhile, so it can't be added.</p>
<button class="btn primary" disabled={!open} onclick={() => offers.add(offer)}>Add</button>
<button class="btn" onclick={() => (open ? offers.decline(offer) : sheet.close())}>{open ? "Not now" : "Close"}</button>
