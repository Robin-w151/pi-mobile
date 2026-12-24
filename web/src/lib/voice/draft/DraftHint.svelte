<!-- In the text field's place while a draft is open. -->
<script lang="ts">
	import { DraftState, getDraftStore } from "./draft.svelte.ts";

	const draft = getDraftStore();
	const hint = $derived(draft.refining ? "Dictate a change, or send" : draft.state !== DraftState.Forming ? "One moment…" : draft.lost ? "Still recording" : "Drafting while you talk");
</script>

<span id="draftHint" class="draft-hint" hidden={!draft.open()}>{hint}</span>
