<script lang="ts">
	import { tick } from 'svelte';
	interface Props {
		value: number;
		label: string;
		min?: number;
		max?: number;
		unit?: string;
	}
	let { value = $bindable(), label, min = 0, max = 100, unit = '%' }: Props = $props();

	let field = $state<HTMLInputElement>();
	let editing = $state(false);
	let held = $state(false);
	let text = $state('');
	const clamp = (v: number) => Math.round(Math.min(max, Math.max(min, v)));

	function press(e: PointerEvent) {
		if (editing || e.button !== 0) return;
		e.preventDefault();
		const x0 = e.clientX;
		const v0 = value;
		let moved = false;
		held = true;
		const el = e.currentTarget as HTMLElement;
		el.setPointerCapture(e.pointerId);
		const move = (ev: PointerEvent) => {
			const dx = ev.clientX - x0;
			if (!moved && Math.abs(dx) < 3) return;
			moved = true;
			value = clamp(v0 + dx / 2);
		};
		const stop = () => {
			held = false;
			el.removeEventListener('pointermove', move);
			el.removeEventListener('pointerup', up);
			el.removeEventListener('pointercancel', up);
			window.removeEventListener('keydown', esc, true);
		};
		const esc = (ev: KeyboardEvent) => {
			if (ev.key !== 'Escape') return;
			ev.preventDefault();
			ev.stopPropagation();
			value = v0;
			stop();
		};
		const up = () => {
			stop();
			if (!moved) edit();
		};
		window.addEventListener('keydown', esc, true);
		el.addEventListener('pointermove', move);
		el.addEventListener('pointerup', up);
		el.addEventListener('pointercancel', up);
	}
	async function edit() {
		if (editing) return;
		text = String(value);
		editing = true;
		await tick();
		field?.select();
	}
	function commit() {
		if (!editing) return;
		const v = parseFloat(text);
		if (Number.isFinite(v)) value = clamp(v);
		editing = false;
	}
	function key(e: KeyboardEvent) {
		e.stopPropagation();
		if (e.key === 'Enter') commit();
		else if (e.key === 'Escape') editing = false;
		else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
			e.preventDefault();
			const step = e.shiftKey ? 10 : 1;
			value = clamp(value + (e.key === 'ArrowUp' ? step : -step));
			text = String(value);
		}
	}
	function wheel(e: WheelEvent) {
		e.preventDefault();
		value = clamp(value + (e.deltaY < 0 ? 1 : -1));
	}
</script>

<div class="scrub" class:editing class:held role="group" aria-label={label} title={editing ? undefined : label} onpointerdown={press} onwheel={wheel}>
	<span class="icon" aria-hidden="true"></span>
	{#if editing}
		<input bind:this={field} bind:value={text} aria-label={label} inputmode="numeric" onblur={commit} onkeydown={key} />
	{:else}
		<button type="button" aria-label="{label} {value}{unit}" onclick={edit} onkeydown={(e) => (e.key === 'ArrowUp' || e.key === 'ArrowDown') && key(e)}>{value}{unit}</button>
	{/if}
</div>

<style>
	.scrub {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 34px;
		padding: 0 8px 0 10px;
		border-radius: 10px;
		background: rgb(255 255 255 / 0.05);
		color: var(--ink);
		cursor: ew-resize;
		user-select: none;
		touch-action: none;
	}
	.scrub:hover,
	.scrub.held,
	.scrub.editing {
		background: rgb(255 255 255 / 0.1);
	}
	.icon {
		flex: none;
		width: 12px;
		height: 12px;
		border-radius: 3px;
		background:
			conic-gradient(rgb(255 255 255 / 0.55) 25%, transparent 0 50%, rgb(255 255 255 / 0.55) 0 75%, transparent 0) 0 0 / 6px 6px;
		box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / 0.55);
		transition: transform 0.16s cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.held .icon {
		transform: scale(1.25) rotate(90deg);
	}
	button,
	input {
		flex: 1;
		min-width: 0;
		height: 100%;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		font-variant-numeric: tabular-nums;
		text-align: left;
		cursor: inherit;
		outline: none;
	}
	input {
		cursor: text;
		user-select: text;
		-webkit-user-select: text;
	}
	.scrub:focus-within:has(button:focus-visible) {
		outline: 2px solid var(--focus);
	}
</style>
