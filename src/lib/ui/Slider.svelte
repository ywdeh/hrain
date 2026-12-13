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
		track?: string;
		changed?: boolean;
		onreset?: () => void;
	}
	let {
		label,
		track,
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

	const THUMB = 22;
	const chars = $derived(Math.max(min.toFixed(digits).length, (min < 0 ? '+' : '').length + max.toFixed(digits).length));
	const SNAP = 6;
	const fa = $derived(from <= 0 ? '0px' : `calc(${THUMB / 2}px + (100% - ${THUMB}px) * ${from})`);
	const fb = $derived(to >= 1 ? '100%' : `calc(${THUMB / 2}px + (100% - ${THUMB}px) * ${to})`);
	const rising = $derived(pct / 100 >= zero);
	const FADE = 56;
	const fill = $derived(
		rising
			? `linear-gradient(to right, transparent ${fa}, rgb(255 255 255 / 0) ${fa}, rgb(255 255 255 / 0.16) min(${fa} + ${FADE}px, ${fb}), rgb(255 255 255 / 0.16) ${fb}, transparent ${fb})`
			: `linear-gradient(to right, transparent ${fa}, rgb(255 255 255 / 0.16) ${fa}, rgb(255 255 255 / 0.16) max(${fb} - ${FADE}px, ${fa}), rgb(255 255 255 / 0) ${fb}, transparent ${fb})`
	);

	const quantize = (n: number) => {
		const q = Math.round((n - min) / step) * step + min;
		return Math.min(max, Math.max(min, parseFloat(q.toFixed(6))));
	};

	const fine = (n: number) => Math.min(max, Math.max(min, parseFloat((Math.round(n / (step / 20)) * (step / 20)).toFixed(digits + 3))));

	function nudge(e: KeyboardEvent) {
		const big = e.shiftKey || e.key === 'PageUp' || e.key === 'PageDown' ? 10 : 1;
		const moves: Record<string, () => number> = {
			ArrowRight: () => value + step * big,
			ArrowUp: () => value + step * big,
			PageUp: () => value + step * big,
			ArrowLeft: () => value - step * big,
			ArrowDown: () => value - step * big,
			PageDown: () => value - step * big,
			Home: () => min,
			End: () => max
		};
		const m = moves[e.key];
		if (!m) return;
		e.preventDefault();
		value = quantize(m());
	}

	let wheelAcc = 0;
	function wheel(e: WheelEvent) {
		e.preventDefault();
		wheelAcc += e.deltaY;
		const notches = Math.trunc(wheelAcc / 50);
		if (!notches) return;
		wheelAcc -= notches * 50;
		const unit = 10 ** -digits;
		value = Math.min(max, Math.max(min, parseFloat((value - notches * unit).toFixed(digits))));
	}

	function press(e: PointerEvent) {
		if (e.button !== 0) return;
		e.preventDefault();
		const el = e.currentTarget as HTMLInputElement;
		el.focus();
		el.setPointerCapture(e.pointerId);
		const r = el.getBoundingClientRect();
		const usable = r.width - THUMB;
		const toFrac = (x: number) => (x - r.left - THUMB / 2) / usable;
		const thumbX = r.left + THUMB / 2 + ((value - min) / (max - min)) * usable;
		let frac = Math.abs(e.clientX - thumbX) <= THUMB / 2 ? (value - min) / (max - min) : toFrac(e.clientX);
		let lastX = e.clientX;
		const apply = () => {
			const f = Math.min(1, Math.max(0, frac));
			let v = min + f * (max - min);
			if (reset !== undefined) {
				const rf = (reset - min) / (max - min);
				if (Math.abs(f - rf) * usable < SNAP) v = reset;
			}
			value = v === reset ? v : fine(v);
		};
		apply();
		const move = (ev: PointerEvent) => {
			const dx = ev.clientX - lastX;
			lastX = ev.clientX;
			frac += dx / usable;
			apply();
		};
		const up = () => {
			el.removeEventListener('pointermove', move);
			el.removeEventListener('pointerup', up);
			el.removeEventListener('pointercancel', up);
		};
		el.addEventListener('pointermove', move);
		el.addEventListener('pointerup', up);
		el.addEventListener('pointercancel', up);
	}

	function commit(e: Event) {
		const n = parseFloat((e.currentTarget as HTMLInputElement).value);
		if (Number.isFinite(n)) value = Math.min(max, Math.max(min, n));
		(e.currentTarget as HTMLInputElement).value = value.toFixed(digits);
	}
</script>

<div class="row" title={hint} onwheel={wheel} role="presentation">
	<label for={id} ondblclick={restore}>{label}</label>
	<span class="num" class:dirty>
		{#if dirty}
			<button class="reset" aria-label="Reset {label}" onclick={restore}>Reset</button>
		{/if}
		<input
			type="text"
			inputmode="decimal"
			aria-label="{label} value"
			style:width="calc({chars + 0.6}ch + 8px)"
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
		step="any"
		bind:value
		class:tinted={!!track}
		style="--fill: {track ? `linear-gradient(rgb(30 30 30 / 0.62), rgb(30 30 30 / 0.62)), ${track}` : fill}"
		onkeydown={nudge}
		onpointerdown={press}
		onmousedown={(e) => e.preventDefault()}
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
		font-variation-settings: 'wght' 520;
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
		top: 0;
		bottom: 0;
		display: flex;
		align-items: center;
		margin-right: 4px;
		padding: 0 6px;
		border: 0;
		border-radius: 6px;
		background: none;
		color: var(--ink-3);
		font: inherit;
		font-size: 13px;
		line-height: inherit;
		font-weight: 480;
		font-variation-settings: 'wght' 480;
		white-space: nowrap;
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
		background: rgb(255 255 255 / 0.08);
	}
	.reset:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 0;
	}
	.num input {
		width: 4ch;
		text-align: right;
		border: 0;
		background: none;
		font: inherit;
		font-variant-numeric: tabular-nums;
		color: inherit;
		padding: 0 4px;
		margin: 0 -4px;
		border-radius: 6px;
		caret-color: var(--ink);
		transition:
			background-color 0.12s ease-out,
			box-shadow 0.12s ease-out;
	}
	.num input:hover {
		background: rgb(255 255 255 / 0.05);
	}
	.num input:focus {
		outline: none;
		color: var(--ink);
		background: rgb(255 255 255 / 0.1);
	}
	.range {
		--h: 14px;
		--t: 22px;
		grid-column: 1 / -1;
		appearance: none;
		width: 100%;
		height: var(--t);
		margin: 8px 0 0;
		padding: 0;
		background: transparent;
		cursor: default;
		touch-action: none;
	}
	.range::-webkit-slider-runnable-track {
		height: var(--h);
		border-radius: 7px;
		border: 0;
		background:
			var(--fill),
			rgb(255 255 255 / 0.055);
	}
	.range:hover::-webkit-slider-runnable-track {
		background:
			var(--fill),
			rgb(255 255 255 / 0.08);
	}
	.range::-webkit-slider-thumb {
		appearance: none;
		width: var(--t);
		height: var(--t);
		margin-top: calc((var(--h) - var(--t)) / 2);
		border: 0;
		border-radius: 8px;
		background: #dcdcdc;
		box-shadow: 0 1px 4px rgb(0 0 0 / 0.45);
		transition: background-color 0.12s ease-out;
	}
	.range:hover::-webkit-slider-thumb,
	.range:active::-webkit-slider-thumb {
		background-color: #f4f4f4;
	}
	.range::-moz-range-track {
		height: var(--h);
		border-radius: 8px;
		border: 0;
		background: rgb(255 255 255 / 0.055);
	}
	.range::-moz-range-thumb {
		width: var(--t);
		height: var(--t);
		border: 0;
		border-radius: 8px;
		background: #dcdcdc;
	}
	.range:focus-visible {
		outline: none;
	}
	.range:focus-visible::-webkit-slider-runnable-track {
		box-shadow: 0 0 0 2px var(--focus);
	}
	.range:focus-visible::-moz-range-track {
		box-shadow: 0 0 0 2px var(--focus);
	}
</style>
