<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { motion } from '#lib/toast.svelte.ts';
	import ColorPicker from './ColorPicker.svelte';

	interface Props {
		max: number;
		oncreate: (w: number, h: number, color: string) => void;
		oncancel: () => void;
	}
	let { max, oncreate, oncancel }: Props = $props();

	const SIZES = [
		{ label: '3:2', w: 3000, h: 2000 },
		{ label: '4:5', w: 2160, h: 2700 },
		{ label: '1:1', w: 2048, h: 2048 },
		{ label: '16:9', w: 3840, h: 2160 }
	];
	const TONES = [
		{ label: 'Grey', c: '#808080' },
		{ label: 'Black', c: '#000000' },
		{ label: 'White', c: '#ffffff' }
	];

	let w = $state('3000');
	let h = $state('2000');
	let color = $state('#808080');
	let box: HTMLDivElement;
	const id = $props.id();

	const num = (s: string) => Math.round(Number(s.replace(',', '.')));
	const valid = $derived(num(w) >= 16 && num(h) >= 16 && num(w) <= max && num(h) <= max);

	onMount(() => box.querySelector<HTMLInputElement>('input')?.focus());

	function create() {
		if (valid) oncreate(num(w), num(h), color);
	}

	function onkey(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			oncancel();
		} else if (e.key === 'Enter' && box.contains(document.activeElement) && (document.activeElement as HTMLElement).tagName === 'INPUT') {
			e.preventDefault();
			create();
		}
	}
</script>

<svelte:window onkeydown={onkey} />

<div class="scrim" role="presentation" transition:fade={{ duration: motion(110) }} onpointerdown={(e) => e.target === e.currentTarget && oncancel()}>
	<div class="box" role="dialog" aria-modal="true" aria-labelledby="{id}-t" bind:this={box} data-glass>
		<h2 id="{id}-t">New canvas</h2>

		<div class="row">
			<span class="label">Size</span>
			<div class="dims">
				<input aria-label="Width" inputmode="numeric" bind:value={w} />
				<span aria-hidden="true">×</span>
				<input aria-label="Height" inputmode="numeric" bind:value={h} />
			</div>
		</div>
		<div class="chips" role="group" aria-label="Size presets">
			{#each SIZES as s}
				<button aria-pressed={num(w) === s.w && num(h) === s.h} onclick={() => ((w = String(s.w)), (h = String(s.h)))}>{s.label}</button>
			{/each}
		</div>

		<div class="row">
			<span class="label">Fill</span>
			<div class="fill">
				{#each TONES as t}
					<button class="tone" aria-pressed={color.toLowerCase() === t.c} onclick={() => (color = t.c)}>{t.label}</button>
				{/each}
				<ColorPicker bind:color label="Fill colour" />
			</div>
		</div>

		<p class="note">Grey shows grain best. Black and white hide it in the darkest and brightest areas</p>

		<div class="actions">
			<button class="plain" onclick={oncancel}>Cancel</button>
			<button class="primary" disabled={!valid} onclick={create}>Create</button>
		</div>
	</div>
</div>

<style>
	.scrim {
		position: fixed;
		inset: 0;
		display: grid;
		place-items: center;
		background: rgb(8 8 8 / 0.45);
		z-index: 50;
	}
	.box {
		position: relative;
		display: grid;
		gap: 14px;
		width: min(400px, calc(100vw - 48px));
		padding: 22px 22px 18px;
		border-radius: 16px;
		background: var(--glass-strong);
		backdrop-filter: blur(20px) saturate(1.3);
		-webkit-backdrop-filter: blur(20px) saturate(1.3);
		border: var(--stroke) solid var(--line);
		box-shadow: 0 30px 80px rgb(0 0 0 / 0.55);
	}
	h2 {
		margin: 0 0 4px;
		font-size: 15px;
		font-weight: 600;
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.label {
		color: var(--ink-2);
	}
	.dims {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--ink-3);
	}
	.dims input {
		width: 76px;
		height: 32px;
		padding: 0 10px;
		border: 0;
		border-radius: 9px;
		background: rgb(255 255 255 / 0.07);
		color: var(--ink);
		text-align: center;
		font-variant-numeric: tabular-nums;
	}
	.chips,
	.fill {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.chips button,
	.tone {
		height: 30px;
		padding: 0 12px;
		border: 0;
		border-radius: 9px;
		background: rgb(255 255 255 / 0.05);
		color: var(--ink-2);
	}
	.chips button {
		flex: 1;
	}
	.chips button:hover,
	.tone:hover {
		color: var(--ink);
		background: rgb(255 255 255 / 0.09);
	}
	.chips button[aria-pressed='true'],
	.tone[aria-pressed='true'] {
		color: var(--ink);
		background: rgb(255 255 255 / 0.14);
	}
	.note {
		margin: 0;
		font-size: 13px;
		color: var(--ink-3);
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 4px;
	}
	.actions button {
		border: 0;
		border-radius: 9px;
		padding: 8px 14px;
		background: rgb(255 255 255 / 0.07);
		color: var(--ink);
	}
	.actions button:hover {
		background: rgb(255 255 255 / 0.12);
	}
	.actions .primary {
		background: var(--ink);
		color: #161616;
		font-weight: 600;
	}
	.actions .primary:hover {
		background: #fff;
	}
	.actions .primary:disabled {
		opacity: 0.4;
	}
	button:focus-visible,
	input:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
</style>
