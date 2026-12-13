<script lang="ts">
	import { tick } from 'svelte';
	import { scale } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { motion } from '#lib/toast.svelte.ts';

	interface Props {
		color: string;
		label: string;
	}
	let { color = $bindable(), label }: Props = $props();

	const SUGGESTED = ['#3f8f8c', '#2f6390', '#6a5a9c', '#a8577a', '#c46a4a', '#d9a35b', '#9aa860', '#8c8c8c'];

	let open = $state(false);
	let trigger: HTMLButtonElement;
	let pop = $state<HTMLDivElement>();
	let place = $state({ left: 0, top: 0, up: true });
	let h = $state(0);
	let s = $state(0);
	let v = $state(0);
	let hexText = $state('');

	function toHsv(hex: string) {
		const n = parseInt(hex.slice(1), 16);
		const r = ((n >> 16) & 255) / 255;
		const g = ((n >> 8) & 255) / 255;
		const b = (n & 255) / 255;
		const max = Math.max(r, g, b);
		const d = max - Math.min(r, g, b);
		let hue = 0;
		if (d) {
			if (max === r) hue = ((g - b) / d + 6) % 6;
			else if (max === g) hue = (b - r) / d + 2;
			else hue = (r - g) / d + 4;
		}
		return { h: hue * 60, s: max ? d / max : 0, v: max };
	}
	function toHex(hh: number, ss: number, vv: number) {
		const f = (n: number) => {
			const k = (n + hh / 60) % 6;
			return Math.round((vv - vv * ss * Math.max(0, Math.min(k, 4 - k, 1))) * 255);
		};
		return '#' + [f(5), f(3), f(1)].map((x) => x.toString(16).padStart(2, '0')).join('');
	}
	const valid = (x: string) => /^#[0-9a-f]{6}$/i.test(x);

	function sync() {
		if (!valid(color)) return;
		const c = toHsv(color);
		if (c.s > 0 && c.v > 0) h = c.h;
		if (c.v > 0) s = c.s;
		v = c.v;
		hexText = color.toLowerCase();
	}
	function set(hh = h, ss = s, vv = v) {
		h = hh;
		s = Math.min(1, Math.max(0, ss));
		v = Math.min(1, Math.max(0, vv));
		color = toHex(h, s, v);
		hexText = color;
	}

	async function toggle() {
		if (open) return close();
		sync();
		const r = trigger.getBoundingClientRect();
		const W = 248;
		const H = 300;
		const up = r.top - H - 12 > 50;
		place = {
			left: Math.round(Math.min(window.innerWidth - W - 12, Math.max(12, r.left - 10))),
			top: Math.round(up ? r.top - 10 : r.bottom + 10),
			up
		};
		open = true;
		await tick();
		pop?.querySelector<HTMLElement>('.field')?.focus();
	}
	function close(refocus = false) {
		open = false;
		if (refocus) trigger.focus();
	}

	function drag(e: PointerEvent, apply: (x: number, y: number) => void) {
		if (e.button !== 0) return;
		const el = e.currentTarget as HTMLElement;
		el.setPointerCapture(e.pointerId);
		const r = el.getBoundingClientRect();
		const at = (ev: PointerEvent) => apply((ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height);
		at(e);
		const move = (ev: PointerEvent) => at(ev);
		const up = () => {
			el.removeEventListener('pointermove', move);
			el.removeEventListener('pointerup', up);
			el.removeEventListener('pointercancel', up);
		};
		el.addEventListener('pointermove', move);
		el.addEventListener('pointerup', up);
		el.addEventListener('pointercancel', up);
	}
	const fieldAt = (x: number, y: number) => set(h, x, 1 - y);
	const hueAt = (x: number) => set(Math.min(359.9, Math.max(0, x * 360)), s, v);

	function fieldKey(e: KeyboardEvent) {
		const k = e.shiftKey ? 0.1 : 0.02;
		const m: Record<string, [number, number]> = { ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, k], ArrowDown: [0, -k] };
		const d = m[e.key];
		if (!d) return;
		e.preventDefault();
		set(h, s + d[0], v + d[1]);
	}
	function hueKey(e: KeyboardEvent) {
		const k = e.shiftKey ? 15 : 2;
		const d = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -k : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? k : 0;
		if (!d) return;
		e.preventDefault();
		set((h + d + 360) % 360, s, v);
	}
	function hexCommit() {
		const t = hexText.trim().replace(/^#?/, '#').toLowerCase();
		const full = /^#[0-9a-f]{3}$/.test(t) ? '#' + [...t.slice(1)].map((c) => c + c).join('') : t;
		if (valid(full)) {
			color = full;
			sync();
		} else hexText = color.toLowerCase();
	}

	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}
</script>

<svelte:window
	onpointerdown={(e) => open && !pop?.contains(e.target as Node) && !trigger.contains(e.target as Node) && close()}
	onkeydown={(e) => open && e.key === 'Escape' && close(true)}
	onresize={() => open && close()}
/>

<button
	bind:this={trigger}
	class="swatch"
	style="--c: {color}"
	aria-label="{label} colour, {color}"
	aria-haspopup="dialog"
	aria-expanded={open}
	onclick={toggle}
></button>

