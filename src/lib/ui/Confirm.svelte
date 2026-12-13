<script module lang="ts">
	export interface Action {
		label: string;
		kind?: 'primary' | 'danger' | 'plain';
		run: () => void;
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { fade, scale } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { motion } from '#lib/toast.svelte.ts';
	interface Props {
		title: string;
		body: string;
		actions: Action[];
		oncancel: () => void;
	}
	let { title, body, actions, oncancel }: Props = $props();

	let box: HTMLDivElement;
	const id = $props.id();

	onMount(() => {
		box.querySelector<HTMLButtonElement>('button.primary, button')?.focus();
	});

	function onkey(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			oncancel();
		} else if (e.key === 'Tab') {
			const items = [...box.querySelectorAll<HTMLButtonElement>('button')];
			const i = items.indexOf(document.activeElement as HTMLButtonElement);
			const next = items[(i + (e.shiftKey ? items.length - 1 : 1)) % items.length];
			e.preventDefault();
			next?.focus();
		}
	}
</script>

<svelte:window onkeydown={onkey} />

<div class="scrim" role="presentation" transition:fade={{ duration: motion(110) }} onpointerdown={(e) => e.target === e.currentTarget && oncancel()}>
	<div class="box" role="alertdialog" aria-modal="true" aria-labelledby="{id}-t" aria-describedby="{id}-b" bind:this={box} data-glass transition:scale={{ start: 0.97, duration: motion(130), easing: cubicOut }}>
		<h2 id="{id}-t">{title}</h2>
		<p id="{id}-b">{body}</p>
		<div class="actions">
			<button class="plain" onclick={oncancel}>Cancel</button>
			{#each actions as a}
				<button class={a.kind ?? 'plain'} onclick={a.run}>{a.label}</button>
			{/each}
		</div>
	</div>
</div>

<style>
	.scrim {
		position: fixed;
		inset: 0;
		display: grid;
		place-items: center;
		background: rgb(8 8 8 / 0.45);
		z-index: 50;
	}
	.box {
		position: relative;
		width: min(420px, calc(100vw - 48px));
		padding: 22px 22px 18px;
		border-radius: 16px;
		background: var(--glass-strong);
		backdrop-filter: blur(20px) saturate(1.3);
		-webkit-backdrop-filter: blur(20px) saturate(1.3);
		border: 1px solid var(--line);
		box-shadow: 0 30px 80px rgb(0 0 0 / 0.55);
	}
	h2 {
		margin: 0 0 8px;
		font-size: 15px;
		font-weight: 600;
	}
	p {
		margin: 0 0 22px;
		color: var(--ink-2);
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}
	button {
		border: 0;
		border-radius: 9px;
		padding: 8px 14px;
		background: rgb(255 255 255 / 0.07);
		color: var(--ink);
	}
	button:hover {
		background: rgb(255 255 255 / 0.12);
	}
	button:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.danger {
		color: #f2a99a;
	}
	.primary {
		background: var(--ink);
		color: #161616;
		font-weight: 600;
	}
	.primary:hover {
		background: #fff;
	}
</style>
