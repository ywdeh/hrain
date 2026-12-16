<script lang="ts">
	import Blend from '#lib/ui/Blend.svelte';
	import Layers from '#lib/ui/Layers.svelte';
	import Presets from '#lib/ui/Presets.svelte';
	import Scrub from '#lib/ui/Scrub.svelte';
	import { editor } from '#lib/state/editor.svelte.ts';
	import { layout } from '#lib/state/layout.svelte.ts';
	import { prefs } from '#lib/state/prefs.svelte.ts';
	import { presets } from '#lib/state/presets.svelte.ts';
	import Window from './Window.svelte';

	const fill = $derived(layout.layersFill);
	$effect(() => {
		if (!fill && layout.layersH) layout.layersNat = layout.layersH;
	});
</script>

<Window win="layers" label="Layers" {fill}>
	<Layers
		layers={editor.stack.layers}
		selected={editor.layer.id}
		selectedIds={editor.picked}
		collapsed={prefs.layersCollapsed}
		onfold={() => layout.foldLayers()}
		ongrip={(e) => layout.dragWindow(e, 'layers', () => layout.foldLayers())}
		onselect={(id, mode) => editor.select(id, mode)}
		onadd={() => editor.addLayer()}
		onduplicate={(id) => editor.duplicateLayer(id)}
		ondelete={(id) => editor.deleteLayer(id)}
		onrename={(id, name) => editor.updateLayer(id, { name })}
		ontoggle={(id, hidden) => editor.updateLayer(id, { hidden })}
		onsolo={(id) => editor.solo(id)}
		load={editor.load}
		onsweep={(on) => editor.hold(on)}
		onmove={(id, to) => editor.moveLayer(id, to)}
	>
		{#snippet head()}
			<Presets
				user={presets.user}
				current={presets.current}
				onapply={(look) => editor.applyLook(look)}
				onsave={(n) => presets.save(n)}
				onimport={(n, look) => presets.import(n, look)}
				ondelete={(n) => presets.remove(n)}
				onreset={() => editor.resetLayers()}
				onpreview={(p) => (presets.lookPreview = p)}
			/>
		{/snippet}
		{#snippet controls()}
			<Blend bare label="Blend" bind:value={editor.layer.mode} onpreview={(v) => (presets.blendPreview = v === null ? null : { id: editor.layer.id, v })} />
			<Scrub label="Opacity" bind:value={editor.layer.opacity} />
		{/snippet}
	</Layers>
</Window>

<style>
	:global(.win.fill > .layers) {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	:global(.win.fill > .layers > .body) {
		flex: 1;
		min-height: 0;
		grid-template-rows: auto minmax(0, 1fr);
	}
	:global(.win.fill .list) {
		max-height: none;
		align-content: start;
	}
</style>
