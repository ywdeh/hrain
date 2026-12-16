import { frame } from '#lib/core/frame.ts';
import { decode, fileName, isTauri, pickPaths, readPath } from '#lib/io.ts';
import { freshStack } from '#lib/grain/params.ts';
import { toast } from '#lib/toast.svelte.ts';
import { Doc } from '#lib/state/doc.svelte.ts';
import { editor } from '#lib/state/editor.svelte.ts';
import { engine } from '#lib/state/engine.svelte.ts';
import { recents } from '#lib/state/recents.svelte.ts';
import { ui } from '#lib/state/ui.svelte.ts';
import { view } from '#lib/state/view.svelte.ts';

let canvasCount = 0;
let quitting = false;

export function activate(id: number) {
	if (id === editor.activeId) return;
	const next = editor.docs.find((x) => x.id === id);
	const r = engine.renderer;
	if (!next || !r) return;
	view.cropping = false;
	editor.doc?.commit();
	view.save(editor.doc);
	r.load(next.bitmap, next.width, next.height, next.blank);
	editor.activeId = id;
	view.load(next);
	frame.schedule(true);
}

export function closeDoc(id: number) {
	const i = editor.docs.findIndex((d) => d.id === id);
	if (i < 0) return;
	const d = editor.docs[i];
	const rest = editor.docs.filter((x) => x.id !== id);
	if (id === editor.activeId) {
		const next = rest[i] ?? rest[i - 1];
		editor.activeId = null;
		editor.docs = rest;
		if (next) activate(next.id);
		else frame.schedule();
	} else {
		editor.docs = rest;
	}
	editor.dispose(d);
	d.bitmap.close();
}

export function requestClose(id: number, exportFirst: () => Promise<boolean>) {
	const d = editor.docs.find((x) => x.id === id);
	if (!d) return;
	if (!d.dirty) return closeDoc(id);
	ui.confirm({
		title: `Close ${d.name}?`,
		body: "Your edits to this photo haven't been exported. If you close it, they are lost.",
		actions: [
			{ label: 'Close without exporting', kind: 'danger', run: () => closeDoc(id) },
			{
				label: 'Export…',
				kind: 'primary',
				run: async () => {
					activate(id);
					if (await exportFirst()) closeDoc(id);
				}
			}
		]
	});
}

const lost = (n: number, what: string) => (n === 1 ? `One photo has edits that haven't been exported. ${what}` : `${n} photos have edits that haven't been exported. ${what}`);

export function requestUpdate(go: () => void) {
	const n = editor.dirtyIds.size;
	if (!n) return go();
	ui.confirm({
		title: 'Update hrain?',
		body: lost(n, 'The update restarts hrain and they are lost.'),
		actions: [{ label: 'Update without exporting', kind: 'danger', run: go }]
	});
}

export function requestQuit(quit: () => void) {
	const n = editor.dirtyIds.size;
	if (!n || quitting) return quit();
	ui.confirm({
		title: 'Quit hrain?',
		body: lost(n, 'They are lost if you quit.'),
		actions: [{ label: 'Quit without exporting', kind: 'danger', run: () => ((quitting = true), quit()) }]
	});
}

export const isQuitting = () => quitting;

const isImage = (f: File) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|avif|gif|bmp|tiff?)$/i.test(f.name);

type Source = { file: File; path?: undefined } | { path: string; file?: undefined };

export async function openSources(list: Source[]) {
	const r = engine.renderer;
	if (!r || !list.length) return;
	const problems: string[] = [];
	const skipped: string[] = [];
	let lastId: number | null = null;
	for (const src of list) {
		const f = src.file;
		const p = src.path;
		const dup = f
			? editor.docs.find((x) => !x.path && x.name === f.name && x.size === f.size && x.modified === f.lastModified)
			: editor.docs.find((x) => x.path && p && x.path.toLowerCase() === p.toLowerCase());
		if (dup) {
			lastId = dup.id;
			toast(`${dup.name} is already open.`);
			continue;
		}
		ui.loading++;
		try {
			let file: File;
			try {
				file = src.file ?? (await readPath(src.path!));
			} catch (err) {
				const msg = String(err instanceof Error ? err.message : err);
				if (src.path && msg.includes('no longer there')) recents.forget(src.path);
				problems.push(msg);
				continue;
			}
			if (!isImage(file)) {
				skipped.push(file.name);
				continue;
			}
			const dec = await decode(file, r.maxSize);
			const d = new Doc({
				name: file.name,
				path: src.path,
				size: file.size,
				modified: file.lastModified,
				bitmap: dec.bitmap,
				width: dec.width,
				height: dec.height,
				scaledFrom: dec.width !== dec.originalWidth ? [dec.originalWidth, dec.originalHeight] : undefined
			});
			editor.add(d);
			lastId = d.id;
			if (src.path) recents.remember(src.path, dec.bitmap);
			if (d.scaledFrom) toast(`${d.name} was reduced from ${d.scaledFrom[0]} × ${d.scaledFrom[1]} to fit this GPU.`, 'info', 5000);
		} catch (err) {
			problems.push(`Could not open ${src.file?.name ?? fileName(src.path!)}. ${err instanceof Error ? err.message : ''}`.trim());
		} finally {
			ui.loading--;
		}
	}
	if (skipped.length) problems.push(`${skipped.join(', ')} ${skipped.length > 1 ? 'are not images' : 'is not an image'} this app can open.`);
	if (problems.length) toast(problems.join(' '), 'error');
	if (lastId !== null) activate(lastId);
}

export async function createCanvas(w: number, h: number) {
	ui.making = false;
	if (!engine.renderer) return;
	const c = new OffscreenCanvas(w, h);
	c.getContext('2d')?.clearRect(0, 0, w, h);
	const bitmap = await createImageBitmap(c);
	const stack = freshStack();
	stack.layers[0].params.amount = 16;
	const d = new Doc({ name: `canvas ${++canvasCount}.png`, size: 0, modified: Date.now(), bitmap, width: w, height: h, blank: true, stack });
	editor.add(d);
	activate(d.id);
	editor.tab = 'grain';
}

export const openFiles = (files: Iterable<File>) => openSources([...files].map((file) => ({ file })));
export const openPaths = (paths: string[]) => openSources(paths.map((path) => ({ path })));

export async function openDialog() {
	if (!isTauri()) {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = 'image/*';
		input.multiple = true;
		input.onchange = () => input.files?.length && openFiles(input.files);
		input.click();
		return;
	}
	try {
		const paths = await pickPaths();
		if (paths.length) await openPaths(paths);
	} catch (err) {
		toast(err instanceof Error ? err.message : String(err), 'error');
	}
}
