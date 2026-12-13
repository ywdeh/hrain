<script lang="ts">
	import { onMount } from 'svelte';

	let tip = $state<{ text: string; keys: string[]; x: number; y: number; below: boolean; side?: 'left' | 'right'; keep?: boolean } | null>(null);
	let box = $state<HTMLDivElement>();
	let shift = $state(0);
	let timer = 0;
	let warmUntil = 0;
	let current: Element | null = null;

	function parse(raw: string) {
		const clean = (t: string) => t.trim().replace(/\.$/, '');
		const m = raw.match(/^(.*?)\s*\(([^()]+)\)$/);
		if (!m || !/^(ctrl|shift|alt|[a-z0-9\\]|ctrl\+.+|shift\+.+)$/i.test(m[2])) return { text: clean(raw), keys: [] };
		return { text: clean(m[1]), keys: m[2].split('+').map((k) => k.trim()) };
	}

	function adopt(el: Element) {
		const t = el.getAttribute('title');
		if (t !== null) {
			el.setAttribute('data-tip', t);
			el.removeAttribute('title');
		}
		return el.getAttribute('data-tip') ?? '';
	}

	function hide() {
		clearTimeout(timer);
		if (tip) warmUntil = performance.now() + 400;
		tip = null;
		current = null;
	}

	function show(el: Element) {
		const raw = adopt(el);
		if (!raw.trim()) return;
		const r = el.getBoundingClientRect();
		const out = el.closest('[data-tip-out]');
		if (out) {
			const o = out.getBoundingClientRect();
			const right = window.innerWidth - o.right > 300;
			tip = { ...parse(raw), keep: !!el.closest('[data-keep-case]'), x: right ? o.right + 10 : o.left - 10, y: r.top + r.height / 2, below: false, side: right ? 'right' : 'left' };
			shift = 0;
			return;
		}
		const below = r.top < window.innerHeight / 2;
		tip = { ...parse(raw), keep: !!el.closest('[data-keep-case]'), x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below };
		shift = 0;
		requestAnimationFrame(() => {
			if (!box) return;
			const b = box.getBoundingClientRect();
			if (b.left < 8) shift = 8 - b.left;
			else if (b.right > window.innerWidth - 8) shift = window.innerWidth - 8 - b.right;
		});
	}

	onMount(() => {
		const over = (e: PointerEvent) => {
			if (e.pointerType === 'touch') return;
			const el = (e.target as Element).closest?.('[title], [data-tip]');
			if (el === current) return;
			hide();
			if (!el) return;
			adopt(el);
			current = el;
			const wait = performance.now() < warmUntil ? 60 : el.closest('.row') ? 700 : 450;
			timer = window.setTimeout(() => current === el && el.isConnected && show(el), wait);
		};
		const away = () => hide();
		document.addEventListener('pointerover', over, true);
		document.addEventListener('pointerdown', away, true);
		document.addEventListener('keydown', away, true);
		document.addEventListener('wheel', away, { capture: true, passive: true });
		window.addEventListener('blur', away);
		return () => {
			document.removeEventListener('pointerover', over, true);
			document.removeEventListener('pointerdown', away, true);
			document.removeEventListener('keydown', away, true);
			document.removeEventListener('wheel', away, true);
			window.removeEventListener('blur', away);
		};
	});
</script>

{#if tip}
	<div
		bind:this={box}
		class="tip"
		class:below={tip.below}
		class:right={tip.side === 'right'}
		class:left={tip.side === 'left'}
		data-keep-case={tip.keep ? '' : undefined}
		role="tooltip"
		style="left: {tip.x}px; top: {tip.y}px; --shift: {shift}px"
	>
		<span>{tip.text}</span>
		{#each tip.keys as k}<kbd>{k}</kbd>{/each}
	</div>
{/if}

<style>
	.tip {
		position: fixed;
		z-index: 100;
		display: flex;
		align-items: center;
		gap: 5px;
		width: max-content;
		max-width: 280px;
		padding: 5px 8px 5px 9px;
		border-radius: 9px;
		background: rgb(30 30 30);
		border: var(--stroke) solid var(--line);
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.45);
		color: var(--ink);
		font-size: 13px;
		font-weight: 500;
		font-variation-settings: 'wght' 500;
		line-height: 1.35;
		pointer-events: none;
		transform: translate(calc(-50% + var(--shift)), -100%);
		animation: tip-in 0.1s ease-out;
	}
	.tip.below {
		transform: translate(calc(-50% + var(--shift)), 0);
	}
	.tip.right {
		transform: translate(0, -50%);
	}
	.tip.left {
		transform: translate(-100%, -50%);
	}
	.tip span {
		margin-right: 2px;
	}
	kbd {
		display: inline-grid;
		place-items: center;
		min-width: 19px;
		height: 19px;
		padding: 0 5px;
		border-radius: 5px;
		background: rgb(255 255 255 / 0.09);
		color: var(--ink-2);
		font: inherit;
		font-size: 12px;
		font-weight: 500;
		font-variation-settings: 'wght' 500;
	}
	@keyframes tip-in {
		from {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.tip {
			animation: none;
		}
	}
</style>
