<script lang="ts">
	import Slider from '#lib/ui/Slider.svelte';
	import Tint from '#lib/ui/Tint.svelte';
	import { DEFAULTS } from '#lib/grain/params.ts';
	import { editor } from '#lib/state/editor.svelte.ts';
	import Groups from './Groups.svelte';

	let group = $state('texture');
	const p = $derived(editor.params);
</script>

<Groups tab="grain" bind:value={group} />
{#if group === 'texture'}
	<Slider label="Amount" bind:value={p.amount} min={0} max={100} reset={DEFAULTS.amount} />
	<Slider label="Size" bind:value={p.size} min={0.5} max={12} step={0.1} digits={1} unit=" px" reset={DEFAULTS.size} hint="Size of one grain clump in image pixels" />
	<Slider label="Roughness" bind:value={p.roughness} min={0} max={100} reset={DEFAULTS.roughness} hint="From even and fine to clumpy and irregular" />
	<Slider label="Softness" bind:value={p.softness} min={0} max={100} reset={DEFAULTS.softness} hint="Softer, blurrier clumps, like motion picture film" />
	<Slider label="Colour" bind:value={p.color} min={0} max={100} reset={DEFAULTS.color} hint="From mono grain to separate grain in each colour" />
	<Tint label="Tint" bind:color={p.grainTint} bind:amount={p.grainTintAmount} resetColor={DEFAULTS.grainTint} hint="Gives the grain itself a colour" />
{:else}
	<Slider label="In shadows" bind:value={p.grainShadows} min={0} max={200} unit="%" reset={DEFAULTS.grainShadows} hint="How strong the grain is in dark areas" />
	<Slider label="In midtones" bind:value={p.grainMidtones} min={0} max={200} unit="%" reset={DEFAULTS.grainMidtones} />
	<Slider label="In highlights" bind:value={p.grainHighlights} min={0} max={200} unit="%" reset={DEFAULTS.grainHighlights} />
{/if}