{#if open}
	<div
		use:portal
		bind:this={pop}
		class="picker"
		class:up={place.up}
		style="left: {place.left}px; top: {place.top}px"
		role="dialog"
		aria-label="{label} colour"
		data-glass
		transition:scale={{ start: 0.97, duration: motion(120), easing: cubicOut }}
	>
		<div
			class="field"
			role="slider"
			tabindex="0"
			aria-label="Saturation and brightness"
			aria-valuetext="Saturation {Math.round(s * 100)}%, brightness {Math.round(v * 100)}%"
			aria-valuenow={Math.round(s * 100)}
			style="--hue: hsl({h} 100% 50%)"
			onpointerdown={(e) => drag(e, fieldAt)}
			onkeydown={fieldKey}
		>
			<span class="dot" style="left: {s * 100}%; top: {(1 - v) * 100}%; background: {color}"></span>
		</div>
		<div
			class="hue"
			role="slider"
			tabindex="0"
			aria-label="Hue"
			aria-valuemin={0}
			aria-valuemax={360}
			aria-valuenow={Math.round(h)}
			onpointerdown={(e) => drag(e, hueAt)}
			onkeydown={hueKey}
		>
			<span class="knob" style="left: {(h / 360) * 100}%"></span>
		</div>
		<div class="swatches">
			{#each SUGGESTED as c}
				<button class="pick" class:on={c === color.toLowerCase()} style="--c: {c}" aria-label="Use {c}" onclick={() => { color = c; sync(); }}><span></span></button>
			{/each}
		</div>
		<label class="hex">
			<span class="now" style="background: {color}"></span>
			<input
				bind:value={hexText}
				spellcheck="false"
				maxlength="7"
				aria-label="Hex colour"
				onchange={hexCommit}
				onkeydown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
			/>
		</label>
	</div>
{/if}

<style>
	.swatch {
		flex: none;
		width: 22px;
		height: 22px;
		padding: 0;
		border: 0;
		border-radius: 8px;
		background: var(--c);
		box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.18);
		transition: box-shadow 0.12s ease-out;
	}
	.swatch:hover,
	.swatch[aria-expanded='true'] {
		box-shadow:
			inset 0 0 0 1px rgb(255 255 255 / 0.3),
			0 0 0 3px rgb(255 255 255 / 0.1);
	}
	.swatch:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 0;
	}
	.picker {
		position: fixed;
		z-index: 60;
		width: 248px;
		padding: 10px;
		display: grid;
		gap: 10px;
		border-radius: 18px;
		background: var(--glass-strong);
		backdrop-filter: blur(20px) saturate(1.3);
		-webkit-backdrop-filter: blur(20px) saturate(1.3);
		border: var(--stroke) solid var(--line);
		box-shadow: 0 20px 60px rgb(0 0 0 / 0.5);
		transform-origin: top left;
		user-select: none;
	}
	.picker.up {
		transform: translateY(-100%);
		transform-origin: bottom left;
	}
	.field {
		position: relative;
		height: 150px;
		border-radius: 8px;
		background:
			linear-gradient(to top, #000, transparent),
			linear-gradient(to right, #fff, var(--hue));
		box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.08);
		touch-action: none;
		cursor: crosshair;
	}
	.dot {
		position: absolute;
		width: 16px;
		height: 16px;
		margin: -8px 0 0 -8px;
		border-radius: 50%;
		corner-shape: round;
		box-shadow:
			0 0 0 2px #f4f4f4,
			0 1px 6px rgb(0 0 0 / 0.5);
		pointer-events: none;
	}
	.hue {
		position: relative;
		height: 14px;
		margin: 0 7px;
		border-radius: 7px;
		background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00);
		touch-action: none;
	}
	.hue::before {
		content: '';
		position: absolute;
		inset: 0 -7px;
		border-radius: 7px;
		background: inherit;
		background: linear-gradient(to right, #f00 0, #f00 7px, #ff0, #0f0, #0ff, #00f, #f0f, #f00 calc(100% - 7px), #f00);
		z-index: -1;
	}
	.knob {
		position: absolute;
		top: 50%;
		width: 18px;
		height: 18px;
		margin: -9px 0 0 -9px;
		border-radius: 6px;
		background: #f4f4f4;
		box-shadow: 0 1px 5px rgb(0 0 0 / 0.45);
		pointer-events: none;
	}
	.field:focus-visible,
	.hue:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 0;
	}
	.swatches {
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		gap: 2px;
	}
	.pick {
		aspect-ratio: 1;
		padding: 3px;
		border: 0;
		border-radius: 12px;
		background: none;
	}
	.pick span {
		display: block;
		width: 100%;
		height: 100%;
		border-radius: 9px;
		background: var(--c);
		box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.14);
	}
	.pick:hover span {
		box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.35);
	}
	.pick.on,
	.pick:focus-visible {
		outline: none;
		background: color-mix(in srgb, var(--c) 30%, transparent);
	}
	.hex {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 32px;
		padding: 0 6px;
		border-radius: 8px;
		background: rgb(255 255 255 / 0.05);
	}
	.now {
		flex: none;
		width: 20px;
		height: 20px;
		border-radius: 5px;
		box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.18);
	}
	.hex input {
		flex: 1;
		min-width: 0;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.02em;
		text-transform: lowercase;
	}
	.hex input:focus {
		outline: none;
	}
	.hex:focus-within {
		box-shadow: inset 0 0 0 1px var(--focus);
	}
</style>
