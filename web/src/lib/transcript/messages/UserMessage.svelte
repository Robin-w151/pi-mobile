<!-- Your message. Its words open what you can do with it (../actions/). -->
<script lang="ts">
	import type { Item } from "../../../../../src/protocol.ts";
	import FileChip from "../../shared/attachments/FileChip.svelte";
	import Icon from "../../shared/icon/Icon.svelte";
	import Thumbs from "../images/Thumbs.svelte";

	type YourMessage = Extract<Item, { k: "user" }>;
	/** `onopen` opens its actions; there are none unless its session can go back to it (`redo`). */
	const { item, agent, redo, onopen }: { item: YourMessage; agent: string; redo: boolean; onopen: (item: YourMessage) => void } = $props();

	const onclick = () => onopen(item);
	const after = $derived(item.text ? "after-text" : "");
</script>

<!-- Only attachments: no words to tap, so a ⋯ at the end of the last strip opens the same sheet. -->
{#snippet more()}
	{#if redo && !item.text}<button class="umore" type="button" aria-label="Redo or edit this message" aria-haspopup="dialog" {onclick}><Icon name="more" /></button>{/if}
{/snippet}

<!-- The bubble keeps line breaks and spaces, so there are none between its parts. A live item's id is temporary; its
     timestamp still finds it after a reload (`presence` in ../actions/message.ts). -->
<div id="i-{item.id}" class={["msg user", { old: item.old }]} data-ts={item.ts}>{#if item.text && redo}<button class="utext" type="button" aria-haspopup="dialog" {onclick}>{item.text}</button>{:else}{item.text}{/if}{#if item.files?.length}<div class={["file-chips", after]}>
		{#each item.files as name}<FileChip {name} />{/each}
		{#if !item.images}{@render more()}{/if}
	</div>{/if}{#if item.images}<Thumbs image={{ agent, id: item.id, ts: item.ts }} count={item.images} class={after}>{@render more()}</Thumbs>{/if}</div>
