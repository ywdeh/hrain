<script lang="ts">
	import { layout } from '#lib/state/layout.svelte.ts';

	const pin = $derived(layout.moving ? layout.moving.to[layout.moving.win] : null);
</script>

{#if layout.moving && pin}
	<div class="pin-zone left" class:on={pin.slot === 'full' && pin.side === 'left'} aria-hidden="true"></div>
	<div class="pin-zone right" class:on={pin.slot === 'full' && pin.side === 'right'} aria-hidden="true"></div>
	<div
		class="drop-label"
		style="transform: translate3d({Math.min(layout.dragXY.x + 18, layout.viewW - 170)}px, {Math.min(layout.dragXY.y + 20, layout.viewH - 40)}px, 0)"
		aria-hidden="true"
	>
		{layout.dragLabel}
	</div>
{/if}
{#each layout.ghosts as g}
	<div class="ghost" class:lead={g.lead} style={g.style} aria-hidden="true"></div>
{/each}
{#if layout.loupeDrop}
	{@const r = layout.loupeDrop}
	<div class="ghost" style="left: {r.left}px; top: {r.top}px; width: {r.width}px; height: {r.height}px" aria-hidden="true"></div>
{/if}

<style>
	.pin-zone {
		position: fixed;
		top: 42px;
		bottom: 0;
		width: 96px;
		z-index: 1;
		pointer-events: none;
		background: rgb(255 255 255 / 0.03);
		transition: background-color 0.12s ease-out;
		animation: ghost-in 0.12s ease-out;
	}
	.pin-zone.left {
		left: 0;
	}
	.pin-zone.right {
		right: 0;
	}
	.pin-zone.on {
		background: rgb(255 255 255 / 0.07);
	}
	.drop-label {
		position: fixed;
		left: 0;
		top: 0;
		z-index: 80;
		padding: 6px 11px;
		border-radius: 10px;
		background: rgb(56 56 56);
		color: var(--ink);
		font-size: 13px;
		white-space: nowrap;
		pointer-events: none;
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.4);
	}
	.ghost {
		position: fixed;
		z-index: 2;
		border-radius: 20px;
		border: 1px solid rgb(255 255 255 / 0.4);
		background: rgb(255 255 255 / 0.07);
		pointer-events: none;
		transition:
			top 0.14s cubic-bezier(0.2, 0.8, 0.2, 1),
			bottom 0.14s cubic-bezier(0.2, 0.8, 0.2, 1),
			left 0.14s cubic-bezier(0.2, 0.8, 0.2, 1),
			right 0.14s cubic-bezier(0.2, 0.8, 0.2, 1),
			width 0.14s cubic-bezier(0.2, 0.8, 0.2, 1),
			height 0.14s cubic-bezier(0.2, 0.8, 0.2, 1);
		animation: ghost-in 0.12s ease-out;
	}
	.ghost.lead {
		border-color: rgb(255 255 255 / 0.55);
		background: rgb(255 255 255 / 0.1);
	}
	@keyframes ghost-in {
		from {
			opacity: 0;
		}
	}
</style>
