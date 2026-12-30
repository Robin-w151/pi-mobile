<!-- A computer doesn't accept this phone. That can also be a wrong clock, so the pairing stays until you say otherwise. -->
<script lang="ts">
	import { removeComputer } from "../computers/remove.ts";
	import { getOffersStore } from "../computers/offers/offers.svelte.ts";
	import { getNotificationsStore } from "../notifications/notifications.svelte.ts";
	import { getSessionsStore } from "../sessions/sessions.svelte.ts";
	import Icon from "../shared/icon/Icon.svelte";
	import { getToastsStore } from "../shared/toasts/toasts.svelte.ts";
	import { getTranscriptStore } from "../transcript/transcript.svelte.ts";
	import { getConnectionStore } from "./connection.svelte.ts";

	const toasts = getToastsStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const transcript = getTranscriptStore();
	const notifications = getNotificationsStore();
	const offers = getOffersStore();

	function unpair(id: string, name: string) {
		if (!confirm(`Unpair ${name}? To use it here again, you need a new code from /remote pair.`)) return;
		void removeComputer({ toasts, connection, sessions, transcript, notifications, offers }, id, "You unpaired this device");
	}
</script>

{#each connection.refused as m (m.id)}
	{@const name = m.name || "Your computer"}
	<div class="refused" role="alert">
		<Icon name="alert" />
		<div class="refused-text"><b>{name} refused this phone</b><span>It may have removed this phone, or the clock on one of them is wrong.</span></div>
		<div class="refused-actions">
			<button class="pill danger" aria-label="Unpair {name}" onclick={() => unpair(m.id, name)}>Unpair</button>
			<button class="pill primary" aria-label="Try again to connect to {name}" onclick={() => connection.retry(m.id)}>Try again</button>
		</div>
	</div>
{/each}
