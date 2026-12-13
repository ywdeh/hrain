<script lang="ts">
	import Slider from './Slider.svelte';
	import ColorPicker from './ColorPicker.svelte';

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
	<ColorPicker bind:color {label} />
	<Slider
		{label}
		track="linear-gradient(to right, #6f6f6f, {color})"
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
	.tint :global(button.swatch) {
		margin-bottom: -3px;
	}
	.tint {
		display: grid;
		grid-template-columns: 28px 1fr;
		column-gap: 8px;
		align-items: end;
	}
</style>
