<!-- A file that isn't an image: icon, name and (when you attach it) its size. -->
<script lang="ts">
	import Icon from "../icon/Icon.svelte";
	import { fileSize } from "./files.ts";

	const { name, size }: { name: string; size?: number } = $props();
</script>

<div class="file-chip">
	<Icon name="file" /><span class="file-chip-text"><span class="file-chip-name">{name}</span>{#if size !== undefined}<span class="file-chip-size">{fileSize(size)}</span>{/if}</span>
</div>
