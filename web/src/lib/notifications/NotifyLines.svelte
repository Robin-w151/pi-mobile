<!-- Per computer: will it notify this phone, and if not, why. -->
<script lang="ts">
	import { getConnectionStore } from "../connection/connection.svelte.ts";
	import { MachineState } from "../connection/fleet.ts";
	import { getNotificationsStore } from "./notifications.svelte.ts";

	const connection = getConnectionStore();
	const notifications = getNotificationsStore();

	function why(id: string, online: boolean): string {
		return online ? notifications.notifyWhy.get(id) || "it doesn't have this phone's subscription yet" : "it isn't reachable right now";
	}
</script>

{#each connection.machines as m (m.id)}
	{const name = $derived(m.name || "Your computer")}
	<p class="note notify-line">
		{#if !notifications.push.on}{name} won't notify this phone: notifications are off.
		{:else if notifications.notifyOn.get(m.id)}{name} notifies this phone.
		{:else}{name} won't notify this phone: {why(m.id, m.state === MachineState.Online)}.{/if}
	</p>
{/each}
