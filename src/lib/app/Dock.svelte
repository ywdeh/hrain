<script lang="ts">
	import { GripVertical, Redo2, Undo2 } from '@lucide/svelte';
	import { slide } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { frame } from '#lib/core/frame.ts';
	import { motion } from '#lib/toast.svelte.ts';
	import { editor, type Tab } from '#lib/state/editor.svelte.ts';
	import { layout } from '#lib/state/layout.svelte.ts';
	import { prefs } from '#lib/state/prefs.svelte.ts';
	import Inspector from './Inspector.svelte';
	import Window from './Window.svelte';
	import ColourTab from './tabs/ColourTab.svelte';
	import EffectsTab from './tabs/EffectsTab.svelte';
	import GrainTab from './tabs/GrainTab.svelte';
	import LightTab from './tabs/LightTab.svelte';
	import MixerTab from './tabs/MixerTab.svelte';
	import { TABS } from './tabs/meta.ts';

	const bodies: Record<Tab, typeof GrainTab> = { grain: GrainTab, light: LightTab, colour: ColourTab, mixer: MixerTab, glow: EffectsTab };

	let bodyEl = $state<HTMLElement>();
	let fadeTop = $state(false);
	let fadeBottom = $state(false);
	function updateFade() {
		if (!bodyEl) return;
		const t = bodyEl.scrollTop > 1;
		const b = bodyEl.scrollTop + bodyEl.clientHeight < bodyEl.scrollHeight - 1;
		if (t !== fadeTop) fadeTop = t;
		if (b !== fadeBottom) fadeBottom = b;
	}
	$effect(() => {
		if (!bodyEl) return;
		const ro = new ResizeObserver(updateFade);
		ro.observe(bodyEl);
		const panels = bodyEl.firstElementChild;
		if (panels) ro.observe(panels);
		return () => ro.disconnect();
	});

	$effect(() => {
		layout.tab = editor.tab;
	});

	$effect(() => {
		const el = layout.dockEl;
		if (!el) return;
		const ro = new ResizeObserver(() => {
			layout.dockSize = { w: el.offsetWidth, h: el.offsetHeight };
			frame.schedule();
		});
		ro.observe(el);
		return () => ro.disconnect();
	});

	const shut = $derived(prefs.collapsed);
</script>

