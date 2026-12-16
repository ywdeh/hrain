<script lang="ts">
	import Slider from '#lib/ui/Slider.svelte';
	import { editor } from '#lib/state/editor.svelte.ts';
	import Groups from './Groups.svelte';

	let group = $state('tone');
	const p = $derived(editor.params);
</script>

<Groups tab="light" bind:value={group} />
{#if group === 'tone'}
	<Slider label="Exposure" bind:value={p.exposure} min={-3} max={3} step={0.05} digits={2} reset={0} />
	<Slider label="Contrast" bind:value={p.contrast} min={-100} max={100} reset={0} />
	<Slider label="Highlights" bind:value={p.highlights} min={-100} max={100} reset={0} />
	<Slider label="Shadows" bind:value={p.shadows} min={-100} max={100} reset={0} />
	<Slider label="Whites" bind:value={p.whites} min={-100} max={100} reset={0} />
	<Slider label="Blacks" bind:value={p.blacks} min={-100} max={100} reset={0} />
{:else}
	<Slider label="Clarity" bind:value={p.clarity} min={-100} max={100} reset={0} hint="Local contrast in midtones" />
	<Slider label="Sharpen" bind:value={p.sharpen} min={0} max={100} reset={0} />
	<Slider label="Fade" bind:value={p.fade} min={0} max={100} reset={0} hint="Lifts the blacks, like a faded print" />
{/if}
