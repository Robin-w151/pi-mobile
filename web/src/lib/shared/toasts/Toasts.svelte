<script lang="ts">
	import Icon from "../icon/Icon.svelte";
	import { getToastsStore } from "./toasts.svelte.ts";

	const toasts = getToastsStore();
</script>

<div id="toasts" class="toasts" aria-live="polite">
	{#each toasts.items as { id, text, level } (id)}
		<div class="toast {level}" role={level === "error" ? "alert" : "status"}>
			{#if level !== "info"}<Icon name="alert" />{/if}<span>{text}</span>
		</div>
	{/each}
</div>
