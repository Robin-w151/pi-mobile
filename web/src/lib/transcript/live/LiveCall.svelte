<!-- A tool call pi is still writing. Looks like a step that runs (tools/ToolStep.svelte), which takes its place. -->
<script lang="ts">
	import Icon from "../../shared/icon/Icon.svelte";
	import { toolLook } from "../tools/look.ts";
	import type { LiveCall } from "./live.svelte.ts";

	const { part }: { part: LiveCall } = $props();

	const look = $derived(toolLook(part.name));
</script>

<details id="t-{part.id}" class="tool running" ontoggle={(e) => (part.open = e.currentTarget.open)}>
	<summary>
		<span class="ticon"><Icon name={look.icon} /></span>
		<span class="tname">{look.doing}</span>
		<span class="ttitle"></span>
		<span class="tstate run" aria-label="running"></span>
	</summary>
	<div class="tbody">
		{#if part.begun}
			<details class="args" ontoggle={(e) => (part.argsOpen = e.currentTarget.open)}>
				<summary>Arguments</summary>
				<!-- svelte-ignore a11y_no_noninteractive_tabindex (it scrolls, so it must be reachable by keyboard) -->
				<pre class="out" tabindex="0" {@attach part.attach}></pre>
			</details>
		{/if}
	</div>
</details>
