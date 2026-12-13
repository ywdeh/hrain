<script lang="ts">
	interface Props {
		value: number;
		options: string[];
		label?: string;
	}
	let { value = $bindable(), options, label = 'Blend' }: Props = $props();
</script>

<div class="blend">
	<span class="label">{label}</span>
	<div class="opts" role="radiogroup" aria-label={label}>
		{#each options as o, i}
			<button role="radio" aria-checked={value === i} onclick={() => (value = i)}>{o}</button>
		{/each}
	</div>
</div>

<style>
	.blend {
		grid-column: span 2;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 55px;
	}
	:global(.dock.vertical) .blend {
		grid-column: 1 / -1;
	}
	.label {
		color: var(--ink);
		font-weight: 500;
	}
	.opts {
		display: flex;
		gap: 2px;
		padding: 2px;
		border-radius: 10px;
		background: rgb(255 255 255 / 0.05);
	}
	button {
		height: 28px;
		padding: 0 10px;
		border: 0;
		border-radius: 8px;
		background: none;
		color: var(--ink-2);
		font-size: 13px;
		white-space: nowrap;
	}
	button:hover {
		color: var(--ink);
	}
	button[aria-checked='true'] {
		color: var(--ink);
		background: rgb(255 255 255 / 0.12);
	}
	button:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 1px;
	}
</style>
