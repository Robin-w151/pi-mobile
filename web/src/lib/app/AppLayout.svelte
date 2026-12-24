<!-- What every page has around it: the icons under it, and over it the sheet, voice mode, toasts and the image viewer. -->
<script lang="ts">
	import type { Snippet } from "svelte";
	import Sprite from "../shared/icon/Sprite.svelte";
	import Sheet from "../shared/sheet/Sheet.svelte";
	import Toasts from "../shared/toasts/Toasts.svelte";
	import { getImagesStore } from "../transcript/images/images.svelte.ts";
	import Viewer from "../transcript/images/Viewer.svelte";
	import VoiceMode from "../voice/mode/VoiceMode.svelte";

	const { children }: { children: Snippet } = $props();

	const images = getImagesStore();
</script>

<div class="statusbar-cover" aria-hidden="true"></div>
<Sprite />
{@render children()}
<Sheet />
<VoiceMode />
<Toasts />
{#key images.viewing}{#if images.viewing}<Viewer viewing={images.viewing} />{/if}{/key}
