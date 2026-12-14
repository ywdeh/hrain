<script lang="ts">
	import { fly, fade } from 'svelte/transition';
	import { flip } from 'svelte/animate';
	import { cubicOut } from 'svelte/easing';
	import { toasts, motion, dismiss, hold } from '#lib/toast.svelte.ts';
</script>

<div class="toasts" role="status" aria-live="polite">
	{#each toasts as t (t.id)}
		<div
			class="toast"
			class:error={t.kind === 'error'}
			class:act={!!t.action}
			data-glass
			role="presentation"
			onpointerenter={() => hold(t.id, true)}
			onpointerleave={() => hold(t.id, false)}
			in:fly={{ y: -8, duration: motion(180), easing: cubicOut }}
			out:fade={{ duration: motion(120) }}
			animate:flip={{ duration: motion(180), easing: cubicOut }}
		>
			<span class="text">{t.text}</span>
			{#if t.action}
				{@const a = t.action}
				<button
					onclick={() => {
						dismiss(t.id);
						a.run();
					}}>{a.label}</button
				>
			{/if}
		</div>
	{/each}
</div>

<style>
	.toasts {
		position: fixed;
		top: 54px;
		left: 50%;
		transform: translateX(-50%);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		pointer-events: none;
		z-index: 60;
	}
	.toast {
		display: flex;
		align-items: center;
		gap: 4px;
		min-height: 36px;
		max-width: min(480px, 90vw);
		padding: 0 14px;
		border-radius: 12px;
		background: var(--glass-strong);
		box-shadow: 0 10px 30px rgb(0 0 0 / 0.3);
		color: var(--ink);
		font-size: 13px;
		line-height: 18px;
	}
	.text {
		padding: 9px 0;
	}
	.act {
		padding-right: 4px;
		pointer-events: auto;
	}
	.toast:has(.text:only-child) {
		pointer-events: none;
	}
	button {
		flex: none;
		height: 28px;
		margin-left: 8px;
		padding: 0 10px;
		border: 0;
		border-radius: 8px;
		background: rgb(255 255 255 / 0.08);
		color: var(--ink);
		font: inherit;
	}
	button:hover {
		background: rgb(255 255 255 / 0.15);
	}
	.error {
		color: #f2b3a6;
	}
</style>
