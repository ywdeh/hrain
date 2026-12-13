<script lang="ts">
	interface Props {
		label: string;
		value: number;
		min: number;
		max: number;
		step?: number;
		reset?: number;
		unit?: string;
		digits?: number;
		hint?: string;
		changed?: boolean;
		onreset?: () => void;
	}
	let {
		label,
		value = $bindable(),
		min,
		max,
		step = 1,
		reset,
		unit = '',
		digits = 0,
		hint,
		changed,
		onreset
	}: Props = $props();

	const dirty = $derived(changed ?? (reset !== undefined && value !== reset));
	function restore() {
		if (reset !== undefined) value = reset;
		onreset?.();
	}

	const id = $props.id();
	const pct = $derived(((value - min) / (max - min)) * 100);

	const zero = $derived(min < 0 ? ((0 - min) / (max - min)) * 100 : 0);
	const from = $derived(Math.min(zero, pct));
	const to = $derived(Math.max(zero, pct));

	function commit(e: Event) {
		const n = parseFloat((e.currentTarget as HTMLInputElement).value);
		if (Number.isFinite(n)) value = Math.min(max, Math.max(min, n));
		(e.currentTarget as HTMLInputElement).value = value.toFixed(digits);
	}
</script>

<div class="row" title={hint}>
	<label for={id} ondblclick={restore}>{label}</label>
	<span class="num">
		{#if dirty}
			<button class="reset" aria-label="Reset {label}" title="Reset {label}" onclick={restore}>
				<svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6a3.5 3.5 0 1 0 1.1-2.55M2.5 1.5v2.2h2.2" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" /></svg>
			</button>
		{/if}
		<input
			type="text"
			inputmode="decimal"
			aria-label="{label} value"
			value={(value > 0 && min < 0 ? '+' : '') + value.toFixed(digits)}
			onchange={commit}
			onkeydown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
		/>{unit}
	</span>
	<input
		{id}
		class="range"
		type="range"
		{min}
		{max}
		{step}
		bind:value
		style="--a: {from}%; --b: {to}%"
		ondblclick={restore}
	/>
</div>

<style>
	.row {
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: baseline;
		row-gap: 2px;
	}
	label {
		color: var(--ink);
		user-select: none;
		cursor: default;
	}
	.num {
		display: flex;
		align-items: baseline;
		gap: 4px;
		color: var(--ink-2);
		font-variant-numeric: tabular-nums;
	}
	.reset {
		align-self: center;
		display: grid;
		place-items: center;
		width: 18px;
		height: 18px;
		padding: 0;
		border: 0;
		border-radius: 5px;
		background: none;
		color: var(--ink-3);
	}
	.reset:hover {
		color: var(--ink);
		background: rgb(255 255 255 / 0.08);
	}
	.reset:focus-visible {
		outline: 1px solid var(--focus);
	}
	.num input {
		width: 4ch;
		text-align: right;
		border: 0;
		background: none;
		font: inherit;
		color: inherit;
		padding: 0;
		border-radius: 2px;
	}
	.num input:focus {
		outline: 1px solid var(--ink);
		outline-offset: 1px;
		color: var(--ink);
	}
	.range {
		grid-column: 1 / -1;
		appearance: none;
		width: 100%;
		height: 18px;
		margin: 0;
		background: transparent;
		cursor: default;
	}
	.range::-webkit-slider-runnable-track {
		height: 2px;
		background: linear-gradient(to right, var(--rule) var(--a), var(--ink-2) var(--a), var(--ink-2) var(--b), var(--rule) var(--b));
	}
	.range::-moz-range-track {
		height: 2px;
		background: linear-gradient(to right, var(--rule) var(--a), var(--ink-2) var(--a), var(--ink-2) var(--b), var(--rule) var(--b));
	}
	.range::-webkit-slider-thumb {
		appearance: none;
		width: 12px;
		height: 12px;
		margin-top: -5px;
		border-radius: 50%;
		background: var(--ink);
		border: 0;
	}
	.range::-moz-range-thumb {
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: var(--ink);
		border: 0;
	}
	.range:focus-visible {
		outline: none;
	}
	.range:focus-visible::-webkit-slider-thumb {
		box-shadow: 0 0 0 3px var(--focus);
	}
	.range:focus-visible::-moz-range-thumb {
		box-shadow: 0 0 0 3px var(--focus);
	}
</style>
