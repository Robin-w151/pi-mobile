<!--
	A list row: leading icon, title, optional second line, trailing element. Other attributes go to the button. There are
	no spaces between its parts, as they would be part of its text.
-->
<script lang="ts">
	import type { Snippet } from "svelte";
	import type { HTMLButtonAttributes } from "svelte/elements";
	import Icon from "../icon/Icon.svelte";

	interface Props extends Omit<HTMLButtonAttributes, "class" | "children" | "title"> {
		/** An icon's name, or e.g. a status dot (`.lead.dot`). */
		lead?: string | Snippet;
		title: string;
		sub?: string;
		/** A third line. */
		extra?: Snippet;
		/** E.g. `<Icon name="chev-right" class="trail" />`, or `check`. */
		trail?: Snippet;
		cls?: string;
		/** What a screen reader says instead of the row's words. */
		label?: string;
	}
	const { lead, title, sub, extra, trail, cls, label, ...rest }: Props = $props();
</script>

<button {...rest} class={["row", cls]} aria-label={label}>
	{#if typeof lead === "string"}<Icon name={lead} />{:else}{@render lead?.()}{/if}<span class="grow"><span class="title">{title}</span>{#if sub}<span class="sub">{sub}</span>{/if}{@render extra?.()}</span>{@render trail?.()}
</button>
