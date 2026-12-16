<script lang="ts">
	import type { Snippet } from 'svelte';
	import { editor } from '#lib/state/editor.svelte.ts';
	import { layout } from '#lib/state/layout.svelte.ts';
	import { ui } from '#lib/state/ui.svelte.ts';
	import type { Win } from '#lib/state/columns.ts';

	interface Props {
		win: Win;
		label: string;
		fill: boolean;
		children: Snippet;
	}
	let { win, label, fill, children }: Props = $props();

	let el = $state<HTMLElement>();
	$effect(() => {
		if (!el) return;
		if (win === 'dock') layout.dockEl = el;
		else layout.layerEl = el;
	});

	const box = $derived(layout.shape[win]);
	const idle = $derived(!editor.doc || ui.panelsHidden);
</script>

<section
	class="win {win} side-{layout.places[win].side}"
	class:pinned={box?.pinned}
	class:fill
	class:follow={box?.follow}
	class:glide={layout.glide}
	class:idle
	inert={idle}
	bind:this={el}
	aria-label={label}
	data-glass
	data-drag
>
	{@render children()}
</section>

<style>
	.win {
		position: fixed;
		z-index: 2;
		top: 62px;
		width: 348px;
		display: flex;
		flex-direction: column;
		border-radius: 20px;
		background: var(--glass);
		backdrop-filter: blur(20px) saturate(1.35);
		-webkit-backdrop-filter: blur(20px) saturate(1.35);
		border: var(--stroke) solid var(--line);
		box-shadow: 0 24px 60px rgb(0 0 0 / 0.4);
		--hx: 0px;
		--hy: 0px;
		--hw: 0px;
		--hh: 0px;
		--hole: linear-gradient(#000, #000);
		mask-image: linear-gradient(#000, #000), var(--hole);
		mask-size: 100000px 100000px, var(--hw) var(--hh);
		mask-position: -50000px -50000px, var(--hx) var(--hy);
		mask-repeat: no-repeat;
		mask-composite: exclude;
		mask-clip: no-clip;
		transition:
			opacity 0.16s ease-out,
			visibility 0s;
	}
	.win.idle {
		opacity: 0;
		visibility: hidden;
	}
	.win.side-left {
		left: 20px;
	}
	.win.side-right {
		right: 20px;
	}
	.win.glide {
		transition:
			top 0.16s cubic-bezier(0.2, 0.8, 0.2, 1),
			height 0.16s cubic-bezier(0.2, 0.8, 0.2, 1),
			opacity 0.16s ease-out,
			visibility 0s;
	}
	.win :global(:not([data-drag])) {
		cursor: default;
	}
	.win.pinned {
		border-radius: 0;
		box-shadow: none;
		border-color: transparent;
	}
	.win.pinned.side-left {
		left: 0;
		border-right-color: var(--rule);
	}
	.win.pinned.side-right {
		right: 0;
		border-left-color: var(--rule);
	}
	.win.pinned.follow {
		border-top-color: var(--rule);
	}
	:global(.moving) {
		cursor: grabbing;
		opacity: 0.88;
		box-shadow: 0 30px 80px rgb(0 0 0 / 0.55);
		z-index: 40;
	}
</style>
