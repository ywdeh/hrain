<script lang="ts">
	import type { Snippet } from 'svelte';
	import { tick } from 'svelte';
	import { Eye, EyeOff, Plus, Copy, Trash2, Lock } from '@lucide/svelte';
	import { BLEND_MODES } from '#lib/ui/Blend.svelte';
	import type { Layer } from '#lib/grain/params.ts';

	interface Props {
		layers: Layer[];
		selected: number;
		image: string;
		head: Snippet;
		controls: Snippet;
		onselect: (id: number) => void;
		onadd: () => void;
		onduplicate: (id: number) => void;
		ondelete: (id: number) => void;
		onrename: (id: number, name: string) => void;
		ontoggle: (id: number) => void;
		onmove: (id: number, to: number) => void;
	}
	let { layers, selected, image, head, controls, onselect, onadd, onduplicate, ondelete, onrename, ontoggle, onmove }: Props = $props();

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
	let drag = $state<{ id: number; from: number; dy: number; to: number } | null>(null);
	function press(e: PointerEvent, l: Layer, i: number) {
		if (e.button !== 0 || (e.target as HTMLElement).closest('button, input')) return;
		e.stopPropagation();
		onselect(l.id);
		const y0 = e.clientY;
		let moved = false;
		const move = (ev: PointerEvent) => {
			const dy = ev.clientY - y0;
			if (!moved && Math.abs(dy) < 4) return;
			moved = true;
			const to = Math.max(0, Math.min(shown.length - 1, i + Math.round(dy / ROW)));
			drag = { id: l.id, from: i, dy, to };
		};
		const up = () => {
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
			window.removeEventListener('pointercancel', up);
			if (drag && drag.to !== drag.from) onmove(drag.id, layers.length - 1 - drag.to);
			drag = null;
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
		window.addEventListener('pointercancel', up);
	}
	function shift(i: number) {
		if (!drag) return 0;
		if (i === drag.from) return drag.dy;
		if (drag.from < drag.to && i > drag.from && i <= drag.to) return -ROW;
		if (drag.from > drag.to && i < drag.from && i >= drag.to) return ROW;
		return 0;
	}
	function rowKey(e: KeyboardEvent, l: Layer, i: number) {
		if (renaming !== null) return;
		if (e.key === 'Enter' || e.key === ' ') {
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
				onselect(next.id);
				tick().then(() => list?.querySelector<HTMLElement>(`[data-layer="${next.id}"]`)?.focus());
			}
		}
	}
</script>

<div class="layers" data-drag>
	<div class="head" data-drag>
		{@render head()}
		<button class="icon" aria-label="Add layer" title="Add layer" onclick={onadd}>
			<Plus size={18} strokeWidth={1.9} />
		</button>
	</div>
	<div class="controls">
		{@render controls()}
	</div>
	<div class="list" role="listbox" aria-label="Layers" bind:this={list} data-scroll style:--rows={Math.min(shown.length, 4)} class:dragging={!!drag}>
		{#each shown as l, i (l.id)}
			<div
				class="row"
				class:sel={l.id === selected}
				class:off={l.hidden}
				class:lifted={drag?.id === l.id}
				role="option"
				aria-selected={l.id === selected}
				tabindex={l.id === selected ? 0 : -1}
				data-layer={l.id}
				style:transform={drag ? `translateY(${shift(i)}px)` : undefined}
				onpointerdown={(e) => press(e, l, i)}
				ondblclick={(e) => !(e.target as HTMLElement).closest('button') && startRename(l)}
				onkeydown={(e) => rowKey(e, l, i)}
			>
				<button class="eye" aria-label={l.hidden ? `Show ${l.name}` : `Hide ${l.name}`} aria-pressed={!l.hidden} onclick={() => ontoggle(l.id)}>
					{#if l.hidden}<EyeOff size={16} strokeWidth={1.9} />{:else}<Eye size={16} strokeWidth={1.9} />{/if}
				</button>
				{#if renaming === l.id}
					<input class="rename" bind:this={field} bind:value={draft} maxlength="40" aria-label="Layer name" onblur={commitRename} onkeydown={renameKey} />
				{:else}
					<span class="name" data-keep-case>{l.name}</span>
					<span class="meta">
						{#if l.mode}{BLEND_MODES[l.mode]}{/if}
						{#if l.opacity < 100}<span class="num">{l.opacity}%</span>{/if}
					</span>
					<span class="acts">
						<button aria-label="Duplicate {l.name}" title="Duplicate" onclick={() => onduplicate(l.id)}>
							<Copy size={14} strokeWidth={1.9} />
						</button>
						<button aria-label="Delete {l.name}" title="Delete" disabled={layers.length < 2} onclick={() => ondelete(l.id)}>
							<Trash2 size={14} strokeWidth={1.9} />
						</button>
					</span>
				{/if}
			</div>
		{/each}
	</div>
	<div class="row base" aria-label="Photo, locked">
		<span class="eye lock" aria-hidden="true"><Lock size={14} strokeWidth={1.9} /></span>
		<span class="name" data-keep-case>{image}</span>
	</div>
</div>

<style>
	.layers {
		flex: none;
		display: grid;
		gap: 10px;
		padding: 12px 12px 14px;
		border-top: var(--stroke) solid var(--line);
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
		grid-template-columns: 128px 1fr;
		align-items: start;
		gap: 14px;
		padding: 2px 10px 4px;
	}
	.controls > :global(.blend) {
		padding-top: 6px;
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
		padding: 0 4px 0 2px;
		border-radius: 10px;
		color: var(--ink-2);
		cursor: default;
		outline: none;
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
	.dragging .row {
		transition: transform 0.12s ease-out;
	}
	.dragging .row.lifted {
		z-index: 1;
		transition: none;
		background: rgb(56 56 56);
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.4);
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
	.acts {
		display: none;
		flex: none;
		gap: 2px;
	}
	.row:hover .acts,
	.row.sel .acts,
	.row:focus-within .acts {
		display: flex;
	}
	.row:hover .meta,
	.row.sel .meta,
	.row:focus-within .meta {
		display: none;
	}
	.acts button {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		padding: 0;
		border: 0;
		border-radius: 8px;
		background: none;
		color: var(--ink-3);
	}
	.acts button:hover:not(:disabled) {
		color: var(--ink);
		background: rgb(255 255 255 / 0.1);
	}
	.acts button:disabled {
		opacity: 0.35;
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
</style>
