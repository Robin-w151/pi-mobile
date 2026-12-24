<!-- What pi asks in the session on screen, one card each. Keyed by the question, so what you typed in one stays when another comes or goes. -->
<script lang="ts">
	import { getSessionsStore } from "../../sessions/sessions.svelte.ts";
	import Question from "./Question.svelte";

	const sessions = getSessionsStore();
</script>

<section id="prompts" aria-live="assertive">{#each sessions.questions as question (question.id)}<Question {question} />{/each}</section>
