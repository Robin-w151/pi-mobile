<script lang="ts">
	import Icon from "../icon/Icon.svelte";
	import { getToastsStore, ToastLevel } from "./toasts.svelte.ts";

	const toasts = getToastsStore();
</script>

<div id="toasts" class="toasts" aria-live="polite">
	{#each toasts.items as { id, text, level } (id)}
		<div class="toast {level}" role={level === ToastLevel.Error ? "alert" : "status"}>
			{#if level !== ToastLevel.Info}<Icon name="alert" />{/if}<span>{text}</span>
		</div>
	{/each}
</div>
