<!-- A file that isn't an image: icon and name. -->
<script lang="ts">
	import Icon from "../icon/Icon.svelte";

	const { name }: { name: string } = $props();
</script>

<div class="file-chip"><Icon name="file" /><span class="file-chip-text"><span class="file-chip-name">{name}</span></span></div>
