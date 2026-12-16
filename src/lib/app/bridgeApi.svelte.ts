import { frame } from '#lib/core/frame.ts';
import type { BridgeApi } from '#lib/bridge.ts';
import { BUILT_IN } from '#lib/grain/params.ts';
import type { Stack } from '#lib/grain/params.ts';
import { BLEND_MODES } from '#lib/ui/Blend.svelte';
import { editor, type Tab } from '#lib/state/editor.svelte.ts';
import { engine } from '#lib/state/engine.svelte.ts';
import { presets } from '#lib/state/presets.svelte.ts';
import { grabPixels } from './exporter.svelte.ts';

async function toJpeg(px: Uint8Array, w: number, h: number, max: number) {
	const source = document.createElement('canvas');
	source.width = w;
	source.height = h;
	source.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px), w, h), 0, 0);
	const k = Math.min(1, max / Math.max(w, h));
	const out = document.createElement('canvas');
	out.width = Math.max(1, Math.round(w * k));
	out.height = Math.max(1, Math.round(h * k));
	const ctx = out.getContext('2d')!;
	ctx.fillStyle = '#fff';
	ctx.fillRect(0, 0, out.width, out.height);
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(source, 0, 0, out.width, out.height);
	const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/jpeg', 0.86));
	if (!blob) throw new Error('Could not make the preview.');
	const bytes = new Uint8Array(await blob.arrayBuffer());
	let bin = '';
	for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return { image: btoa(bin), mimeType: 'image/jpeg', width: out.width, height: out.height };
}

export const bridgeApi: BridgeApi = {
	photo: () => editor.doc?.name ?? null,
	read: () => $state.snapshot(editor.params) as unknown as Record<string, unknown>,
	write: (key, value) => {
		(editor.params as unknown as Record<string, unknown>)[key] = Array.isArray(value) ? [...value] : value;
	},
	presets: () => ({ saved: presets.user.map((p) => p.name), builtIn: BUILT_IN.map((p) => p.name) }),
	applyPreset: (name) => {
		const found = presets.find(name);
		if (!found) return false;
		editor.applyLook(found.params);
		return true;
	},
	savePreset: (name) => presets.save(name),
	reset: (id) => {
		if (id === null) editor.resetAll();
		else editor.resetTab(id === 'effects' ? 'glow' : (id as Tab));
	},
	blendModes: BLEND_MODES,
	layers: () => [...editor.stack.layers].reverse().map((l) => ({ id: l.id, name: l.name, hidden: l.hidden, opacity: l.opacity, blend: l.mode, selected: l.id === editor.layer.id })),
	selectLayer: (id) => editor.select(id),
	addLayer: (name) => editor.addLayer(name),
	duplicateLayer: (id) => editor.duplicateLayer(id),
	deleteLayer: (id) => editor.deleteLayer(id),
	updateLayer: (id, patch) => editor.updateLayer(id, patch),
	preview: async (max) => {
		const d = editor.doc;
		if (!engine.renderer || !d) throw new Error('No photo is open in hrain. Open one first.');
		try {
			const { px, w, h } = await grabPixels(d, $state.snapshot(editor.stack) as Stack);
			return await toJpeg(px, w, h, max);
		} finally {
			frame.schedule(true);
		}
	}
};
