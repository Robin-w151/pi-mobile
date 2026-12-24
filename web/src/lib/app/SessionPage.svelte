<!-- The page: the session on screen, from its name at the top to the text field. -->
<script lang="ts">
	import Composer from "../composer/Composer.svelte";
	import Questions from "../composer/questions/Questions.svelte";
	import Banner from "../connection/Banner.svelte";
	import Onboard from "../notifications/Onboard.svelte";
	import Attention from "../sessions/attention/Attention.svelte";
	import Header from "../sessions/header/Header.svelte";
	import Cite from "../transcript/cite/Cite.svelte";
	import Transcript from "../transcript/Transcript.svelte";
	import { getTranscriptStore } from "../transcript/transcript.svelte.ts";

	const transcript = getTranscriptStore();
</script>

<div id="app">
	<Header />
	<Banner onshow={transcript.scroll.underChip} />
	<Attention />
	<Onboard />
	<Transcript><Cite /></Transcript>
	<Questions />
	<Composer />
</div>
