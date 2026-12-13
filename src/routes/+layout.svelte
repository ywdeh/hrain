<script lang="ts">
	import '@fontsource-variable/instrument-sans/wdth.css';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Hrain</title>
</svelte:head>

{@render children()}

<style>
	:global(:root) {
		--bg: #141414;
		--glass: rgb(26 26 26 / 0.62);
		--bg-solid: #1e1e1e;
		--line: rgb(255 255 255 / 0.07);
		--ink: #ececec;
		--ink-2: #8f8f8f;
		--ink-3: #5c5c5c;
		--rule: rgb(255 255 255 / 0.12);
		--panel: #ececec;
		--focus: #7ea6e0;
		--font: 'Instrument Sans Variable', system-ui, sans-serif;
		color-scheme: dark;
	}
	:global(html, body) {
		margin: 0;
		height: 100%;
		overflow: hidden;
		background: var(--bg);
		color: var(--ink);
		font: 400 13.5px/1.45 var(--font);
		font-stretch: 96%;
		-webkit-font-smoothing: antialiased;
	}
	:global(*, *::before, *::after) {
		box-sizing: border-box;
	}
	:global(button) {
		font: inherit;
		color: inherit;
		cursor: default;
	}

	:global(html) {
		user-select: none;
		-webkit-user-select: none;
		cursor: default;
		-webkit-tap-highlight-color: transparent;
	}
	:global(input[type='text'], input[type='number'], input:not([type])) {
		user-select: text;
		-webkit-user-select: text;
		cursor: text;
	}
	:global(img, svg) {
		-webkit-user-drag: none;
	}
	:global(:focus-visible) {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
</style>
