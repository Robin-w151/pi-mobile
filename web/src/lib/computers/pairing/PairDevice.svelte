<!-- A pairing link for another device. -->
<script lang="ts">
	import Icon from "../../shared/icon/Icon.svelte";
	import { getToastsStore, ToastLevel } from "../../shared/toasts/toasts.svelte.ts";

	const { url }: { url: string } = $props();

	const toasts = getToastsStore();

	const share = () => navigator.share({ url }).catch(() => {});
	const copy = () =>
		navigator.clipboard.writeText(url).then(
			() => toasts.show("Link copied"),
			() => toasts.show("Couldn't copy: this browser didn't allow it", ToastLevel.Error),
		);
</script>

<p class="note">Single use, valid for 10 minutes. Whoever opens it gets full control of your pi sessions, so send it only to your own devices.</p>
<div class="linkbox">{url}</div>
{#if "share" in navigator}<button class="btn primary" onclick={share}><Icon name="share" />Share link</button>{/if}
{#if navigator.clipboard}<button class="btn" onclick={copy}><Icon name="copy" />Copy link</button>{/if}
