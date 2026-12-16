<script lang="ts">
	import { Lock, LockOpen } from '@lucide/svelte';
	import { slide } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { motion } from '#lib/toast.svelte.ts';
	import { layout } from '#lib/state/layout.svelte.ts';
	import { prefs } from '#lib/state/prefs.svelte.ts';
	import { view } from '#lib/state/view.svelte.ts';

	interface Props {
		floating?: boolean;
	}
	let { floating = false }: Props = $props();
	const slot = $derived(floating ? 0 : 1);
</script>

{#snippet body()}
	{#if prefs.showHisto && (floating || layout.histoInDock)}
		<div class="histo" data-glass={floating ? '' : undefined}>
			<canvas bind:this={layout.histCanvases[slot]}></canvas>
		</div>
	{/if}
	{#if prefs.showLoupe}
		<figure class="loupe" class:lifted={layout.loupeDragging && !floating} onpointerdown={(e) => layout.dragLoupe(e)}>
			<div class="lens" bind:this={layout.lensEls[slot]} style:height={floating ? undefined : `${layout.lensH}px`}><canvas></canvas></div>
			<figcaption>
				{#each [1, 2, 4] as z}
					<button aria-pressed={view.loupeZoom === z} onclick={() => (view.loupeZoom = z)}>{z * 100}%</button>
				{/each}
				<button
					class="lock"
					aria-pressed={view.lockMode !== 'follow'}
					aria-label={view.lockMode === 'follow' ? 'Pin the preview' : 'Unpin the preview'}
					title={view.lockMode === 'follow' ? 'Pin to a spot, then click the photo' : 'Follow the pointer again'}
					onclick={() => view.toggleLock()}
				>
					{#if view.lockMode !== 'follow'}<Lock size={14} strokeWidth={2} />{:else}<LockOpen size={14} strokeWidth={2} />{/if}
				</button>
			</figcaption>
		</figure>
	{/if}
{/snippet}

{#if floating}
	<div class="inspector out" class:lifted={layout.loupeDragging} role="presentation" bind:this={layout.outEl} bind:offsetHeight={layout.outH} style="left: {layout.outPos.x}px; top: {layout.outPos.y}px">
		{@render body()}
	</div>
{:else}
	<div class="inspector" bind:offsetHeight={layout.inspH} transition:slide|global={{ duration: motion(140), easing: cubicOut }}>
		{@render body()}
	</div>
{/if}

<style>
	.inspector {
		flex: none;
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px 22px 0;
	}
	.inspector.out {
		position: fixed;
		width: 280px;
		padding: 0;
		z-index: 30;
	}
	.inspector.out.lifted {
		z-index: 41;
		opacity: 0.92;
	}
	.inspector.out.lifted .loupe {
		cursor: grabbing;
		box-shadow: 0 0 0 var(--stroke) var(--line), 0 30px 80px rgb(0 0 0 / 0.55);
	}
	.inspector.out .histo {
		border-radius: 16px;
		background: var(--glass);
		border: var(--stroke) solid var(--line);
	}
	.inspector.out .loupe figcaption {
		padding: 6px 8px 8px;
		background: var(--glass);
		border-radius: 0 0 16px 16px;
	}
	.inspector.out .loupe {
		border-radius: 16px;
		box-shadow: 0 0 0 var(--stroke) var(--line), 0 18px 50px rgb(0 0 0 / 0.35);
	}
	.histo {
		position: relative;
		height: 84px;
		padding: 8px;
		border-radius: 12px;
		background: rgb(255 255 255 / 0.05);
	}
	.histo canvas {
		display: block;
		width: 100%;
		height: 100%;
		border-radius: 6px;
	}
	.loupe {
		position: relative;
		z-index: 2;
		margin: 0;
		border-radius: 12px;
		overflow: hidden;
		cursor: grab;
	}
	.loupe.lifted {
		z-index: 40;
		opacity: 0.92;
		box-shadow: 0 30px 80px rgb(0 0 0 / 0.55);
		cursor: grabbing;
	}
	.lens {
		width: 100%;
		height: 200px;
	}
	.lens canvas {
		display: block;
		width: 100%;
		height: 100%;
	}
	.loupe:active {
		cursor: grabbing;
	}
	.loupe figcaption {
		display: flex;
		gap: 2px;
		padding: 8px 0 0;
	}
	.loupe figcaption button {
		border: 0;
		background: none;
		color: var(--ink-2);
		font-size: 12px;
		padding: 2px 7px;
		border-radius: 5px;
		font-variant-numeric: tabular-nums;
	}
	.loupe figcaption .lock {
		display: grid;
		place-items: center;
		width: 26px;
		padding: 0;
	}
	.loupe figcaption button[aria-pressed='true'] {
		color: var(--ink);
		background: rgb(255 255 255 / 0.12);
	}
</style>
