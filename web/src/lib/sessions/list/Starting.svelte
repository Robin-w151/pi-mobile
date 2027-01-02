<!-- "Starting pi…" with a spinner, on what you tapped. -->
<script lang="ts">
	interface Props {
		cls?: string;
	}
	const { cls }: Props = $props();
</script>

<span class={[cls, "going"]}><span class="spinner"></span> Starting pi…</span>
