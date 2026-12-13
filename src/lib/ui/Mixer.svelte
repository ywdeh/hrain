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
			><span class="chip"></span></button>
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
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
		gap: 28px 40px;
	}
	:global(.dock.vertical) .mixer {
		display: contents;
	}
	.bands {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		gap: 2px;
		min-height: 55px;
	}
	:global(.dock.vertical) .bands {
		grid-column: 1 / -1;
	}
	.bands button:not(.pick) {
		position: relative;
		flex: 1 1 0;
		min-width: 0;
		height: 38px;
		padding: 3px;
		border: 0;
		border-radius: 12px;
		background: none;
		transition: background-color 0.12s ease-out;
	}
	.chip {
		display: block;
		width: 100%;
		height: 100%;
		border-radius: 9px;
		background: var(--c);
		opacity: 0.7;
		transition: opacity 0.12s ease-out;
	}
	.bands button:not(.pick):hover .chip,
	.bands button[aria-checked='true'] .chip,
	.bands button:not(.pick):focus-visible .chip {
		opacity: 1;
	}
	.bands button[aria-checked='true'],
	.bands button:not(.pick):focus-visible {
		outline: none;
		background: color-mix(in srgb, var(--c) 30%, transparent);
	}
	.bands button.touched::after {
		content: '';
		position: absolute;
		left: 50%;
		bottom: -5px;
		width: 4px;
		height: 4px;
		margin-left: -2px;
		border-radius: 50%;
		corner-shape: round;
		background: var(--c);
	}
	.pick {
		display: grid;
		place-items: center;
		flex: none;
		width: 32px;
		height: 32px;
		margin-left: 6px;
		padding: 0;
		border: 0;
		border-radius: 10px;
		background: rgb(255 255 255 / 0.05);
		color: var(--ink-2);
	}
	.pick:hover {
		color: var(--ink);
		background: rgb(255 255 255 / 0.1);
	}
	.pick[aria-pressed='true'] {
		color: var(--ink);
		background: rgb(255 255 255 / 0.16);
	}
</style>
