<script lang="ts">
	import type { Snippet } from 'svelte';
	import { tick } from 'svelte';
	import { Eye, EyeOff, Plus, Lock, GripVertical } from '@lucide/svelte';
	import { slide } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { motion } from '#lib/toast.svelte.ts';
	import { BLEND_MODES } from '#lib/ui/Blend.svelte';
	import type { Layer } from '#lib/grain/params.ts';
	import { drag } from '#lib/core/drag.ts';
	import ContextMenu, { type MenuItem } from '#lib/ui/ContextMenu.svelte';

	interface Props {
		layers: Layer[];
		selected: number;
		selectedIds: number[];
		collapsed: boolean;
		onfold: () => void;
		ongrip: (e: PointerEvent) => void;
		head: Snippet;
		controls: Snippet;
		onselect: (id: number, mode?: 'one' | 'range' | 'toggle') => void;
		onadd: () => void;
		onduplicate: (id: number) => number | null;
		ondelete: (id: number) => void;
		onrename: (id: number, name: string) => void;
		ontoggle: (id: number, hidden: boolean) => void;
		onsweep: (on: boolean) => void;
		onsolo: (id: number) => void;
		load?: { value: number; ms: number; busy: boolean } | null;
		onmove: (id: number, to: number) => void;
	}
	let { layers, selected, selectedIds, collapsed, onfold, ongrip, head, controls, onselect, onadd, onduplicate, ondelete, onrename, ontoggle, onsweep, onsolo, onmove, load }: Props = $props();

	const ROW = 36;
	const shown = $derived([...layers].reverse());

	let renaming = $state<number | null>(null);
	let draft = $state('');
	let field = $state<HTMLInputElement>();
	async function startRename(l: Layer) {
		renaming = l.id;
		draft = l.name;
		await tick();
		field?.select();
	}
	function commitRename() {
		if (renaming !== null && draft.trim()) onrename(renaming, draft);
		renaming = null;
	}
	function renameKey(e: KeyboardEvent) {
		e.stopPropagation();
		if (e.key === 'Enter') commitRename();
		else if (e.key === 'Escape') renaming = null;
	}

	let list = $state<HTMLDivElement>();
	let root = $state<HTMLDivElement>();
	type Drag = { id: number; name: string; count: number; from: number; to: number; x: number; y: number; w: number; out: boolean; copy: boolean };
	let lift = $state<Drag | null>(null);
	function press(e: PointerEvent, l: Layer, i: number) {
		if (e.button !== 0 || (e.target as HTMLElement).closest('button, input')) return;
		e.stopPropagation();
		const mod = e.shiftKey ? 'range' : e.ctrlKey || e.metaKey ? 'toggle' : 'one';
		const keep = mod === 'one' && selectedIds.length > 1 && selectedIds.includes(l.id);
		if (!keep) onselect(l.id, mod);
		if (mod !== 'one') return;
		const row = (e.currentTarget as HTMLElement).getBoundingClientRect();
		const ox = e.clientX - row.left;
		const oy = e.clientY - row.top;
		const y0 = e.clientY;
		drag(e, {
			onMove: (ev) => {
				const box = root!.getBoundingClientRect();
				const out = ev.clientX < box.left - 24 || ev.clientX > box.right + 24 || ev.clientY < box.top - 24 || ev.clientY > box.bottom + 24;
				const to = out ? i : Math.max(0, Math.min(shown.length - 1, i + Math.round((ev.clientY - y0) / ROW)));
				lift = { id: l.id, name: l.name, count: selectedIds.length > 1 && selectedIds.includes(l.id) ? selectedIds.length : 1, from: i, to, x: ev.clientX - ox, y: ev.clientY - oy, w: row.width, out, copy: ev.altKey };
			},
			onCancel: () => (lift = null),
			onEnd: (_ev, moved) => {
				const d = lift;
				lift = null;
				if (!moved || !d) {
					if (keep) onselect(l.id, 'one');
					return;
				}
				if (d.out) {
					if (!d.copy) ondelete(d.id);
					return;
				}
				if (d.copy) {
					const id = onduplicate(d.id);
					if (id !== null) onmove(id, layers.length - 1 - d.to);
				} else if (d.to !== d.from) onmove(d.id, layers.length - 1 - d.to);
			}
		});
	}
	$effect(() => {
		const id = selected;
		tick().then(() => list?.querySelector<HTMLElement>(`[data-layer="${id}"]`)?.scrollIntoView({ block: 'nearest' }));
	});
	let sweeping = $state(false);
	function sweep(e: PointerEvent, l: Layer, i: number) {
		if (e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();
		if (e.altKey) {
			onsolo(l.id);
			return;
		}
		const hide = !l.hidden;
		let last = i;
		sweeping = true;
		onsweep(true);
		ontoggle(l.id, hide);
		const end = () => {
			sweeping = false;
			onsweep(false);
		};
		drag(e, {
			threshold: 0,
			grab: false,
			onMove: (ev) => {
				const row = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-layer]');
				if (!row || !list?.contains(row)) return;
				const at = shown.findIndex((x) => x.id === Number(row.dataset.layer));
				if (at < 0 || at === last) return;
				const step = at > last ? 1 : -1;
				for (let k = last + step; k !== at + step; k += step) if (shown[k].hidden !== hide) ontoggle(shown[k].id, hide);
				last = at;
			},
			onEnd: end,
			onCancel: end
		});
	}
	function shift(i: number) {
		if (!lift || lift.copy || lift.out || i === lift.from) return 0;
		if (lift.count > 1) return 0;
		if (lift.from < lift.to && i > lift.from && i <= lift.to) return -ROW;
		if (lift.from > lift.to && i < lift.from && i >= lift.to) return ROW;
		return 0;
	}
	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}
	let menu = $state<{ x: number; y: number; items: MenuItem[] } | null>(null);
	function openMenu(e: MouseEvent, l: Layer) {
		e.preventDefault();
		if (!selectedIds.includes(l.id)) onselect(l.id, 'one');
		const many = selectedIds.length > 1 && selectedIds.includes(l.id);
		menu = {
			x: e.clientX,
			y: e.clientY,
			items: [
				{ label: 'Rename', key: 'F2', disabled: many, run: () => startRename(l) },
				{ label: 'Duplicate', run: () => onduplicate(l.id) },
				{ label: l.hidden ? 'Show' : 'Hide', run: () => ontoggle(l.id, !l.hidden) },
				{ label: 'Show only this layer', disabled: many || layers.length < 2, run: () => onsolo(l.id) },
				{ rule: true, label: '' },
				{ label: many ? `Delete ${selectedIds.length} layers` : 'Delete', key: 'Del', danger: true, disabled: layers.length <= (many ? selectedIds.length : 1), run: () => ondelete(l.id) }
			]
		};
	}
	const canDelete = $derived(layers.length > (lift?.count ?? 1));
	function rowKey(e: KeyboardEvent, l: Layer, i: number) {
		if (renaming !== null) return;
		if (e.key === 'Delete') {
			e.preventDefault();
			ondelete(l.id);
		} else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
			e.preventDefault();
			onselect(shown[0].id, 'one');
			if (shown.length > 1) onselect(shown[shown.length - 1].id, 'range');
		} else if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			onselect(l.id);
		} else if (e.key === 'F2') {
			e.preventDefault();
			startRename(l);
		} else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
			e.preventDefault();
			const to = i + (e.key === 'ArrowUp' ? -1 : 1);
			if (to >= 0 && to < shown.length) onmove(l.id, layers.length - 1 - to);
		} else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
			e.preventDefault();
			const next = shown[i + (e.key === 'ArrowUp' ? -1 : 1)];
			if (next) {
				onselect(next.id, e.shiftKey ? 'range' : 'one');
				tick().then(() => list?.querySelector<HTMLElement>(`[data-layer="${next.id}"]`)?.focus());
			}
		}
	}
