<!--
	Where a compaction drew the line: a rule that says so, then pi's summary of what came before as an extension-style
	card (start of the text, opens on tap). Messages above it are dimmed (`.old`).
-->
<script lang="ts">
	import type { Item } from "../../../../../src/protocol.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import CustomMessage from "./CustomMessage.svelte";
	import { clockTime } from "./words.ts";

	/** `fresh`: it was drawn just now. */
	const { item, fresh }: { item: Extract<Item, { k: "summary" }>; fresh: boolean } = $props();
</script>

<div id="i-{item.id}" class={["compact-mark", { old: item.old, fresh }]}>
	<div class="compact-rule"><span><Icon name="compact" class="sm" />Context compacted · {clockTime(item.ts)}</span></div>
	<CustomMessage from="pi's summary of the messages above" text={item.text} />
</div>
