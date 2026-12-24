<!-- A short set of equal options, one of them chosen, e.g. the thinking levels. -->
<script lang="ts" generics="T extends string">
	interface Props {
		/** What is chosen here, for screen readers. */
		label: string;
		options: ReadonlyArray<T>;
		value: T | undefined;
		/** Also for the one already chosen. */
		onselect: (value: T) => void;
		disabled?: boolean;
	}
	const { label, options, value, onselect, disabled = false }: Props = $props();
</script>

<div class="chips" role="group" aria-label={label}>
	{#each options as option (option)}
		<button {disabled} aria-pressed={option === value} onclick={() => onselect(option)}>{option}</button>
	{/each}
</div>
