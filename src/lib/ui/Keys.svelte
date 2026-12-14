<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { motion } from '#lib/toast.svelte.ts';
	import { ACTIONS, keys, comboOf, setKey, resetKeys, isDefault, type Action } from '#lib/keys.svelte.ts';

	interface Props {
		onclose: () => void;
	}
	let { onclose }: Props = $props();

	let listening = $state<Action | null>(null);
	let box: HTMLDivElement;
	const id = $props.id();
	const groups = [...new Set(ACTIONS.map((a) => a.group))];
	const changed = $derived(ACTIONS.some((a) => !isDefault(a.id)));

	onMount(() => box.querySelector<HTMLButtonElement>('.chip')?.focus());

	function onkey(e: KeyboardEvent) {
		if (listening) {
			e.preventDefault();
			e.stopPropagation();
			if (e.key === 'Escape') {
				listening = null;
				return;
			}
			if (e.key === 'Backspace' || e.key === 'Delete') {
				setKey(listening, '');
				listening = null;
				return;
			}
			if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
			const combo = comboOf(e);
			if (!combo) return;
			setKey(listening, combo);
			listening = null;
			return;
		}
		if (e.key === 'Escape') {
			e.preventDefault();
			onclose();
		}
	}
</script>

<svelte:window onkeydowncapture={onkey} />

<div class="scrim" role="presentation" transition:fade={{ duration: motion(110) }} onpointerdown={(e) => e.target === e.currentTarget && onclose()}>
	<div class="box" role="dialog" aria-modal="true" aria-labelledby="{id}-t" bind:this={box} data-glass>
		<h2 id="{id}-t">Keyboard shortcuts</h2>
		<div class="list">
			{#each groups as g}
				<p class="group">{g}</p>
				{#each ACTIONS.filter((a) => a.group === g) as a}
					<div class="row">
						<span>{a.label}</span>
						<button class="chip" class:listening={listening === a.id} class:empty={!keys[a.id]} aria-label="Change shortcut for {a.label}" onclick={() => (listening = listening === a.id ? null : a.id)}>
							{#if listening === a.id}press keys{:else if keys[a.id]}<kbd>{keys[a.id]}</kbd>{:else}none{/if}
						</button>
					</div>
				{/each}
			{/each}
		</div>
		<p class="hint">Click a shortcut, then press the new keys. Backspace removes it, Esc cancels</p>
		<div class="actions">
			<button class="plain" disabled={!changed} onclick={resetKeys}>Reset all</button>
			<button class="primary" onclick={onclose}>Done</button>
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
		display: grid;
		grid-template-rows: auto minmax(0, 1fr) auto auto;
		gap: 12px;
		width: min(440px, calc(100vw - 48px));
		max-height: calc(100vh - 96px);
		padding: 22px 22px 18px;
		border-radius: 16px;
		background: var(--glass-strong);
		backdrop-filter: blur(20px) saturate(1.3);
		-webkit-backdrop-filter: blur(20px) saturate(1.3);
		border: var(--stroke) solid var(--line);
		box-shadow: 0 30px 80px rgb(0 0 0 / 0.55);
	}
	h2 {
		margin: 0;
		font-size: 14px;
		font-weight: 600;
		font-variation-settings: 'wght' 600;
	}
	.list {
		overflow-y: auto;
		scrollbar-width: none;
		overscroll-behavior: contain;
		margin: 0 -8px;
		padding: 0 8px;
	}
	.list::-webkit-scrollbar {
		display: none;
	}
	.group {
		margin: 14px 0 4px;
		color: var(--ink-3);
		font-size: 12px;
	}
	.group:first-child {
		margin-top: 0;
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 36px;
	}
	.chip {
		flex: none;
		min-width: 96px;
		height: 30px;
		padding: 0 10px;
		border: 0;
		border-radius: 9px;
		background: rgb(255 255 255 / 0.06);
		color: var(--ink);
		font-size: 12px;
	}
	.chip:hover {
		background: rgb(255 255 255 / 0.11);
	}
	.chip.empty {
		color: var(--ink-3);
	}
	.chip.listening {
		background: rgb(255 255 255 / 0.16);
		color: var(--ink);
	}
	kbd {
		font: inherit;
	}
	.hint {
		margin: 0;
		color: var(--ink-3);
		font-size: 12px;
	}
	.actions {
		display: flex;
		justify-content: space-between;
		gap: 8px;
	}
	.actions button {
		border: 0;
		border-radius: 9px;
		padding: 8px 14px;
		background: rgb(255 255 255 / 0.07);
		color: var(--ink);
	}
	.actions button:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.12);
	}
	.actions button:disabled {
		opacity: 0.4;
	}
	.actions .primary {
		background: var(--ink);
		color: #161616;
		font-weight: 600;
		font-variation-settings: 'wght' 600;
	}
	.actions .primary:hover {
		background: #fff;
	}
	button:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 0;
	}
</style>
