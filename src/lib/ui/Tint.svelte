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

<Slider
	{label}
	track="linear-gradient(to right, #2c2c2c, {color})"
	dim={0.2}
	bind:value={amount}
	min={0}
	max={100}
	reset={0}
	{hint}
	changed={amount !== 0 || color.toLowerCase() !== resetColor.toLowerCase()}
	onreset={() => (color = resetColor)}
>
	{#snippet lead()}
		<ColorPicker bind:color {label} />
	{/snippet}
</Slider>
