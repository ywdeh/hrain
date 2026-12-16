<script lang="ts">
	import ViewMenu from '#lib/ui/ViewMenu.svelte';
	import { crop } from '#lib/state/crop.svelte.ts';
	import { prefs } from '#lib/state/prefs.svelte.ts';
	import { ui } from '#lib/state/ui.svelte.ts';
	import { view } from '#lib/state/view.svelte.ts';
</script>

<ViewMenu bind:loupe={prefs.showLoupe} bind:histogram={prefs.showHisto} bind:clip={prefs.clipWarn} bind:mono={ui.monoView} bind:split={ui.splitView} bind:guides={prefs.guides} />
<div class="seg" role="group" aria-label="Zoom">
	<button aria-pressed={view.zoom === 'fit'} onclick={() => view.zoomTo('fit')}>Fit</button>
	<button aria-pressed={view.zoom !== 'fit'} onclick={() => view.zoomTo(1)}>{view.zoom === 'fit' ? '100%' : view.zoomLabel}</button>
</div>
<button class="labelled" aria-pressed={view.cropping} onclick={() => crop.toggle()}>
	<span>Crop</span>
</button>
<button
	class="labelled"
	aria-pressed={ui.comparing}
	title="Hold to see the original"
	onpointerdown={() => (ui.comparing = true)}
	onpointerup={() => (ui.comparing = false)}
	onpointerleave={() => (ui.comparing = false)}
>
	<span>Compare</span>
</button>
