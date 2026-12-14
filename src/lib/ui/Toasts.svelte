<script lang="ts">
	import { fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { toasts, motion } from '#lib/toast.svelte.ts';
</script>

<div class="toasts" role="status" aria-live="polite">
	{#each toasts as t (t.id)}
		<p class:error={t.kind === 'error'} data-glass transition:fly={{ y: -6, duration: motion(140), easing: cubicOut }}>{t.text}{#if t.key}<span class="hint"><kbd>{t.key}</kbd> to undo</span>{/if}</p>
	{/each}
</div>

<style>
	.toasts {
		position: fixed;
		top: 54px;
		left: 50%;
		transform: translateX(-50%);
		display: grid;
		justify-items: center;
		gap: 6px;
		pointer-events: none;
		z-index: 60;
	}
	p {
		position: relative;
		margin: 0;
		max-width: min(560px, 90vw);
		padding: 9px 16px;
		border-radius: 999px;
		background: var(--glass-strong);
		backdrop-filter: blur(20px);
		-webkit-backdrop-filter: blur(20px);
		border: var(--stroke) solid var(--line);
		box-shadow: 0 12px 40px rgb(0 0 0 / 0.35);
		color: var(--ink);
		text-align: center;
	}
	.hint {
		margin-left: 10px;
		color: var(--ink-2);
	}
	.hint kbd {
		margin-right: 4px;
	}
	.error {
		color: #f2b3a6;
	}
</style>
