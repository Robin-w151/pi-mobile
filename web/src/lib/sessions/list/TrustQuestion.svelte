<!-- "Trust this folder?", with its three answers: asked before pi starts in a folder it doesn't know yet. -->
<script lang="ts">
	import Group from "../../shared/sheet/Group.svelte";
	import Row from "../../shared/sheet/Row.svelte";
	import Section from "../../shared/sheet/Section.svelte";
	import Starting from "./Starting.svelte";
	import { Trust } from "./trust.ts";

	interface Props {
		/** The folder, in full. */
		path: string;
		/** The computer it is on. */
		where: string;
		/** The answer you tapped, until the computer answers. */
		starting: Trust | undefined;
		/** Nothing can start there now. */
		disabled: boolean;
		onanswer: (trust: Trust) => void;
	}
	const { path, where, starting, disabled, onanswer }: Props = $props();

	const off = $derived(!!starting || disabled);
	let note = $state<HTMLElement>();
	let answers = $state<HTMLElement>();

	/**
	 * For when it takes the place of the button you tapped. Not by itself: it also comes back while you type a folder.
	 * The focus doesn't go to an answer, as nothing should look chosen already.
	 */
	export function focus(): void {
		note?.focus({ preventScroll: true });
		answers?.scrollIntoView({ block: "end" });
	}
</script>

<Section text="Trust this folder?" />
<p class="sub-note" tabindex="-1" bind:this={note}>pi found settings, extensions or skills for {path}. If you trust the folder, pi loads them, and they can run any code on {where}.</p>
<div class="answers" bind:this={answers}><Group>
	<Row title="Trust" sub={starting === Trust.Always ? undefined : "Starts pi and remembers it for this folder"} disabled={off} onclick={() => onanswer(Trust.Always)}>
		{#snippet extra()}{#if starting === Trust.Always}<Starting cls="sub" />{/if}{/snippet}
	</Row>
	<Row title="Trust once" sub={starting === Trust.Once ? undefined : "Starts pi, and asks again next time"} disabled={off} onclick={() => onanswer(Trust.Once)}>
		{#snippet extra()}{#if starting === Trust.Once}<Starting cls="sub" />{/if}{/snippet}
	</Row>
	<Row title="Don't trust" sub={starting === Trust.No ? undefined : "Starts pi without them"} disabled={off} onclick={() => onanswer(Trust.No)}>
		{#snippet extra()}{#if starting === Trust.No}<Starting cls="sub" />{/if}{/snippet}
	</Row>
</Group></div>
