<!-- A pairing link for another device. -->
<script lang="ts">
	import { copyText } from "../../shared/clipboard.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import { getToastsStore } from "../../shared/toasts/toasts.svelte.ts";

	const { url }: { url: string } = $props();

	const toasts = getToastsStore();

	const share = () => navigator.share({ url }).catch(() => {});
</script>

<p class="note">Single use, valid for 10 minutes. Whoever opens it gets full control of your pi sessions, so send it only to your own devices.</p>
<div class="linkbox">{url}</div>
{#if "share" in navigator}<button class="btn primary" onclick={share}><Icon name="share" />Share link</button>{/if}
{#if navigator.clipboard}<button class="btn" onclick={() => copyText(url, toasts, "Link copied")}><Icon name="copy" />Copy link</button>{/if}
