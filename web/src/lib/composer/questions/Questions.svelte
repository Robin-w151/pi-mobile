<!-- What pi asks in the session on screen, one card each. Keyed by the question, so what you typed in one stays when another comes or goes. -->
<script lang="ts">
	import { getSessionsStore } from "../../sessions/sessions.svelte.ts";
	import Question from "./Question.svelte";

	const sessions = getSessionsStore();

	/** Beside a document, the transcript's arrow down stays above it (app.css). */
	function measure(section: HTMLElement) {
		const sizes = new ResizeObserver(() => document.documentElement.style.setProperty("--prompts-h", `${section.offsetHeight}px`));
		sizes.observe(section);
		return () => sizes.disconnect();
	}
</script>

<section id="prompts" aria-live="assertive" {@attach measure}>{#each sessions.questions as question (question.id)}<Question {question} />{/each}</section>
