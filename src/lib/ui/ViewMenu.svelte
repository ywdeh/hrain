<script module lang="ts">
	export type Guides = 'off' | 'thirds' | 'golden' | 'grid' | 'centre';
	export const GUIDES: { id: Guides; label: string }[] = [
		{ id: 'off', label: 'No guides' },
		{ id: 'thirds', label: 'Rule of thirds' },
		{ id: 'golden', label: 'Golden ratio' },
		{ id: 'grid', label: 'Grid' },
		{ id: 'centre', label: 'Centre' }
	];
</script>

<script lang="ts">
	import { scale } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { Eye, Check } from '@lucide/svelte';
	import { motion } from '#lib/toast.svelte.ts';

	interface Props {
		loupe: boolean;
		histogram: boolean;
		clip: boolean;
		mono: boolean;
		guides: Guides;
	}
	let { loupe = $bindable(), histogram = $bindable(), clip = $bindable(), mono = $bindable(), guides = $bindable() }: Props = $props();

	let open = $state(false);
	let root: HTMLDivElement;
	const toggles = $derived([
		{ label: 'Loupe', key: 'L', on: loupe, flip: () => (loupe = !loupe) },
		{ label: 'Histogram', key: 'I', on: histogram, flip: () => (histogram = !histogram) },
		{ label: 'Clipping warning', key: 'J', on: clip, flip: () => (clip = !clip) },
		{ label: 'Black and white preview', key: 'M', on: mono, flip: () => (mono = !mono) }
	]);
	const active = $derived(histogram || clip || mono || guides !== 'off');
</script>

<svelte:window
	onpointerdown={(e) => open && !root.contains(e.target as Node) && (open = false)}
	onkeydown={(e) => open && e.key === 'Escape' && (open = false)}
/>

<div class="view" bind:this={root}>
	<button class="labelled" aria-haspopup="true" aria-expanded={open} aria-pressed={active} title="View options" onclick={() => (open = !open)}>
		<Eye size={17} strokeWidth={1.9} />
		<span>View</span>
	</button>
	{#if open}
		<div class="menu" role="menu" data-glass transition:scale={{ start: 0.97, duration: motion(120), easing: cubicOut }}>
			{#each toggles as t}
				<button role="menuitemcheckbox" aria-checked={t.on} class="item" onclick={t.flip}>
					<span class="tick">{#if t.on}<Check size={15} strokeWidth={2} />{/if}</span>
					<span class="name">{t.label}</span>
					<kbd>{t.key}</kbd>
				</button>
			{/each}
			<hr />
			{#each GUIDES as g}
				<button role="menuitemradio" aria-checked={guides === g.id} class="item" onclick={() => (guides = g.id)}>
					<span class="tick">{#if guides === g.id}<Check size={15} strokeWidth={2} />{/if}</span>
					<span class="name">{g.label}</span>
					{#if g.id === 'thirds'}<kbd>G</kbd>{/if}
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
		width: 260px;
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
	kbd {
		font: inherit;
		font-size: 13px;
		color: var(--ink-3);
	}
	hr {
		margin: 6px 4px;
		border: 0;
		border-top: var(--stroke) solid var(--line);
	}
	@media (max-width: 980px) {
		.labelled span {
			display: none;
		}
	}
</style>
