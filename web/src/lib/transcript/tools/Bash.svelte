<!-- A command you ran yourself in pi (`!`). -->
<script lang="ts">
	import type { Item } from "../../../../../src/protocol.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import { StepState } from "./step.svelte.ts";

	const { item }: { item: Extract<Item, { k: "bash" }> } = $props();

	const ok = $derived(item.exitCode === 0);
</script>

<details id="i-{item.id}" class={["tool msg", { err: !ok, old: item.old }]}>
	<summary>
		<span class="ticon"><Icon name="terminal" /></span>
		<span class="tname">You ran</span>
		<span class="ttitle">{item.command}</span>
		<span class={["tstate", ok ? StepState.Done : StepState.Failed]} aria-label={ok ? "done" : "failed"}><Icon name={ok ? "check" : "x"} /></span>
	</summary>
	<div class="tbody">
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (it scrolls, so it must be reachable by keyboard) -->
		<pre class="out" tabindex="0">{item.output || "(no output)"}</pre>
	</div>
</details>
