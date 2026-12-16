<script lang="ts">
	import Mixer from '#lib/ui/Mixer.svelte';
	import { editor } from '#lib/state/editor.svelte.ts';
	import { mix } from '#lib/state/mixer.svelte.ts';

	const p = $derived(editor.params);
</script>

<Mixer bind:mixer={p.mixer} bind:band={mix.band} bind:hover={mix.hover} bind:picking={mix.picking} />
