<script lang="ts">
	import Slider from '#lib/ui/Slider.svelte';
	import Tint from '#lib/ui/Tint.svelte';
	import { DEFAULTS } from '#lib/grain/params.ts';
	import { editor } from '#lib/state/editor.svelte.ts';

	const p = $derived(editor.params);
</script>

<Slider label="Temperature" track="linear-gradient(to right, #3f6fc4, #8f9aa6 50%, #d6a93a)" bind:value={p.temperature} min={-100} max={100} reset={0} hint="Cooler to warmer" />
<Slider label="Tint" track="linear-gradient(to right, #4f9a4a, #9a949c 50%, #b54fae)" bind:value={p.tint} min={-100} max={100} reset={0} hint="Greener to more magenta" />
<Slider label="Vibrance" track="linear-gradient(to right, #6f6f6f, #8a8a8a 50%, #c9823c)" bind:value={p.vibrance} min={-100} max={100} reset={0} hint="Boosts muted colours more than strong ones" />
<Slider label="Saturation" track="linear-gradient(to right, #6f6f6f, #8a8a8a 50%, #c44a3a 70%, #3f6fc4)" bind:value={p.saturation} min={-100} max={100} reset={0} />
<Tint label="Shadow tint" bind:color={p.shadowTint} bind:amount={p.shadowTintAmount} resetColor={DEFAULTS.shadowTint} hint="Tints the dark parts of the photo" />
<Tint label="Highlight tint" bind:color={p.highlightTint} bind:amount={p.highlightTintAmount} resetColor={DEFAULTS.highlightTint} hint="Tints the bright parts of the photo" />
