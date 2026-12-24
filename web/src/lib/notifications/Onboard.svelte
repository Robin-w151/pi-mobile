<!-- The one-time offer to turn on notifications, or the step that makes them possible. -->
<script lang="ts">
	import { old } from "../../legacy/old.ts";
	import { getSessionsStore } from "../sessions/sessions.svelte.ts";
	import Icon from "../shared/icon/Icon.svelte";
	import { getToastsStore } from "../shared/toasts/toasts.svelte.ts";
	import { getNotificationsStore, Offer } from "./notifications.svelte.ts";

	const toasts = getToastsStore();
	const sessions = getSessionsStore();
	const notifications = getNotificationsStore();

	const homescreen = $derived(notifications.offer === Offer.HomeScreen);

	function yes(): void {
		const web = !homescreen;
		notifications.answerOffer();
		if (web) old("setPush", true);
		else toasts.show("In Safari tap Share → Add to Home Screen, open pi from there, then turn notifications on.");
	}
</script>

<!-- A session that needs you comes first (.deferred). -->
<div id="onboard" class={["onboard", { deferred: sessions.elsewhere.length > 0 }]} hidden={!notifications.offer}>
	<button id="onboardYes" class="onboard-main" onclick={yes}>
		<span class="onboard-icon"><Icon name="bell" /></span>
		<span class="onboard-text">
			{#if homescreen}<b>Get notified on this iPhone</b><span>Add pi to your Home Screen first</span>{:else}<b>Turn on notifications</b><span>When pi finishes or needs you</span>{/if}
		</span>
	</button>
	<button id="onboardNo" class="icon-btn small" aria-label="Not now" onclick={notifications.answerOffer}><Icon name="x" /></button>
</div>
