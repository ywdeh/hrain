<script lang="ts">
	import Slider from './Slider.svelte';

	interface Props {
		label: string;
		color: string;
		amount: number;
		resetColor: string;
		hint?: string;
	}
	let { label, color = $bindable(), amount = $bindable(), resetColor, hint }: Props = $props();
</script>

<div class="tint">
	<input
		class="swatch"
		type="color"
		bind:value={color}
		aria-label="{label} colour"
		title="Pick a colour"
		style="--c: {color}"
	/>
	<Slider
		{label}
		bind:value={amount}
		min={0}
		max={100}
		reset={0}
		{hint}
		changed={amount !== 0 || color.toLowerCase() !== resetColor.toLowerCase()}
		onreset={() => (color = resetColor)}
	/>
</div>

<style>
	.tint {
		display: grid;
		grid-template-columns: 22px 1fr;
		column-gap: 12px;
		align-items: center;
	}
	.swatch {
		flex: none;
		appearance: none;
		width: 22px;
		height: 22px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: var(--c);
		box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.18);
		cursor: default;
	}
	.swatch::-webkit-color-swatch-wrapper {
		padding: 0;
	}
	.swatch::-webkit-color-swatch {
		border: 0;
		border-radius: 50%;
	}
	.swatch::-moz-color-swatch {
		border: 0;
		border-radius: 50%;
	}
	.swatch:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
</style>