<Window win="dock" label="Adjustments" fill={layout.dockFill}>
	<div class="dock-head" class:open={!shut} data-drag bind:offsetHeight={layout.headH}>
		<div class="tabs" role="tablist" aria-label="Adjustments" data-drag>
			{#each TABS as t}
				<button
					role="tab"
					aria-selected={editor.tab === t.id}
					aria-label={t.label}
					title={t.label}
					class:changed={editor.changedTabs.has(t.id)}
					onclick={() => {
						editor.tab = t.id;
						if (prefs.collapsed) layout.foldDock();
					}}
				>
					<t.icon size={20} strokeWidth={1.8} />
				</button>
			{/each}
		</div>
		<div class="tools" data-drag>
			<button class="icon" aria-label="Undo" title="Undo" disabled={!editor.doc?.canUndo} onclick={() => editor.undo()}>
				<Undo2 size={18} strokeWidth={1.9} />
			</button>
			<button class="icon" aria-label="Redo" title="Redo" disabled={!editor.doc?.canRedo} onclick={() => editor.redo()}>
				<Redo2 size={18} strokeWidth={1.9} />
			</button>
		</div>
		<button
			class="icon grip"
			aria-label="Move adjustments"
			title={`Drag to move, click to ${shut ? 'show' : 'hide'}`}
			onpointerdown={(e) => layout.dragWindow(e, 'dock', () => layout.foldDock())}
			onclick={(e) => e.detail === 0 && layout.foldDock()}
		>
			<GripVertical size={18} strokeWidth={1.9} />
		</button>
	</div>

	{#if !shut}
		<div
			class="body"
			class:fill={layout.dockFill}
			data-drag
			data-scroll
			class:fade-top={fadeTop}
			class:fade-bottom={fadeBottom}
			bind:this={bodyEl}
			onscroll={updateFade}
			style:height="{layout.bodyH}px"
			transition:slide={{ duration: motion(140), easing: cubicOut }}
		>
			<div class="panels" data-drag>
				{#each TABS as t}
					{@const Body = bodies[t.id]}
					<div class="panel" data-drag class:on={editor.tab === t.id} bind:offsetHeight={layout.panelH[t.id]} role="tabpanel" aria-label={t.label} inert={editor.tab !== t.id}>
						<Body />
					</div>
				{/each}
			</div>
		</div>
		{#if (prefs.showLoupe || layout.histoInDock) && layout.loupeIn}
			<Inspector />
		{/if}
		<div class="foot" data-drag transition:slide={{ duration: motion(140), easing: cubicOut }}>
			<button class="ghost" disabled={!editor.layersDirty} onclick={() => editor.resetLayers()}>{editor.picked.length > 1 ? 'Reset layers' : 'Reset layer'}</button>
			<button class="ghost" disabled={!editor.changedTabs.has(editor.tab)} onclick={() => editor.resetTab()}>
				Reset {TABS.find((t) => t.id === editor.tab)?.label.toLowerCase()}
			</button>
			{#if editor.tab === 'grain'}
				<button class="ghost push" disabled={!editor.pickedLayers.some((l) => l.params.amount)} onclick={() => editor.newPattern()}>New pattern</button>
			{/if}
		</div>
	{/if}
</Window>

<style>
	.dock-head {
		display: grid;
		grid-template-columns: 1fr auto auto;
		gap: 8px 4px;
		align-items: center;
		padding: 9px 9px 8px;
	}
	.dock-head.open {
		border-bottom: var(--stroke) solid var(--line);
	}
	.dock-head:not(.open) .tabs button[aria-selected='true'] {
		background: none;
	}
	.tools {
		display: flex;
		align-items: center;
		margin: 0;
	}
	.tools .icon {
		color: var(--ink-3);
	}
	.tools .icon:not(:disabled):hover {
		color: var(--ink);
	}
	.grip {
		cursor: grab;
		touch-action: none;
	}
	.tabs {
		display: flex;
		justify-content: space-between;
		gap: 2px;
		margin-right: 10px;
		padding: 3px;
		border-radius: 13px;
		background: rgb(255 255 255 / 0.04);
	}
	.tabs button {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		flex: 1;
		height: 34px;
		min-width: 40px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink-2);
		border-radius: 10px;
		white-space: nowrap;
	}
	.tabs button:hover {
		color: var(--ink);
		background: rgb(255 255 255 / 0.04);
	}
	.tabs button[aria-selected='true'] {
		color: var(--ink);
		background: rgb(255 255 255 / 0.1);
	}
	.tabs button.changed::after {
		content: '';
		position: absolute;
		top: 6px;
		right: 6px;
		width: 5px;
		height: 5px;
		border-radius: 50%;
		corner-shape: round;
		background: var(--ink-2);
	}
	.tabs button[aria-selected='true'].changed::after {
		background: var(--ink);
	}
	.tabs button:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 0;
	}
	.body {
		flex: 0 1 auto;
		min-height: 0;
		overflow-y: auto;
		scrollbar-width: none;
		overscroll-behavior: contain;
		transition: height 0.1s cubic-bezier(0.2, 0.8, 0.2, 1);
		--ft: 0px;
		--fb: 0px;
		mask-image: linear-gradient(transparent, #000 var(--ft), #000 calc(100% - var(--fb)), transparent);
	}
	.body::-webkit-scrollbar {
		display: none;
	}
	.body.fade-top {
		--ft: 40px;
	}
	.body.fade-bottom {
		--fb: 40px;
	}
	.body.fill {
		flex: 1 1 auto;
		height: auto !important;
	}
	.panels {
		position: relative;
		overflow: clip;
	}
	.panel {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		display: grid;
		grid-template-columns: 1fr;
		gap: 22px;
		align-content: start;
		padding: 22px;
		visibility: hidden;
	}
	.panel.on {
		position: relative;
		visibility: visible;
	}
	.foot {
		flex: none;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		min-height: 62px;
		padding: 13px 18px 14px;
		border-top: var(--stroke) solid var(--line);
	}
	.foot .ghost {
		padding: 0 11px;
	}
	.foot .push {
		margin-left: auto;
	}
</style>
