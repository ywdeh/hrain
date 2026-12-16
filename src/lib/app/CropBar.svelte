<script lang="ts">
	import { RectangleHorizontal, RectangleVertical } from '@lucide/svelte';
	import { fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { motion } from '#lib/toast.svelte.ts';
	import CropOverlay from '#lib/ui/CropOverlay.svelte';
	import { crop, RATIOS } from '#lib/state/crop.svelte.ts';
	import { editor } from '#lib/state/editor.svelte.ts';
	import { view } from '#lib/state/view.svelte.ts';

	function ratioKey(e: KeyboardEvent) {
		if (e.key === 'Enter' || e.key === 'Escape') {
			e.stopPropagation();
			(e.currentTarget as HTMLInputElement).blur();
		}
	}
</script>

{#if editor.doc && view.cropping}
	<CropOverlay rect={view.box} imgW={editor.doc.width} imgH={editor.doc.height} bind:crop={crop.draft} ratio={crop.ratio} bind:armed={crop.armed} />
	<div class="cropbar" data-glass role="toolbar" aria-label="Crop" transition:fly={{ y: -6, duration: motion(140), easing: cubicOut }}>
		<div class="seg" role="group" aria-label="Aspect ratio">
			{#each RATIOS as o}
				<button aria-pressed={crop.choice === o.id} onclick={() => crop.choose(o.id)}>{o.label}</button>
			{/each}
		</div>
		<div class="ratio" class:on={crop.choice === 'custom'} role="group" aria-label="Custom ratio">
			<input aria-label="Ratio width" inputmode="decimal" placeholder="W" bind:value={crop.w} oninput={() => crop.type()} onfocus={() => crop.focusField()} onkeydown={ratioKey} />
			<span class="colon" aria-hidden="true">:</span>
			<input aria-label="Ratio height" inputmode="decimal" placeholder="H" bind:value={crop.h} oninput={() => crop.type()} onfocus={() => crop.focusField()} onkeydown={ratioKey} />
			<button class="flip" disabled={!crop.canFlip} aria-label={crop.tall ? 'Make landscape' : 'Make portrait'} title={crop.tall ? 'Landscape' : 'Portrait'} onclick={() => crop.flip()}>
				{#if crop.tall}<RectangleVertical size={16} strokeWidth={1.9} />{:else}<RectangleHorizontal size={16} strokeWidth={1.9} />{/if}
			</button>
		</div>
		<span class="sep" aria-hidden="true"></span>
		<button class="labelled" onclick={() => crop.reset()} disabled={crop.untouched}>Reset</button>
		<button class="labelled" onclick={() => crop.cancel()}>Cancel</button>
		<button class="done" onclick={() => crop.apply()}>Done</button>
	</div>
{/if}

<style>
	.cropbar {
		position: fixed;
		top: 54px;
		left: 0;
		right: 0;
		width: fit-content;
		margin: 0 auto;
		z-index: 6;
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 6px;
		border-radius: 15px;
		background: var(--glass);
		backdrop-filter: blur(20px) saturate(1.35);
		-webkit-backdrop-filter: blur(20px) saturate(1.35);
		border: var(--stroke) solid var(--line);
		box-shadow: 0 20px 50px rgb(0 0 0 / 0.4);
		white-space: nowrap;
	}
	.cropbar .labelled {
		height: 30px;
		border-radius: 9px;
		padding: 0 11px;
	}
	.ratio {
		display: flex;
		align-items: center;
		height: 30px;
		padding: 0 3px;
		border-radius: 9px;
		background: rgb(255 255 255 / 0.055);
		color: var(--ink-3);
	}
	.ratio input {
		flex: none;
		width: 38px;
		height: 24px;
		padding: 0;
		border: 0;
		border-radius: 6px;
		background: none;
		text-align: center;
		color: var(--ink-2);
		font: inherit;
		font-variant-numeric: tabular-nums;
		outline: none;
	}
	.ratio input::placeholder {
		color: var(--ink-3);
	}
	.colon {
		flex: none;
		width: 8px;
		text-align: center;
	}
	.ratio input:hover {
		background: rgb(255 255 255 / 0.06);
	}
	.ratio input:focus {
		background: rgb(255 255 255 / 0.1);
		color: var(--ink);
	}
	.ratio.on input {
		color: var(--ink);
	}
	.flip {
		flex: none;
		display: grid;
		place-items: center;
		width: 26px;
		height: 24px;
		margin-left: 3px;
		padding: 0;
		border: 0;
		border-radius: 6px;
		background: none;
		color: var(--ink-2);
	}
	.flip:hover:not(:disabled) {
		color: var(--ink);
		background: rgb(255 255 255 / 0.08);
	}
	.flip:disabled {
		opacity: 0.35;
	}
</style>
