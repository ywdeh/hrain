<script lang="ts">
	import { BANDS } from '#lib/grain/params.ts';
	import { Pipette } from '@lucide/svelte';
	import Slider from './Slider.svelte';

	interface Props {
		mixer: number[];
		band: number;
		hover: number | null;
		picking: boolean;
	}
	let { mixer = $bindable(), band = $bindable(), hover = $bindable(), picking = $bindable() }: Props = $props();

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
	const h = $derived(BANDS[band].hue);
	const hueTrack = $derived(`linear-gradient(to right, hsl(${h - 30} 60% 50%), hsl(${h} 60% 50%), hsl(${h + 30} 60% 50%))`);
	const satTrack = $derived(`linear-gradient(to right, hsl(${h} 0% 50%), hsl(${h} 70% 50%))`);
	const lumTrack = $derived(`linear-gradient(to right, hsl(${h} 55% 18%), hsl(${h} 55% 70%))`);
	const touched = (b: number) => mixer[b * 3] !== 0 || mixer[b * 3 + 1] !== 0 || mixer[b * 3 + 2] !== 0;
</script>

<div class="mixer">
	<div class="bands" role="radiogroup" aria-label="Colour">
		{#each BANDS as b, i}
			<button
				role="radio"
				aria-checked={band === i}
				aria-label={b.name}
				class:touched={touched(i)}
				style="--c: {b.swatch}"
				onclick={() => (band = i)}
				onpointerenter={() => (hover = i)}
				onpointerleave={() => (hover = null)}
				onfocus={() => (hover = i)}
				onblur={() => (hover = null)}
			></button>
		{/each}
		<button
			class="pick"
			aria-pressed={picking}
			aria-label="Pick a colour from the photo"
			title="Pick from the photo"
			onclick={() => (picking = !picking)}
		><Pipette size={16} strokeWidth={1.9} /></button>
	</div>
	<Slider label="Hue" track={hueTrack} bind:value={hue.v} min={-100} max={100} reset={0} />
	<Slider label="Saturation" track={satTrack} bind:value={sat.v} min={-100} max={100} reset={0} />
	<Slider label="Luminance" track={lumTrack} bind:value={lum.v} min={-100} max={100} reset={0} />
</div>

<style>
	.mixer {
		display: contents;
	}
	.bands {
		grid-column: span 2;
		display: flex;
		align-items: center;
		gap: 4px;
		min-height: 55px;
	}
	:global(.dock.vertical) .bands {
		grid-column: 1 / -1;
	}
	.bands button:not(.pick) {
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
	.bands button:not(.pick):hover {
		opacity: 1;
	}
	.pick {
		display: grid;
		place-items: center;
		flex: none;
		width: 30px;
		height: 30px;
		margin-left: auto;
		padding: 0;
		border: 0;
		border-radius: 9px;
		background: none;
		color: var(--ink-2);
	}
	.pick:hover {
		color: var(--ink);
		background: rgb(255 255 255 / 0.06);
	}
	.pick[aria-pressed='true'] {
		color: var(--ink);
		background: rgb(255 255 255 / 0.12);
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
</style>
