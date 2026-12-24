<!-- What came out of a tool: its changes or its output, and images. -->
<script lang="ts">
	import Thumbs from "../images/Thumbs.svelte";
	import Diff from "./diff/Diff.svelte";
	import LongOutput from "./LongOutput.svelte";
	import type { ToolResult } from "./step.svelte.ts";

	const { result, agent }: { result: ToolResult; agent: string } = $props();

	// Read once, so Svelte has nothing to watch: that shows in the time to load a long session (test/ui/perf.mjs, `long`).
	// svelte-ignore state_referenced_locally (what came out of a call doesn't change)
	const { id, diff, output, isError, truncated, images } = result;
</script>

<div class="result">
	<div class="label">{diff ? "Changes" : isError ? "Error" : "Output"}</div>
	{#if diff}
		<Diff text={diff} />
	{:else if truncated}
		<LongOutput {result} {agent} />
	{:else}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (it scrolls, so it must be reachable by keyboard) -->
		<pre class="out" tabindex="0">{output || "(no output)"}</pre>
	{/if}
	{#if images}<Thumbs image={{ agent, id }} count={images} />{/if}
</div>
