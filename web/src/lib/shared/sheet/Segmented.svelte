<!-- Two or three short options side by side, one of them chosen. -->
<script lang="ts" generics="T extends string">
	interface Props {
		/** What is chosen here, for screen readers. */
		label: string;
		options: ReadonlyArray<readonly [value: T, text: string]>;
		value: T | undefined;
		/** Also for the one already chosen. */
		onselect: (value: T) => void;
	}
	const { label, options, value, onselect }: Props = $props();
</script>

<div class="seg wide" role="group" aria-label={label} style:grid-template-columns="repeat({options.length}, 1fr)">
	{#each options as [key, text] (key)}
		<button aria-pressed={key === value} onclick={() => onselect(key)}>{text}</button>
	{/each}
</div>
