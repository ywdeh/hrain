<script module lang="ts">
	export const BLEND_GROUPS = [
		['Normal'],
		['Darken', 'Multiply', 'Plus darker', 'Colour burn'],
		['Lighten', 'Screen', 'Plus lighter', 'Colour dodge'],
		['Overlay', 'Soft light', 'Hard light'],
		['Difference', 'Exclusion'],
		['Hue', 'Saturation', 'Colour', 'Luminosity']
	];
	export const BLEND_MODES = BLEND_GROUPS.flat();
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import { ChevronDown, Check } from '@lucide/svelte';

	interface Props {
		value: number;
		label?: string;
		bare?: boolean;
		onpreview?: (v: number | null) => void;
	}
	let { value = $bindable(), label = 'Blend', bare = false, onpreview }: Props = $props();

	let open = $state(false);
	let trigger: HTMLButtonElement;
	let pop = $state<HTMLDivElement>();
	let place = $state({ left: 0, top: 0, up: false, max: 600 });

	async function toggle() {
		if (open) return close();
		const r = trigger.getBoundingClientRect();
		const W = 200;
		const H = 18 * 28 + 5 * 10 + 12;
		const below = window.innerHeight - r.bottom - 18;
		const above = r.top - 54;
		const up = below < H && above > below;
		place = {
			left: Math.round(Math.min(window.innerWidth - W - 12, Math.max(12, r.right - W))),
			top: Math.round(up ? window.innerHeight - r.top + 6 : r.bottom + 6),
			up,
			max: Math.max(160, up ? above : below)
		};
		open = true;
		await tick();
		pop?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
	}
	function close(refocus = false) {
		open = false;
		onpreview?.(null);
		if (refocus) trigger.focus();
	}
	function pick(i: number) {
		onpreview?.(null);
		value = i;
		close(true);
	}
	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}
	function onkey(e: KeyboardEvent) {
		if (!open) return;
		if (e.key === 'Escape') {
			e.preventDefault();
			close(true);
		} else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			const items = [...(pop?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
			const i = items.indexOf(document.activeElement as HTMLButtonElement);
			items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
		}
	}
</script>

<svelte:window
	onkeydown={onkey}
	onpointerdown={(e) => open && !pop?.contains(e.target as Node) && !trigger.contains(e.target as Node) && close()}
	onresize={() => open && close()}
/>

<div class="blend">
	{#if !bare}<span class="label">{label}</span>{/if}
	<button class="pick" bind:this={trigger} aria-label={bare ? label : undefined} title={bare ? label : undefined} aria-haspopup="true" aria-expanded={open} onclick={toggle}>
		<span>{BLEND_MODES[value] ?? BLEND_MODES[0]}</span>
		<ChevronDown size={14} strokeWidth={2} />
	</button>
</div>

{#if open}
	<div
		use:portal
		bind:this={pop}
		class="pop"
		role="menu"
		tabindex="-1"
		onpointerleave={() => onpreview?.(null)}
		data-glass
		style="left: {place.left}px; {place.up ? 'bottom' : 'top'}: {place.top}px; max-height: {place.max}px"
	>
		{#each BLEND_GROUPS as group, g}
			{#if g}<div class="rule" role="separator"></div>{/if}
			{#each group as name}
				{@const i = BLEND_MODES.indexOf(name)}
				<button role="menuitemradio" aria-checked={value === i} onclick={() => pick(i)} onpointerenter={() => onpreview?.(i)} onfocus={() => onpreview?.(i)}>
					<span class="tick">{#if value === i}<Check size={14} strokeWidth={2} />{/if}</span>
					<span>{name}</span>
				</button>
			{/each}
		{/each}
	</div>
{/if}

<style>
	.blend {
		display: grid;
		gap: 8px;
		align-content: start;
	}
	.label {
		color: var(--ink);
		font-weight: 520;
		font-variation-settings: 'wght' 520;
	}
	.pick {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		justify-content: space-between;
		width: 100%;
		height: 34px;
		padding: 0 8px 0 10px;
		border: 0;
		border-radius: 10px;
		background: rgb(255 255 255 / 0.05);
		color: var(--ink);
		white-space: nowrap;
	}
	.pick:hover,
	.pick[aria-expanded='true'] {
		background: rgb(255 255 255 / 0.1);
	}
	.pick:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 0;
	}
	.pop {
		position: fixed;
		z-index: 60;
		display: grid;
		width: 200px;
		padding: 6px;
		border-radius: 12px;
		background: var(--glass-strong);
		backdrop-filter: blur(20px) saturate(1.3);
		-webkit-backdrop-filter: blur(20px) saturate(1.3);
		box-shadow: 0 20px 60px rgb(0 0 0 / 0.5);
		overflow-y: auto;
		scrollbar-width: none;
	}
	.pop button {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 28px;
		padding: 0 10px 0 6px;
		border: 0;
		border-radius: 7px;
		background: none;
		color: var(--ink-2);
		text-align: left;
	}
	.pop button:hover,
	.pop button:focus-visible {
		outline: none;
		color: var(--ink);
		background: rgb(255 255 255 / 0.07);
	}
	.pop button[aria-checked='true'] {
		color: var(--ink);
	}
	.tick {
		display: grid;
		place-items: center;
		width: 16px;
	}
	.rule {
		height: 2px;
		margin: 4px 6px;
		background: var(--rule);
	}
</style>
