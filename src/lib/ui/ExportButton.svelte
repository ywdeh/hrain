<script lang="ts">
	import { scale } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { Download, ChevronDown, Check, LoaderCircle } from '@lucide/svelte';
	import { motion } from '#lib/toast.svelte.ts';

	type Format = 'jpeg' | 'png';
	interface Props {
		format: Format;
		quality: number;
		busy: boolean;
		done: boolean;
		disabled: boolean;
		onexport: () => void;
	}
	let { format = $bindable(), quality, busy, done, disabled, onexport }: Props = $props();

	let open = $state(false);
	let root: HTMLDivElement;
	const options: { id: Format; label: string; note: string }[] = $derived([
		{ id: 'jpeg', label: 'JPG', note: `Quality ${quality}` },
		{ id: 'png', label: 'PNG', note: 'Lossless' }
	]);
</script>

<svelte:window
	onpointerdown={(e) => open && !root.contains(e.target as Node) && (open = false)}
	onkeydown={(e) => open && e.key === 'Escape' && (open = false)}
/>

<div class="export" bind:this={root}>
	<button class="go" {disabled} onclick={onexport} title="Export as {format === 'jpeg' ? 'JPG' : 'PNG'} (Ctrl+S)">
		<span class="glyph">
			{#if busy}<LoaderCircle size={16} strokeWidth={2} class="spin" />{:else if done}<Check size={16} strokeWidth={2.2} />{:else}<Download size={16} strokeWidth={2} />{/if}
		</span>
		<span>Export</span>
	</button>
	<button class="fmt" aria-haspopup="true" aria-expanded={open} aria-label="Export format" title="Format" onclick={() => (open = !open)}>
		<span class="stack">
			<span class:shown={format === 'jpeg'} aria-hidden={format !== 'jpeg'}>JPG</span>
			<span class:shown={format === 'png'} aria-hidden={format !== 'png'}>PNG</span>
		</span>
		<ChevronDown size={14} strokeWidth={2} />
	</button>
	{#if open}
		<div class="menu" role="menu" data-glass transition:scale={{ start: 0.97, duration: motion(120), easing: cubicOut }}>
			{#each options as o}
				<button role="menuitemradio" aria-checked={format === o.id} class="item" onclick={() => { format = o.id; open = false; }}>
					<span class="tick">{#if format === o.id}<Check size={15} strokeWidth={2} />{/if}</span>
					<span class="name">{o.label}</span>
					<span class="note">{o.note}</span>
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.glyph {
		display: grid;
		width: 16px;
		height: 16px;
	}
	.glyph :global(.spin) {
		animation: spin 0.8s linear infinite;
	}
	@keyframes spin {
		to {
			rotate: 360deg;
		}
	}
	.stack {
		display: grid;
		justify-items: center;
	}
	.stack > span {
		grid-area: 1 / 1;
		visibility: hidden;
	}
	.stack > .shown {
		visibility: visible;
	}
	.export {
		position: relative;
		display: flex;
		align-items: center;
		height: 30px;
		gap: 2px;
	}
	.go,
	.fmt {
		display: flex;
		align-items: center;
		height: 100%;
		border: 0;
		background: var(--ink);
		color: #161616;
		font-weight: 600;
	}
	.go {
		gap: 7px;
		padding: 0 12px 0 11px;
		border-radius: 9px 4px 4px 9px;
	}
	.fmt {
		gap: 4px;
		padding: 0 8px 0 9px;
		border-radius: 4px 9px 9px 4px;
		font-size: 13px;
		letter-spacing: 0.02em;
	}
	.go:hover:not(:disabled),
	.fmt:hover,
	.fmt[aria-expanded='true'] {
		background: #fff;
	}
	.go:disabled {
		opacity: 0.4;
	}
	.export button:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.menu {
		position: absolute;
		top: calc(100% + 8px);
		right: 0;
		transform-origin: top right;
		width: 210px;
		padding: 6px;
		border-radius: 14px;
		background: var(--glass-strong);
		backdrop-filter: blur(20px) saturate(1.3);
		-webkit-backdrop-filter: blur(20px) saturate(1.3);
		border: var(--stroke) solid var(--line);
		box-shadow: 0 20px 60px rgb(0 0 0 / 0.5);
		z-index: 30;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		padding: 7px 8px;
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
		width: 16px;
	}
	.name {
		font-weight: 520;
	}
	.note {
		margin-left: auto;
		color: var(--ink-3);
		font-size: 13px;
	}
</style>
