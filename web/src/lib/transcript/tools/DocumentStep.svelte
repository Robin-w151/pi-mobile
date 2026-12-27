<!--
	A step that wrote or edited a text file gets Open beside its card (a sibling: a summary can't hold a button), once it
	succeeded.
-->
<script lang="ts">
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import { getDocumentsStore } from "../../documents/documents.svelte.ts";
	import { hasDocuments, openDocuments } from "../../documents/open.ts";
	import { getSessionsStore } from "../../sessions/sessions.svelte.ts";
	import { getSheetStore } from "../../shared/sheet/sheet.svelte.ts";
	import { type Step, StepState } from "./step.svelte.ts";
	import ToolStep from "./ToolStep.svelte";

	/** `docs`: how many documents it changed. */
	const { step, docs, agent }: { step: Step; docs: number; agent: string } = $props();

	const connection = getConnectionStore();
	const documents = getDocumentsStore();
	const stores = { sheets: getSheetStore(), sessions: getSessionsStore() };

	const known = $derived(hasDocuments(connection, agent));

	// A batched edit names several files: pick from the list.
	const onclick = () => (docs > 1 ? openDocuments(stores, agent) : documents.open({ id: step.id, i: 0, name: step.title.split(/[\\/]/).pop()! }, agent));
</script>

<div class="tool-wrap">
	<ToolStep {step} id="t-{step.id}" {agent} />
	<button class="tool-open" type="button" hidden={!known || step.state !== StepState.Done} aria-haspopup={docs > 1 || !documents.wide ? "dialog" : undefined} aria-label={docs > 1 ? `Open documents: ${step.title}` : `Open ${step.title}`} {onclick}>Open</button>
</div>
