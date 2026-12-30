<!-- The page: the session on screen, from its name at the top to the text field; and beside it, or in its place, on a wide window, a document. -->
<script lang="ts">
	import Composer from "../composer/Composer.svelte";
	import Questions from "../composer/questions/Questions.svelte";
	import Banner from "../connection/Banner.svelte";
	import Refused from "../connection/Refused.svelte";
	import { getDocumentsStore } from "../documents/documents.svelte.ts";
	import Pane from "../documents/pane/Pane.svelte";
	import Onboard from "../notifications/Onboard.svelte";
	import Attention from "../sessions/attention/Attention.svelte";
	import Header from "../sessions/header/Header.svelte";
	import CiteTranscript from "../transcript/CiteTranscript.svelte";
	import Transcript from "../transcript/Transcript.svelte";
	import { getTranscriptStore } from "../transcript/transcript.svelte.ts";

	const transcript = getTranscriptStore();
	const documents = getDocumentsStore();
</script>

<div class={["workspace", { split: documents.current, full: documents.full }]}>
	<div id="app" hidden={documents.full}>
		<Header />
		<Banner onshow={transcript.scroll.underChip} />
		<Refused />
		<Attention id="attention" />
		<Onboard />
		<Transcript><CiteTranscript /></Transcript>
		<Questions />
		<Composer />
	</div>
	{#if documents.current}<Pane reader={documents.current} />{/if}
</div>
