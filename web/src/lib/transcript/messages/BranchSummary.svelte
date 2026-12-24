<!-- pi's summary of a branch it left (/tree). -->
<script lang="ts">
	import type { Item } from "../../../../../src/protocol.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import Markdown from "../../shared/markdown/Markdown.svelte";

	const { item }: { item: Extract<Item, { k: "summary" }> } = $props();
</script>

<details id="i-{item.id}" class={["msg summary", { old: item.old }]}>
	<summary class="tag"><Icon name="compact" class="sm" />Branch summary</summary>
	<Markdown text={item.text} />
</details>
