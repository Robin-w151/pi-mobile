<!-- The page: the session on screen, from its name at the top to the text field. -->
<script lang="ts">
	import Composer from "../composer/Composer.svelte";
	import Questions from "../composer/questions/Questions.svelte";
	import Banner from "../connection/Banner.svelte";
	import Onboard from "../notifications/Onboard.svelte";
	import Attention from "../sessions/attention/Attention.svelte";
	import Header from "../sessions/header/Header.svelte";
	import Transcript from "../transcript/Transcript.svelte";
	import { getTranscriptStore } from "../transcript/transcript.svelte.ts";

	const transcript = getTranscriptStore();
</script>

<div id="app">
	<Header />
	<Banner onshow={transcript.scroll.underChip} />
	<Attention />
	<Onboard />
	<Transcript>
		<button id="citeBtn" class="cite-btn" type="button" hidden aria-label="Cite: quote the selected text in your message"><svg class="i md" aria-hidden="true"><use href="#i-quote"/></svg>Cite</button>
	</Transcript>
	<Questions />
	<Composer />
</div>
