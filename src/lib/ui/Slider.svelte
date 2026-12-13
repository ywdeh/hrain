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

	const zero = $derived(min < 0 ? (0 - min) / (max - min) : 0);
	const from = $derived(Math.min(zero, pct / 100));
	const to = $derived(Math.max(zero, pct / 100));

	function commit(e: Event) {
		const n = parseFloat((e.currentTarget as HTMLInputElement).value);
		if (Number.isFinite(n)) value = Math.min(max, Math.max(min, n));
		(e.currentTarget as HTMLInputElement).value = value.toFixed(digits);
	}
</script>

<div class="row" title={hint}>
	<label for={id} ondblclick={restore}>{label}</label>
	<span class="num" class:dirty>
		{#if dirty}
			<button class="reset" title="Back to {(reset ?? 0).toFixed(digits)}{unit.trim()}" aria-label="Reset {label}" onclick={restore}>Reset</button>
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
		style="--a: {from}; --b: {to}"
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
		font-weight: 520;
		user-select: none;
		cursor: default;
	}
	.num {
		position: relative;
		display: flex;
		align-items: baseline;
		color: var(--ink-3);
		font-variant-numeric: tabular-nums;
		transition: color 0.12s ease-out;
	}
	.num.dirty {
		color: var(--ink);
	}
	.reset {
		position: absolute;
		right: 100%;
		top: 50%;
		margin-right: 6px;
		padding: 2px 7px;
		border: 0;
		border-radius: 6px;
		background: rgb(255 255 255 / 0.06);
		color: var(--ink-2);
		font: inherit;
		font-size: 12.5px;
		font-weight: 500;
		white-space: nowrap;
		transform: translateY(-50%);
		opacity: 0;
		transition:
			opacity 0.12s ease-out,
			background-color 0.12s ease-out,
			color 0.12s ease-out;
	}
	.row:hover .reset,
	.reset:focus-visible {
		opacity: 1;
	}
	.reset:hover {
		color: var(--ink);
		background: rgb(255 255 255 / 0.12);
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
		--h: 22px;
		--t: 22px;
		--fa: calc(var(--t) / 2 + (100% - var(--t)) * var(--a));
		--fb: calc(var(--t) / 2 + (100% - var(--t)) * var(--b));
		grid-column: 1 / -1;
		appearance: none;
		width: 100%;
		height: var(--h);
		margin: 6px 0 0;
		padding: 0;
		background: transparent;
		cursor: default;
	}
	.range::-webkit-slider-runnable-track {
		height: var(--h);
		border-radius: 8px;
		border: 1px solid rgb(255 255 255 / 0.07);
		background:
			linear-gradient(to right, transparent var(--fa), rgb(255 255 255 / 0.1) var(--fa), rgb(255 255 255 / 0.1) var(--fb), transparent var(--fb)),
			rgb(255 255 255 / 0.035);
		transition: background-color 0.12s ease-out, border-color 0.12s ease-out;
	}
	.range:hover::-webkit-slider-runnable-track {
		border-color: rgb(255 255 255 / 0.11);
	}
	.range::-webkit-slider-thumb {
		appearance: none;
		width: var(--t);
		height: var(--t);
		margin-top: 0;
		border: 3px solid transparent;
		border-radius: 8px;
		background: #dcdcdc;
		background-clip: padding-box;
		box-shadow: none;
		transition: background-color 0.12s ease-out;
	}
	.range:hover::-webkit-slider-thumb,
	.range:active::-webkit-slider-thumb {
		background-color: #f4f4f4;
	}
	.range::-moz-range-track {
		height: calc(var(--h) - 2px);
		border-radius: 8px;
		border: 1px solid rgb(255 255 255 / 0.07);
		background: rgb(255 255 255 / 0.035);
	}
	.range::-moz-range-thumb {
		width: 16px;
		height: 16px;
		border: 0;
		border-radius: 5px;
		background: #dcdcdc;
	}
	.range:focus-visible {
		outline: none;
	}
	.range:focus-visible::-webkit-slider-runnable-track {
		border-color: var(--focus);
	}
	.range:focus-visible::-moz-range-track {
		border-color: var(--focus);
	}
</style>
