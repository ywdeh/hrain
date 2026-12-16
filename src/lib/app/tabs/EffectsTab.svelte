<script lang="ts">
	import Slider from '#lib/ui/Slider.svelte';
	import { editor } from '#lib/state/editor.svelte.ts';
	import Groups from './Groups.svelte';

	let group = $state('glow');
	const p = $derived(editor.params);
</script>

<Groups tab="glow" bind:value={group} />
{#if group === 'glow'}
	<Slider label="Bloom" bind:value={p.bloom} min={0} max={100} reset={0} hint="Soft light spilling from bright areas" />
	<Slider label="Halation" bind:value={p.halation} min={0} max={100} reset={0} hint="Red-orange glow around highlights, like film" />
	<Slider label="Size" bind:value={p.glowSize} min={0} max={100} reset={50} hint="How far bloom and halation spread" />
	<Slider label="Threshold" bind:value={p.glowThreshold} min={0} max={100} reset={55} hint="How bright light must be to glow" />
{:else if group === 'leak'}
	<Slider label="Amount" bind:value={p.leak} min={0} max={100} reset={0} hint="Warm light bleeding in from the edge" />
	<Slider label="Position" bind:value={p.leakPosition} min={0} max={100} reset={12} hint="Where around the frame the leak comes from" />
{:else}
	<Slider label="Chromatic aberration" bind:value={p.aberration} min={0} max={100} reset={0} hint="Red and blue fringes toward the edges" />
	<Slider label="Edge softness" bind:value={p.edgeSoftness} min={0} max={100} reset={0} hint="Lens blur toward the corners" />
	<Slider label="Fisheye" bind:value={p.fisheye} min={0} max={100} reset={0} hint="Bulges the middle like a wide lens" />
	<Slider label="Vignette" bind:value={p.vignette} min={-100} max={100} reset={0} hint="Darkens or lightens the corners" />
{/if}
