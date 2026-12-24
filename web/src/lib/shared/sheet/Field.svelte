<!-- A label over its `<input>` or `<textarea>`, the child. -->
<script lang="ts">
	import type { Snippet } from "svelte";

	const { label, children }: { label: string; children: Snippet } = $props();
</script>

<label class="field"><span>{label}</span>{@render children()}</label>
