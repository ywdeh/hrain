<script lang="ts">
	import { onMount } from 'svelte';
	import favicon from '#lib/assets/favicon.png';
	import '#lib/ui/controls.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	onMount(() => {
		const size = 160;
		const c = document.createElement('canvas');
		c.width = c.height = size;
		const ctx = c.getContext('2d');
		if (!ctx) return;
		const img = ctx.createImageData(size, size);
		for (let i = 0; i < img.data.length; i += 4) {
			const n = (Math.random() + Math.random() + Math.random()) / 3;
			const v = Math.round(n * 255);
			img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
			img.data[i + 3] = 255;
		}
		ctx.putImageData(img, 0, 0);
		document.documentElement.style.setProperty('--noise', `url(${c.toDataURL('image/png')})`);
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>hrain</title>
</svelte:head>

{@render children()}

<style>
	:global(:root) {
		--bg: #141414;
		--glass: rgb(24 24 24 / 0.96);
		--glass-strong: rgb(28 28 28 / 0.98);
		--bg-solid: #1e1e1e;
		--line: transparent;
		--stroke: 2px;
		--ink: #ececec;
		--ink-2: #a8a8a8;
		--ink-3: #767676;
		--rule: rgb(255 255 255 / 0.08);
		--panel: #ececec;
		--focus: rgb(255 255 255 / 0.32);
		--font: 'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif;
		color-scheme: dark;
	}
	:global(html, body) {
		margin: 0;
		height: 100%;
		overflow: hidden;
		background: var(--bg);
		color: var(--ink);
		font: 430 14px/20px var(--font);
		font-variation-settings: 'wght' 430;
		font-optical-sizing: auto;
		text-rendering: optimizeLegibility;
	}
	:global(*, *::before, *::after) {
		box-sizing: border-box;
		corner-shape: squircle;
	}
	:global(button) {
		padding: 0;
		font: inherit;
		color: inherit;
		cursor: default;
	}
	@media (prefers-reduced-motion: reduce) {
		:global(*, *::before, *::after) {
			transition-duration: 0s !important;
			animation-duration: 0s !important;
		}
	}

	:global(html) {
		text-transform: lowercase;
		user-select: none;
		-webkit-user-select: none;
		cursor: default;
		-webkit-tap-highlight-color: transparent;
		overscroll-behavior: none;
	}
	:global(button) {
		text-transform: inherit;
	}
	:global(html button.icon:active:not(:disabled), html button.labelled:active:not(:disabled), html .seg button:active, html button.ghost:active:not(:disabled), html button.app:active, html button.tab:active, html button.item:active:not(:disabled), html .win button:active, html .tile:active, html .rthumb:active) {
		background: rgb(255 255 255 / 0.04);
		color: var(--ink-2);
	}
	:global(html button.done:active) {
		background: #c8c8c8;
	}
	:global(html .win .close:active) {
		background: #8f2218;
		color: #fff;
	}
	:global(kbd) {
		text-transform: uppercase;
	}
	:global([data-keep-case]) {
		text-transform: none;
	}
	:global(input[type='text'], input[type='number'], input:not([type])) {
		user-select: text;
		-webkit-user-select: text;
		cursor: text;
	}
	:global([data-glass]) {
		isolation: isolate;
	}
	:global(html.mica),
	:global(html.mica body) {
		background: linear-gradient(to bottom, transparent 42px, var(--bg) 42px);
	}
	:global(html.mica .titlebar) {
		background: transparent;
		backdrop-filter: none;
		-webkit-backdrop-filter: none;
	}
	:global(html.mica canvas.gl) {
		clip-path: inset(42px 0 0 0);
	}
	:global([data-glass]::after) {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
		background-image: var(--noise);
		background-size: 160px 160px;
		mix-blend-mode: overlay;
		opacity: 0.15;
		pointer-events: none;
		z-index: 1;
	}
	:global(img, svg) {
		-webkit-user-drag: none;
	}
	:global(:focus-visible) {
		outline: 2px solid var(--focus);
		outline-offset: 0;
	}
	:global(:focus:not(:focus-visible)) {
		outline: none;
	}
	:global(::selection) {
		background: rgb(255 255 255 / 0.22);
		color: inherit;
	}
	:global(input, textarea, select) {
		font: inherit;
		color: inherit;
		caret-color: var(--ink);
	}
	:global(input::placeholder) {
		color: var(--ink-3);
		opacity: 1;
	}
</style>
