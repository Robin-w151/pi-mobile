<!-- Cite for text you selected in an open document. -->
<script lang="ts">
	import { getSessionsStore } from "../sessions/sessions.svelte.ts";
	import Cite from "../shared/cite/Cite.svelte";
	import { getDocumentsStore } from "./documents.svelte.ts";
	import type { Reader } from "./reader.svelte.ts";

	interface Props {
		reader: Reader;
		/** What the text is drawn in, and scrolls. */
		body: () => HTMLElement;
		/** The button that offers a newer text, over the top of this one. */
		fresh: () => HTMLElement;
		/** Something lies over the document. */
		covered: boolean;
	}
	const { reader, body, fresh, covered }: Props = $props();

	const documents = getDocumentsStore();
	const sessions = getSessionsStore();

	const text = $derived(reader.shown?.text);
	/** Your message goes to the session on screen: only a document of that one can be quoted in it. */
	const usable = $derived(!covered && !!text?.trim() && sessions.current === reader.agent && !!sessions.session && !sessions.closing.has(reader.agent));

	/** The divider and the window change the text's size, and so do the lines above it and what loads late in it. */
	function follow(listener: () => void) {
		void [text, reader.next]; // another text has other elements, and an offer lies over them: `observe` calls it too
		const view = body();
		const sizes = new ResizeObserver(listener);
		for (const node of [view, ...view.children]) sizes.observe(node);
		// Also in a table or code that scrolls by itself: scrolling doesn't bubble.
		view.addEventListener("scroll", listener, { capture: true, passive: true });
		return () => {
			sizes.disconnect();
			view.removeEventListener("scroll", listener, { capture: true });
		};
	}
</script>

<Cite area={body} {usable} shows={text} {follow} cover={fresh} oncite={(words) => documents.cite(reader, words)} />
