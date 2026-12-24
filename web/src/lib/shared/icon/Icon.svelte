<!-- An icon from the sprite in Sprite.svelte (docs/ui.md, "Icons"). -->
<script lang="ts">
	const { name, class: cls = "" }: { name: string; class?: string } = $props();
</script>

<svg class={["i", cls]} aria-hidden="true"><use href="#i-{name}" /></svg>
