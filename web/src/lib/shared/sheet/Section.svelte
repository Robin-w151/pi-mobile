<!-- The words over a group, with how many it has. -->
<script lang="ts">
	const { text, count }: { text: string; count?: number } = $props();
</script>

<div class="section">{text}{#if count}<span class="count">· {count}</span>{/if}</div>
