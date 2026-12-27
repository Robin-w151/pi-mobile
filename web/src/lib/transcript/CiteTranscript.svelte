<!-- Cite for text you selected in the transcript. -->
<script lang="ts">
	import { getComposerStore } from "../composer/composer.svelte.ts";
	import { getConnectionStore } from "../connection/connection.svelte.ts";
	import { getSessionsStore } from "../sessions/sessions.svelte.ts";
	import Cite from "../shared/cite/Cite.svelte";
	import { getSheetStore } from "../shared/sheet/sheet.svelte.ts";
	import { getTranscriptStore } from "./transcript.svelte.ts";

	const sheets = getSheetStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const transcript = getTranscriptStore();
	const composer = getComposerStore();

	const usable = $derived(!!transcript.view && !!connection.device && !!sessions.session && !sheets.current);
	const byId = (id: string) => document.getElementById(id);
</script>

<Cite
	id="citeBtn"
	area={() => byId("scroller")!}
	{usable}
	shows={transcript.view}
	follow={transcript.scroll.listen}
	cover={() => byId("banner")}
	beside={() => [byId("jumpBtn"), byId("prevBtn")]}
	oncite={(text) => composer.cite(text)}
/>
