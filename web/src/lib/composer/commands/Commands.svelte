<!-- The commands pi offers while you type one: `/`, then a part of its name. -->
<script lang="ts">
	import { getComposerStore } from "../composer.svelte.ts";

	const composer = getComposerStore();

	// Again when the text or the session on screen changes; it asks only when it has to.
	$effect(() => void composer.loadCommands());
</script>

<div id="suggest" class="suggest" hidden={!composer.suggestions.length} role="listbox" aria-label="Commands">
	{#each composer.suggestions as command}
		<!-- svelte-ignore a11y_role_has_required_aria_props (none is ever selected) -->
		<button role="option" onclick={() => composer.choose(command)}><span class="cmd">/{command.name}</span><span class="desc">{command.description}</span></button>
	{/each}
</div>
