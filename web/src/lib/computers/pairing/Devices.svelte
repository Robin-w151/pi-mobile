<!-- The devices paired with the computer that serves this app; a tap revokes one. -->
<script lang="ts" module>
	/** As the hub lists them (`devices` in src/hub.ts). */
	export interface PairedDevice {
		id: string;
		name: string;
		lastSeenAt?: number;
	}
</script>

<script lang="ts">
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import Group from "../../shared/sheet/Group.svelte";
	import Row from "../../shared/sheet/Row.svelte";
	import { getSheetStore, type OpenSheet } from "../../shared/sheet/sheet.svelte.ts";
	import { getToastsStore, ToastLevel } from "../../shared/toasts/toasts.svelte.ts";
	import { getTranscriptStore } from "../../transcript/transcript.svelte.ts";
	import { getOffersStore } from "../offers/offers.svelte.ts";
	import { unpaired } from "./connect.ts";
	import { openDevices } from "./open.ts";

	const { devices, sheet }: { devices: PairedDevice[]; sheet: OpenSheet } = $props();

	const toasts = getToastsStore();
	const sheets = getSheetStore();
	const connection = getConnectionStore();
	const transcript = getTranscriptStore();
	const offers = getOffersStore();

	const here = $derived(connection.device?.d);
	const seen = (at: number | undefined) => (at ? new Date(at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "never");

	async function revoke(device: PairedDevice) {
		if (!confirm(`Revoke ${device.name}? It loses access immediately.`)) return;
		const mine = device.id === here;
		try {
			await connection.rpc("revoke", { ids: [device.id] });
		} catch (e: any) {
			return toasts.show(e.message, ToastLevel.Error); // it still has access
		}
		if (mine) {
			sheet.close();
			return unpaired({ connection, transcript, offers }, "You revoked this device");
		}
		if (sheet.isOpen) void openDevices({ toasts, sheets, connection });
	}
</script>

<Group>
	{#each devices as d (d.id)}
		<Row lead="phone" title="{d.name}{d.id === here ? ' · this device' : ''}" sub="Last seen {seen(d.lastSeenAt)}" label="Revoke {d.name}" onclick={() => revoke(d)}>
			{#snippet trail()}<span class="ask" style:color="var(--err)">Revoke</span>{/snippet}
		</Row>
	{/each}
</Group>