</script>

{#if lift}
	<div class="ghost" use:portal class:out={lift.out && !lift.copy} class:dead={lift.out && !lift.copy && !canDelete} style="transform: translate3d({lift.x}px, {lift.y}px, 0); width: {lift.w}px" aria-hidden="true">
		<span class="name" data-keep-case>{lift.count > 1 ? `${lift.count} layers` : lift.name}</span>
		<span class="hint">{lift.out ? (lift.copy ? 'Cancel' : canDelete ? 'Release to delete' : 'The last layer stays') : lift.copy ? 'Copy' : ''}</span>
	</div>
{/if}

{#if menu}
	<ContextMenu x={menu.x} y={menu.y} items={menu.items} onclose={() => (menu = null)} />
{/if}

<div class="layers" data-drag bind:this={root}>
	<div class="head" data-drag>
		{@render head()}
		<button class="icon" aria-label="Add layer" title="Add layer" onclick={onadd}>
			<Plus size={18} strokeWidth={1.9} />
		</button>
		<button class="icon chev" aria-label="Move layers" title={`Drag to move, click to ${collapsed ? 'show' : 'hide'}`} onpointerdown={ongrip} onclick={(e) => e.detail === 0 && onfold()}>
			<GripVertical size={18} strokeWidth={1.9} />
		</button>
	</div>
	{#if !collapsed}
	<div class="body" data-drag transition:slide={{ duration: motion(160), easing: cubicOut }}>
	<div class="controls">
		{@render controls()}
	</div>
	<div class="list" role="listbox" aria-label="Layers" bind:this={list} data-scroll style:--rows={Math.min(shown.length, 4)} class:dragging={!!lift} class:sweeping>
		{#each shown as l, i (l.id)}
			<div
				class="row"
				class:sel={selectedIds.includes(l.id)}
				class:off={l.hidden}
				class:before={!!lift && lift.count > 1 && !lift.out && !lift.copy && lift.to === i && lift.to <= lift.from}
				class:after={!!lift && lift.count > 1 && !lift.out && !lift.copy && lift.to === i && lift.to > lift.from}
				class:lifted={lift?.id === l.id && !lift.copy}
				role="option"
				aria-selected={selectedIds.includes(l.id)}
				tabindex={l.id === selected ? 0 : -1}
				data-layer={l.id}
				style:transform={lift ? `translateY(${shift(i)}px)` : undefined}
				onpointerdown={(e) => press(e, l, i)}
				oncontextmenu={(e) => openMenu(e, l)}
				ondblclick={(e) => !(e.target as HTMLElement).closest('button') && startRename(l)}
				onkeydown={(e) => rowKey(e, l, i)}
			>
				{#if renaming === l.id}
					<input class="rename" bind:this={field} bind:value={draft} maxlength="40" aria-label="Layer name" onblur={commitRename} onkeydown={renameKey} />
				{:else}
					<span class="name" data-keep-case>{l.name}</span>
					<span class="meta">
						{#if l.mode}{BLEND_MODES[l.mode]}{/if}
						{#if l.opacity < 100}<span class="num">{l.opacity}%</span>{/if}
					</span>
				{/if}
				<button class="eye" aria-label={l.hidden ? `Show ${l.name}` : `Hide ${l.name}`} aria-pressed={!l.hidden} onpointerdown={(e) => sweep(e, l, i)} onclick={(e) => e.detail === 0 && ontoggle(l.id, !l.hidden)}>
					{#if l.hidden}<EyeOff size={16} strokeWidth={1.9} />{:else}<Eye size={16} strokeWidth={1.9} />{/if}
				</button>
			</div>
		{/each}
	</div>
	<div class="row base" aria-label="Image, locked">
		<span class="name">image</span>
		<span class="eye lock" aria-hidden="true"><Lock size={14} strokeWidth={1.9} /></span>
	</div>
	{#if load}
		<div class="load" title="Estimated time to redraw every layer on this computer, {load.ms} ms">
			<span class="meter" class:high={load.value > 0.75} class:busy={load.busy}><span style:width="{load.value > 0 || load.busy ? Math.max(4, Math.round(load.value * 100)) : 0}%"></span></span>
		</div>
	{/if}
	</div>
	{/if}
</div>

<style>
	.layers {
		padding: 9px 9px 9px 12px;
	}
	.body {
		display: grid;
		gap: 10px;
		padding: 10px 3px 5px 0;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.head > :global(.presets) {
		flex: 1;
		min-width: 0;
	}
	.head > :global(.presets .trigger) {
		width: 100%;
	}
	.icon.chev {
		background: none;
		margin-left: -4px;
		cursor: grab;
		touch-action: none;
	}
	.icon {
		display: grid;
		place-items: center;
		flex: none;
		width: 34px;
		height: 34px;
		padding: 0;
		border: 0;
		border-radius: 10px;
		background: rgb(255 255 255 / 0.05);
		color: var(--ink-2);
	}
	.icon:hover {
		color: var(--ink);
		background: rgb(255 255 255 / 0.1);
	}
	.controls {
		display: grid;
		grid-template-columns: 1fr 84px;
		gap: 6px;
	}
	.list {
		display: grid;
		grid-auto-rows: 36px;
		max-height: calc(var(--rows) * 36px);
		overflow-y: auto;
		scrollbar-width: none;
		overscroll-behavior: contain;
	}
	.list::-webkit-scrollbar {
		display: none;
	}
	.row {
		position: relative;
		display: flex;
		align-items: center;
		gap: 6px;
		height: 36px;
		padding: 0 2px 0 12px;
		border-radius: 10px;
		color: var(--ink-2);
		cursor: default;
		outline: none;
	}
	.row.before::before,
	.row.after::after {
		content: '';
		position: absolute;
		left: 8px;
		right: 8px;
		height: 2px;
		border-radius: 1px;
		background: rgb(255 255 255 / 0.5);
	}
	.row.before::before {
		top: -1px;
	}
	.row.after::after {
		bottom: -1px;
	}
	.list .row:hover {
		background: rgb(255 255 255 / 0.04);
	}
	.row.sel,
	.list .row.sel:hover {
		background: rgb(255 255 255 / 0.09);
		color: var(--ink);
	}
	.row:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: -2px;
	}
	.sweeping {
		user-select: none;
	}
	.dragging .row {
		transition: transform 0.12s ease-out;
	}
	.dragging .row.lifted {
		opacity: 0;
		transition: none;
	}
	.ghost {
		position: fixed;
		left: 0;
		top: 0;
		z-index: 70;
		display: flex;
		align-items: center;
		gap: 8px;
		height: 36px;
		padding: 0 12px;
		border-radius: 10px;
		background: rgb(56 56 56);
		color: var(--ink);
		box-shadow: 0 12px 32px rgb(0 0 0 / 0.45);
		pointer-events: none;
		transition: background-color 0.12s ease-out;
	}
	.ghost .hint {
		flex: none;
		font-size: 12px;
		color: var(--ink-2);
	}
	.ghost.out {
		background: rgb(40 40 40);
		color: var(--ink-3);
		opacity: 0.7;
		box-shadow: 0 8px 20px rgb(0 0 0 / 0.3);
	}
	.ghost.out .name {
		text-decoration: line-through;
	}
	.ghost.dead {
		background: rgb(56 56 56);
		opacity: 0.8;
	}
	.row.off .name,
	.row.off .meta {
		opacity: 0.45;
	}
	.eye {
		display: grid;
		place-items: center;
		flex: none;
		width: 32px;
		height: 32px;
		padding: 0;
		border: 0;
		border-radius: 8px;
		background: none;
		color: inherit;
	}
	.eye:hover {
		background: rgb(255 255 255 / 0.08);
		color: var(--ink);
	}
	.eye.lock {
		color: var(--ink-3);
	}
	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.meta {
		display: flex;
		gap: 6px;
		flex: none;
		font-size: 12px;
		color: var(--ink-3);
	}
	.num {
		font-variant-numeric: tabular-nums;
	}
	.rename {
		flex: 1;
		min-width: 0;
		height: 28px;
		font: inherit;
		color: var(--ink);
		background: rgb(255 255 255 / 0.06);
		border: 1px solid var(--ink-3);
		border-radius: 6px;
		padding: 0 8px;
		outline: none;
		user-select: text;
		-webkit-user-select: text;
	}
	.base {
		color: var(--ink-3);
		margin-top: -10px;
	}
	.load {
		display: flex;
		align-items: center;
		gap: 10px;
		height: 20px;
		padding: 0 6px 0 12px;
		font-size: 12px;
		color: var(--ink-3);
	}
	.meter {
		flex: 1;
		height: 4px;
		border-radius: 2px;
		background: rgb(255 255 255 / 0.07);
		overflow: hidden;
	}
	.meter > span {
		display: block;
		height: 100%;
		border-radius: 2px;
		background: rgb(255 255 255 / 0.3);
		transition: width 0.2s ease-out;
	}
	.meter.high > span {
		background: rgb(255 255 255 / 0.6);
	}
	.meter.busy > span {
		animation: busy 0.7s ease-in-out 0.15s infinite alternate;
	}
	@keyframes busy {
		to {
			opacity: 0.35;
		}
	}
</style>
