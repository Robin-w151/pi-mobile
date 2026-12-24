<!--
	A step that wrote or edited Markdown gets Open beside its card (a sibling: a summary can't hold a button), once it
	succeeded.
-->
<script lang="ts">
	import { old } from "../../../legacy/old.ts";
	import { type Step, StepState } from "./step.svelte.ts";
	import ToolStep from "./ToolStep.svelte";

	/** `docs`: how many documents it changed. */
	const { step, docs, agent }: { step: Step; docs: number; agent: string } = $props();

	// A batched edit names several files: pick from the list.
	const onclick = () => (docs > 1 ? old("documentsSheet", agent) : old("documentSheet", { id: step.id, i: 0, name: step.title.split(/[\\/]/).pop()! }, agent));
</script>

<div class="tool-wrap">
	<ToolStep {step} id="t-{step.id}" {agent} />
	<button class="tool-open" type="button" hidden={step.state !== StepState.Done} aria-haspopup="dialog" aria-label={docs > 1 ? `Open documents: ${step.title}` : `Open ${step.title}`} {onclick}>Open</button>
</div>
