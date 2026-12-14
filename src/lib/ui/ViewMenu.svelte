<script module lang="ts">
	export type Guides = 'off' | 'thirds' | 'golden' | 'grid' | 'centre';
	export const GUIDES: { id: Guides; label: string; tip?: string }[] = [
		{ id: 'off', label: 'No guides' },
		{ id: 'thirds', label: 'Rule of thirds', tip: 'Put the horizon on a line and the subject where two lines cross.' },
		{ id: 'golden', label: 'Golden ratio', tip: 'Like thirds but closer to the middle, for a calmer, more balanced frame.' },
		{ id: 'grid', label: 'Grid', tip: 'Check that horizons and buildings are level and straight.' },
		{ id: 'centre', label: 'Centre', tip: 'Line up symmetrical shots and centred subjects.' }
	];
</script>

<script lang="ts">
	import { scale } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { Check, Info } from '@lucide/svelte';
	import { motion } from '#lib/toast.svelte.ts';
	import { keys } from '#lib/keys.svelte.ts';

	interface Props {
		loupe: boolean;
		histogram: boolean;
		clip: boolean;
		mono: boolean;
		split: boolean;
		guides: Guides;
	}
	let { loupe = $bindable(), histogram = $bindable(), clip = $bindable(), mono = $bindable(), split = $bindable(), guides = $bindable() }: Props = $props();

	let open = $state(false);
	let root: HTMLDivElement;
	const toggles = $derived([
		{ label: 'Before and after', key: keys.split, on: split, flip: () => (split = !split), tip: `Drag the divider across the photo. The left side is the original, the right side has your edits. Hold ${keys.compare || '\\'} to see the whole original.` },
		{ label: 'Preview', key: keys.loupe, on: loupe, flip: () => (loupe = !loupe), tip: 'Shows the grain up close while the photo fits the window. Judge grain here, not in the zoomed-out view. Drag it into the panel or to any corner.' },
		{ label: 'Histogram', key: keys.histogram, on: histogram, flip: () => (histogram = !histogram), tip: 'Tones from black on the left to white on the right. A tall spike pressed against either edge means detail is being lost there.' },
		{ label: 'Clipping warning', key: keys.clipping, on: clip, flip: () => (clip = !clip), tip: 'Red marks blown-out highlights, blue marks crushed blacks. Pull Whites or Highlights down until the red goes away.' },
		{ label: 'Black and white preview', key: keys.mono, on: mono, flip: () => (mono = !mono), tip: 'Hides colour so you can judge contrast and grain on their own. It does not change the export.' }
	]);
	const active = $derived(split || histogram || clip || mono || guides !== 'off');
</script>

<svelte:window
	onpointerdown={(e) => open && !root.contains(e.target as Node) && (open = false)}
	onkeydown={(e) => open && e.key === 'Escape' && (open = false)}
/>

<div class="view" bind:this={root}>
	<button class="labelled" aria-haspopup="true" aria-expanded={open} aria-pressed={active} onclick={() => (open = !open)}>
		<span>View</span>
	</button>
	{#if open}
		<div class="menu" role="menu" data-tip-out data-glass transition:scale={{ start: 0.97, duration: motion(120), easing: cubicOut }}>
			{#each toggles as t}
				<button role="menuitemcheckbox" aria-checked={t.on} class="item" onclick={t.flip}>
					<span class="tick">{#if t.on}<Check size={15} strokeWidth={2} />{/if}</span>
					<span class="name">{t.label}</span>
					<span class="help" data-tip={t.tip} aria-label={t.tip}><Info size={14} strokeWidth={1.9} /></span>
					<kbd>{t.key}</kbd>
				</button>
			{/each}
			<hr />
			{#each GUIDES as g}
				<button role="menuitemradio" aria-checked={guides === g.id} class="item" onclick={() => (guides = g.id)}>
					<span class="tick">{#if guides === g.id}<Check size={15} strokeWidth={2} />{/if}</span>
					<span class="name">{g.label}</span>
					{#if g.tip}<span class="help" data-tip={g.tip} aria-label={g.tip}><Info size={14} strokeWidth={1.9} /></span>{/if}
					<kbd class:blank={g.id !== 'thirds'}>{g.id === 'thirds' ? keys.guides : ''}</kbd>
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.view {
		position: relative;
	}
	.labelled {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		height: 30px;
		padding: 0 10px 0 8px;
		border: 0;
		border-radius: 8px;
		background: none;
		color: var(--ink-2);
		font-weight: 520;
		font-variation-settings: 'wght' 520;
		white-space: nowrap;
	}
	.labelled:hover,
	.labelled[aria-expanded='true'] {
		color: var(--ink);
		background: rgb(255 255 255 / 0.06);
	}
	.labelled[aria-pressed='true'] {
		color: var(--ink);
	}
	.menu {
		position: absolute;
		top: calc(100% + 8px);
		right: 0;
		width: 292px;
		padding: 6px;
		border-radius: 14px;
		background: var(--glass-strong);
		backdrop-filter: blur(20px) saturate(1.3);
		-webkit-backdrop-filter: blur(20px) saturate(1.3);
		border: var(--stroke) solid var(--line);
		box-shadow: 0 20px 60px rgb(0 0 0 / 0.5);
		transform-origin: top right;
		z-index: 30;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		height: 34px;
		padding: 0 10px 0 8px;
		border: 0;
		border-radius: 8px;
		background: none;
		color: var(--ink);
		text-align: left;
	}
	.item:hover {
		background: rgb(255 255 255 / 0.07);
	}
	.tick {
		display: grid;
		place-items: center;
		width: 18px;
	}
	.name {
		flex: 1;
	}
	.help {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 6px;
		color: var(--ink-3);
		opacity: 0.7;
	}
	.item:hover .help {
		opacity: 1;
	}
	.help:hover {
		color: var(--ink);
		background: rgb(255 255 255 / 0.08);
	}
	kbd.blank {
		visibility: hidden;
	}
	kbd {
		min-width: 14px;
		text-align: right;
		font: inherit;
		font-size: 12px;
		color: var(--ink-3);
	}
	hr {
		margin: 6px 4px;
		border: 0;
		border-top: var(--stroke) solid var(--rule);
	}
	@media (max-width: 980px) {
		.labelled span {
			display: none;
		}
	}
</style>
