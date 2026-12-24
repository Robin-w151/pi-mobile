<!--
	An extension's message (pi-actors deliveries, notes from other extensions): collapsed like pi's terminal shows it
	(its source, then the start of the text, two lines at most), expanded on tap. A message that fits on one short line
	has nothing to hide and stays plain.
-->
<script lang="ts">
	import Icon from "../../shared/icon/Icon.svelte";
	import Markdown from "../../shared/markdown/Markdown.svelte";
	import { isShort, preview } from "./words.ts";

	const { id, from, text, old = false }: { id?: string; from: string; text: string; old?: boolean } = $props();

	const words = $derived(text.trim());
</script>

{#if isShort(words)}
	<div {id} class={["msg custom", { old }]}>
		<div class="tag">{from}</div>
		<Markdown text={words} />
	</div>
{:else}
	<details {id} class={["msg custom", { old }]}>
		<summary>
			<span class="tag"><span class="grow">{from}</span><Icon name="chev-down" class="chev" /></span>
			<span class="preview">{preview(words)}</span>
		</summary>
		<Markdown text={words} />
	</details>
{/if}
