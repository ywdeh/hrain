<script lang="ts">
	import { BANDS } from '#lib/grain/params.ts';
	import Slider from './Slider.svelte';

	let { mixer = $bindable() }: { mixer: number[] } = $props();
	let band = $state(0);

	const cell = (b: number, k: number) => ({
		get v() {
			return mixer[b * 3 + k];
		},
		set v(x: number) {
			mixer[b * 3 + k] = x;
		}
	});
	const hue = $derived(cell(band, 0));
	const sat = $derived(cell(band, 1));
	const lum = $derived(cell(band, 2));
	const touched = (b: number) => mixer[b * 3] !== 0 || mixer[b * 3 + 1] !== 0 || mixer[b * 3 + 2] !== 0;
</script>

<div class="mixer">
	<div class="bands" role="radiogroup" aria-label="Colour">
		{#each BANDS as b, i}
			<button
				role="radio"
				aria-checked={band === i}
				aria-label={b.name}
				title={b.name}
				class:touched={touched(i)}
				style="--c: {b.swatch}"
				onclick={() => (band = i)}
			></button>
		{/each}
		<span class="name">{BANDS[band].name}</span>
	</div>
	<Slider label="Hue" bind:value={hue.v} min={-100} max={100} reset={0} />
	<Slider label="Saturation" bind:value={sat.v} min={-100} max={100} reset={0} />
	<Slider label="Luminance" bind:value={lum.v} min={-100} max={100} reset={0} />
</div>

<style>
	.mixer {
		display: contents;
	}
	.bands {
		grid-column: span 2;
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 55px;
	}
	:global(.dock.vertical) .bands {
		grid-column: 1 / -1;
	}
	.bands button {
		position: relative;
		flex: none;
		width: 26px;
		height: 26px;
		padding: 2px;
		border-radius: 9px;
		border: 2px solid transparent;
		background: var(--c);
		background-clip: content-box;
		opacity: 0.75;
	}
	.bands button:hover {
		opacity: 1;
	}
	.bands button[aria-checked='true'] {
		opacity: 1;
		border-color: var(--ink);
	}
	.bands button.touched::after {
		content: '';
		position: absolute;
		left: 50%;
		bottom: -7px;
		width: 4px;
		height: 4px;
		margin-left: -2px;
		border-radius: 50%;
		background: var(--ink-2);
	}
	.name {
		flex: 1;
		min-width: 0;
		margin-left: 6px;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--ink-2);
	}
</style>
