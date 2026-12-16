import { exportName, pickFolder, save, saveInto, type Format } from '#lib/io.ts';
import { toRender, type Stack } from '#lib/grain/params.ts';
import { toast } from '#lib/toast.svelte.ts';
import { frame } from '#lib/core/frame.ts';
import type { Doc } from '#lib/state/doc.svelte.ts';
import { editor } from '#lib/state/editor.svelte.ts';
import { engine } from '#lib/state/engine.svelte.ts';
import { prefs } from '#lib/state/prefs.svelte.ts';
import { ui } from '#lib/state/ui.svelte.ts';

let busy = false;
export const isExporting = () => busy;

function cropBox(d: Doc, c: number[]) {
	const x0 = Math.round(c[0] * d.width);
	const y0 = Math.round(c[1] * d.height);
	const w = Math.max(1, Math.min(d.width - x0, Math.round(c[2] * d.width)));
	const h = Math.max(1, Math.min(d.height - y0, Math.round(c[3] * d.height)));
	return { x0, y0, w, h };
}

export function cropPixels(d: Doc, full: Uint8Array, c: number[]) {
	const { x0, y0, w, h } = cropBox(d, c);
	if (w === d.width && h === d.height) return { px: full, w, h };
	const px = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++) px.set(full.subarray(((y0 + y) * d.width + x0) * 4, ((y0 + y) * d.width + x0 + w) * 4), y * w * 4);
	return { px, w, h };
}

export async function grabPixels(d: Doc, snap: Stack) {
	const r = engine.renderer!;
	await r.renderAsync(toRender(snap.layers), snap.crop);
	return cropPixels(d, r.readPixels(), snap.crop);
}

const label = (f: Format) => (f === 'jpeg' ? 'JPG' : 'PNG');
const failed = (err: unknown) => toast(`Export failed. ${err instanceof Error ? err.message : String(err)}`, 'error');

export async function exportImage(): Promise<boolean> {
	const d = editor.doc;
	if (!engine.renderer || !d || busy) return false;
	busy = true;
	ui.loading++;
	try {
		const snap = $state.snapshot(d.stack) as Stack;
		const { px, w, h } = await grabPixels(d, snap);
		const ok = await save(px, w, h, d.name, prefs.format, prefs.quality, d.path);
		if (ok) {
			d.markSaved();
			toast(`Saved as ${label(prefs.format)}`);
		}
		return ok;
	} catch (err) {
		failed(err);
		return false;
	} finally {
		busy = false;
		ui.loading--;
		frame.schedule(true);
	}
}

export async function exportAll(f: Format) {
	const r = engine.renderer;
	if (!r || busy || editor.docs.length < 2) return;
	const dir = await pickFolder();
	if (!dir) return;
	const n = editor.docs.length;
	const go = await new Promise<boolean>((resolve) => {
		ui.confirm(
			{
				title: `Save ${n} photos?`,
				body: `They are saved as ${label(f)} in ${dir}. Files with the same names there are replaced.`,
				actions: [{ label: `Save ${n} photos`, kind: 'primary', run: () => resolve(true) }]
			},
			() => resolve(false)
		);
	});
	if (!go) return;
	busy = true;
	ui.loading++;
	editor.doc?.commit();
	const keep = editor.doc;
	const used = new Set<string>();
	let done = 0;
	try {
		for (const d of editor.docs) {
			r.load(d.bitmap, d.width, d.height, d.blank);
			const snap = structuredClone($state.snapshot(d.stack)) as Stack;
			const { px, w, h } = await grabPixels(d, snap);
			let name = exportName(d.name, f);
			for (let k = 2; used.has(name.toLowerCase()); k++) name = exportName(d.name, f).replace(/(\.[^.]+)$/, `-${k}$1`);
			used.add(name.toLowerCase());
			await saveInto(dir, px, w, h, name, f, prefs.quality);
			d.markSaved();
			done++;
		}
		toast(`Saved ${done} photos`);
	} catch (err) {
		failed(err);
	} finally {
		if (keep) r.load(keep.bitmap, keep.width, keep.height, keep.blank);
		busy = false;
		ui.loading--;
		frame.schedule(true);
	}
}
