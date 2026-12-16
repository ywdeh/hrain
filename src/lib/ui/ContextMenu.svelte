<script module lang="ts">
	export interface MenuItem {
		label: string;
		key?: string;
		danger?: boolean;
		disabled?: boolean;
		rule?: boolean;
		run?: () => void;
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { scale } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { motion } from '#lib/toast.svelte.ts';

	interface Props {
		x: number;
		y: number;
		items: MenuItem[];
		onclose: () => void;
	}
	let { x, y, items, onclose }: Props = $props();

	let el = $state<HTMLDivElement>();
	let pos = $state({ left: 0, top: 0 });

	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}

	onMount(() => {
		const r = el!.getBoundingClientRect();
		pos = { left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)), top: Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) };
		el!.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
		const away = (e: Event) => {
			if (!el?.contains(e.target as Node)) onclose();
		};
		const esc = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				e.stopPropagation();
				onclose();
			}
		};
		window.addEventListener('pointerdown', away, true);
		window.addEventListener('keydown', esc, true);
		window.addEventListener('blur', onclose);
		window.addEventListener('resize', onclose);
		return () => {
			window.removeEventListener('pointerdown', away, true);
			window.removeEventListener('keydown', esc, true);
			window.removeEventListener('blur', onclose);
			window.removeEventListener('resize', onclose);
		};
	});

	function nav(e: KeyboardEvent) {
		if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
		e.preventDefault();
		const list = [...el!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
		const i = list.indexOf(document.activeElement as HTMLButtonElement);
		list[(i + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length]?.focus();
	}
</script>

<div
	class="menu"
	use:portal
	bind:this={el}
	role="menu"
	tabindex="-1"
	data-glass
	style:left="{pos.left}px"
	style:top="{pos.top}px"
	onkeydown={nav}
	transition:scale={{ start: 0.97, duration: motion(120), easing: cubicOut }}
>
	{#each items as it}
		{#if it.rule}
			<hr />
		{:else}
			<button
				role="menuitem"
				class="item"
				class:danger={it.danger}
				disabled={it.disabled}
				onclick={() => {
					onclose();
					it.run?.();
				}}
			>
				<span class="name">{it.label}</span>
				{#if it.key}<kbd>{it.key}</kbd>{/if}
			</button>
		{/if}
	{/each}
</div>

<style>
	.menu {
		position: fixed;
		z-index: 90;
		min-width: 200px;
		padding: 6px;
		border-radius: 14px;
		background: var(--glass-strong);
		backdrop-filter: blur(20px) saturate(1.3);
		-webkit-backdrop-filter: blur(20px) saturate(1.3);
		border: var(--stroke) solid var(--line);
		box-shadow: 0 20px 60px rgb(0 0 0 / 0.5);
		transform-origin: top left;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 16px;
		width: 100%;
		height: 34px;
		padding: 0 10px;
		border: 0;
		border-radius: 8px;
		background: none;
		color: var(--ink);
		text-align: left;
	}
	.item:hover:not(:disabled),
	.item:focus-visible {
		background: rgb(255 255 255 / 0.07);
		outline: none;
	}
	.item:disabled {
		opacity: 0.4;
	}
	.item.danger {
		color: #f2a99a;
	}
	.name {
		flex: 1;
	}
	kbd {
		font: inherit;
		font-size: 12px;
		color: var(--ink-3);
	}
	hr {
		margin: 6px 4px;
		border: 0;
		border-top: var(--stroke) solid var(--rule);
	}
</style>
