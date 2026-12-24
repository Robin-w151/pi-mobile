<!--
	What an edit changed. Its lines never change, so they are drawn in one go: an {#each} costs a few effects for each
	line, which shows in the time to load a long session (test/ui/perf.mjs, `long`).
-->
<script lang="ts">
	import { diffParts } from "./parts.ts";

	const { text }: { text: string } = $props();

	const lines = (diff: string) => (node: HTMLElement) =>
		node.replaceChildren(
			...diffParts(diff).map((part) => {
				if (!part.cls) return part.text;
				const line = document.createElement("span");
				line.className = part.cls;
				line.textContent = part.text;
				return line;
			}),
		);
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (it scrolls, so it must be reachable by keyboard) -->
<pre class="out diff" tabindex="0" {@attach lines(text)}></pre>
