<!--
	One tool call: a quiet row (docs/ui.md, "Tool step"), and what came out when it is open. A long session has hundreds:
	its icons and classes are written out, because a component and a class list for each shows in the time to load one
	(test/ui/perf.mjs, `long`).
-->
<script module lang="ts">
	const LABEL = { "": undefined, run: "running", ok: "done", err: "failed" };
	const CARD = { "": "tool", run: "tool running", ok: "tool", err: "tool err" };

	/** Keeps the newest output in view. It gets the output, so it runs again as that grows. */
	const atEnd = (_output: string) => (node: HTMLElement) => void (node.scrollTop = node.scrollHeight);
</script>

<script lang="ts">
	import { toolLook } from "./look.ts";
	import Result from "./Result.svelte";
	import { type Step, StepState } from "./step.svelte.ts";

	const { step, id, agent, old = false }: { step: Step; id: string; agent: string; old?: boolean } = $props();

	// svelte-ignore state_referenced_locally (another step gets another component)
	const { name, title, args } = step;
	const look = toolLook(name);
</script>

<details {id} class={old ? `${CARD[step.state]} old` : CARD[step.state]} open={step.open} ontoggle={(e) => step.toggled(e.currentTarget.open)}>
	<summary>
		<span class="ticon"><svg class="i" aria-hidden="true"><use href="#i-{look.icon}" /></svg></span>
		<span class="tname">{step.state === StepState.Running ? look.doing : look.verb}</span>
		<span class="ttitle">{title}</span>
		<span class="tstate {step.state}" aria-label={LABEL[step.state]}>
			{#if step.state === StepState.Done}
				<svg class="i" aria-hidden="true"><use href="#i-check" /></svg>
			{:else if step.state === StepState.Failed}
				<svg class="i" aria-hidden="true"><use href="#i-x" /></svg>
			{/if}
		</span>
	</summary>
	<div class="tbody">
		<!-- Known tools say everything in their title; the raw arguments are only for the others. -->
		{#if args && !(look.known && title)}
			<details class="args" open={step.argsOpen}>
				<summary>Arguments</summary>
				<!-- svelte-ignore a11y_no_noninteractive_tabindex (it scrolls, so it must be reachable by keyboard) -->
				<pre class="out" tabindex="0">{args}</pre>
			</details>
		{/if}
		{#if step.result}
			<Result result={step.result} {agent} />
		{:else if step.output !== null}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<pre class="out live" tabindex="0" {@attach atEnd(step.output)}>{step.output}</pre>
		{/if}
	</div>
</details>
