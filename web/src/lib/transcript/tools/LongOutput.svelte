<!-- The start of a long output, which is all pi sends at first, and a button for the rest. -->
<script lang="ts">
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import { getToastsStore, ToastLevel } from "../../shared/toasts/toasts.svelte.ts";
	import type { ToolResult } from "./step.svelte.ts";

	const { result, agent }: { result: ToolResult; agent: string } = $props();

	const connection = getConnectionStore();
	const toasts = getToastsStore();

	/** The whole output, once asked for. */
	let full = $state.raw<string>();
	let loading = $state(false);

	async function showAll() {
		loading = true;
		try {
			full = (await connection.call("toolOutput", { id: result.id }, agent)).output;
		} catch (e: any) {
			toasts.show(e.message, ToastLevel.Error);
		} finally {
			loading = false;
		}
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (it scrolls, so it must be reachable by keyboard) -->
<pre class="out" tabindex="0">{full ?? (result.output || "(no output)")}</pre>
{#if full === undefined}<button class="more" disabled={loading} onclick={showAll}>Show full output</button>{/if}
