// Diagrams in the transcript.

import { getConnectionStore } from "../connection/connection.svelte.ts";
import { showDiagrams } from "../shared/diagrams/show.ts";
import { getImagesStore } from "./images/images.svelte.ts";
import { getTranscriptStore } from "./transcript.svelte.ts";

/** Call it while a component initialises. For `{@attach}`, on a message's Markdown once it is finished. */
export function chatDiagrams() {
	const connection = getConnectionStore();
	return showDiagrams({ scroller: "#scroller", resize: getTranscriptStore().scroll.resize, open: getImagesStore().viewDiagram, onBack: (again) => connection.listen({ hello: again }) });
}
