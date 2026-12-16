<script lang="ts">
	import { ChevronLeft, ChevronRight } from '@lucide/svelte';
	import { drag } from '#lib/core/drag.ts';
	import { TITLE_H } from '#lib/core/geometry.ts';
	import { editor } from '#lib/state/editor.svelte.ts';
	import { prefs } from '#lib/state/prefs.svelte.ts';
	import { ui } from '#lib/state/ui.svelte.ts';
	import { view } from '#lib/state/view.svelte.ts';
	import { compositor } from './compositor.svelte.ts';

	function dragSplit(e: PointerEvent) {
		if (e.button !== 0) return;
		e.preventDefault();
		const move = (ev: PointerEvent) => (ui.splitAt = Math.min(1, Math.max(0, (ev.clientX - view.box.left) / view.box.width)));
		drag(e, { threshold: 0, grab: false, capture: e.currentTarget as Element, onMove: move });
		move(e);
	}

	const top = $derived(Math.max(TITLE_H, view.box.top));
	const height = $derived(Math.min(window.innerHeight, view.box.top + view.box.height) - top);
</script>

{#if editor.doc && ui.splitView && !view.cropping}
	<div
		class="split"
		style="left: {view.box.left + ui.splitAt * view.box.width}px; top: {top}px; height: {height}px"
		role="slider"
		tabindex="0"
		aria-label="Before and after divider"
		aria-valuemin={0}
		aria-valuemax={100}
		aria-valuenow={Math.round(ui.splitAt * 100)}
		onpointerdown={dragSplit}
		onkeydown={(e) => {
			if (e.key === 'ArrowLeft') ui.splitAt = Math.max(0, ui.splitAt - 0.02);
			if (e.key === 'ArrowRight') ui.splitAt = Math.min(1, ui.splitAt + 0.02);
		}}
	>
		<span class="line"></span>
		<span class="grip"><ChevronLeft size={14} strokeWidth={2.2} /><ChevronRight size={14} strokeWidth={2.2} /></span>
	</div>
{/if}

{#if editor.doc && prefs.showLoupe && view.lockMode !== 'follow' && !view.cropping}
	<div class="lock-mark" class:placing={view.lockMode === 'placing'} bind:this={compositor.lockEl} aria-hidden="true"></div>
{/if}

{#if editor.doc && prefs.guides !== 'off'}
	<div class="guides" bind:this={compositor.guidesEl} aria-hidden="true">
		<svg viewBox="0 0 100 100" preserveAspectRatio="none">
			{#if prefs.guides === 'thirds'}
				<path d="M33.333 0V100M66.667 0V100M0 33.333H100M0 66.667H100" />
			{:else if prefs.guides === 'golden'}
				<path d="M38.2 0V100M61.8 0V100M0 38.2H100M0 61.8H100" />
			{:else if prefs.guides === 'grid'}
				<path d="M16.667 0V100M33.333 0V100M50 0V100M66.667 0V100M83.333 0V100M0 16.667H100M0 33.333H100M0 50H100M0 66.667H100M0 83.333H100" />
			{:else}
				<path d="M50 0V100M0 50H100" />
			{/if}
		</svg>
	</div>
{/if}

<style>
	.split {
		position: fixed;
		z-index: 1;
		width: 28px;
		margin-left: -14px;
		cursor: ew-resize;
		touch-action: none;
		outline: none;
	}
	.line {
		position: absolute;
		left: 13px;
		top: 0;
		bottom: 0;
		width: 2px;
		background: rgb(255 255 255 / 0.85);
	}
	.grip {
		position: absolute;
		left: 50%;
		top: 50%;
		display: flex;
		align-items: center;
		width: 28px;
		height: 36px;
		margin: -18px 0 0 -14px;
		justify-content: center;
		border-radius: 10px;
		background: #dcdcdc;
		color: #161616;
	}
	.grip :global(svg) {
		margin: 0 -3px;
	}
	.split:focus-visible .grip {
		outline: 2px solid var(--focus);
		outline-offset: 0;
	}
	.lock-mark {
		position: fixed;
		left: 0;
		top: 0;
		z-index: 1;
		border: 2px solid rgb(255 255 255 / 0.85);
		border-radius: 4px;
		box-shadow: 0 0 0 1px rgb(0 0 0 / 0.35);
		pointer-events: none;
	}
	.lock-mark.placing {
		border-style: dashed;
	}
	.guides {
		position: fixed;
		left: 0;
		top: 0;
		pointer-events: none;
		z-index: 1;
	}
	.guides svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.guides path {
		fill: none;
		stroke: rgb(255 255 255 / 0.4);
		stroke-width: 2;
		vector-effect: non-scaling-stroke;
		filter: drop-shadow(0 0 1px rgb(0 0 0 / 0.6));
	}
</style>
