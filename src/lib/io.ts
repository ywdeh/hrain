export const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export interface Decoded {
	bitmap: ImageBitmap;
	width: number;
	height: number;
	originalWidth: number;
	originalHeight: number;
}

export async function decode(blob: Blob, maxSize: number): Promise<Decoded> {
	const opts: ImageBitmapOptions = {
		imageOrientation: 'from-image',
		premultiplyAlpha: 'none',
		colorSpaceConversion: 'default'
	};
	let bitmap = await createImageBitmap(blob, opts);
	const ow = bitmap.width;
	const oh = bitmap.height;
	if (ow > maxSize || oh > maxSize) {
		const s = maxSize / Math.max(ow, oh);
		const w = Math.floor(ow * s);
		const h = Math.floor(oh * s);
		bitmap.close();
		bitmap = await createImageBitmap(blob, {
			...opts,
			resizeWidth: w,
			resizeHeight: h,
			resizeQuality: 'high'
		});
	}
	return { bitmap, width: bitmap.width, height: bitmap.height, originalWidth: ow, originalHeight: oh };
}

export const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'bmp'];

const MIME: Record<string, string> = {
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	png: 'image/png',
	webp: 'image/webp',
	avif: 'image/avif',
	gif: 'image/gif',
	bmp: 'image/bmp'
};

export const fileName = (path: string) => path.split(/[\\/]/).pop() || 'photo';
export const folderOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')));
const sep = (dir: string) => (dir.includes('\\') ? '\\' : '/');

const DIRS_KEY = 'hrain.dirs.v1';
function dirs(): { open?: string; save?: string } {
	try {
		return JSON.parse(localStorage.getItem(DIRS_KEY) ?? '{}');
	} catch {
		return {};
	}
}
function rememberDir(kind: 'open' | 'save', path: string) {
	try {
		localStorage.setItem(DIRS_KEY, JSON.stringify({ ...dirs(), [kind]: folderOf(path) }));
	} catch {
		return;
	}
}

export async function pickPaths(): Promise<string[]> {
	const { open } = await import('@tauri-apps/plugin-dialog');
	const picked = await open({
		multiple: true,
		directory: false,
		defaultPath: dirs().open,
		filters: [{ name: 'Images', extensions: IMAGE_EXTENSIONS }]
	});
	if (!picked) return [];
	const list = Array.isArray(picked) ? picked : [picked];
	if (list.length) rememberDir('open', list[0]);
	return list;
}

export async function readPath(path: string): Promise<File> {
	const { invoke } = await import('@tauri-apps/api/core');
	const buf = await invoke<ArrayBuffer>('read_image', { path });
	const name = fileName(path);
	const ext = name.split('.').pop()?.toLowerCase() ?? '';
	return new File([buf], name, { type: MIME[ext] ?? 'application/octet-stream' });
}

export type Format = 'jpeg' | 'png';

export function exportName(name: string, format: Format) {
	const base = name.replace(/\.[^.]+$/, '') || 'photo';
	return `${base}-grain.${format === 'jpeg' ? 'jpg' : 'png'}`;
}

async function encodeInBrowser(px: Uint8Array, w: number, h: number, format: Format, quality: number) {
	const canvas = new OffscreenCanvas(w, h);
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Could not create a canvas to encode the image.');
	ctx.putImageData(new ImageData(new Uint8ClampedArray(px.buffer as ArrayBuffer), w, h), 0, 0);
	return canvas.convertToBlob({ type: `image/${format}`, quality: quality / 100 });
}

async function flatten(px: Uint8Array) {
	const out = new Uint8Array(px.length);
	const step = 1 << 22;
	for (let s = 0; s < px.length; s += step) {
		const e = Math.min(px.length, s + step);
		for (let i = s; i < e; i += 4) {
			const a = px[i + 3] / 255;
			out[i] = px[i] * a + 255 * (1 - a);
			out[i + 1] = px[i + 1] * a + 255 * (1 - a);
			out[i + 2] = px[i + 2] * a + 255 * (1 - a);
			out[i + 3] = 255;
		}
		await new Promise<void>((r) => setTimeout(r));
	}
	return out;
}

export async function save(
	px: Uint8Array,
	w: number,
	h: number,
	name: string,
	format: Format,
	quality: number,
	sourcePath?: string
): Promise<boolean> {
	const filename = exportName(name, format);
	if (format === 'jpeg') px = await flatten(px);

	if (isTauri()) {
		const { save: saveDialog } = await import('@tauri-apps/plugin-dialog');
		const { invoke } = await import('@tauri-apps/api/core');
		const dir = dirs().save ?? (sourcePath ? folderOf(sourcePath) : undefined);
		const path = await saveDialog({
			defaultPath: dir ? `${dir}${sep(dir)}${filename}` : filename,
			filters: [
				format === 'jpeg'
					? { name: 'JPEG image', extensions: ['jpg', 'jpeg'] }
					: { name: 'PNG image', extensions: ['png'] }
			]
		});
		if (!path) return false;
		rememberDir('save', path);
		await invoke('save_image', px, {
			headers: {
				'x-path': encodeURIComponent(path),
				'x-width': String(w),
				'x-height': String(h),
				'x-format': format,
				'x-quality': String(quality)
			}
		});
		return true;
	}

	const blob = await encodeInBrowser(px, w, h, format, quality);
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
	return true;
}

export async function pickFolder(): Promise<string | null> {
	if (!isTauri()) return null;
	const { open } = await import('@tauri-apps/plugin-dialog');
	const dir = dirs().save;
	const picked = await open({ directory: true, defaultPath: dir });
	if (typeof picked !== 'string') return null;
	try {
		localStorage.setItem(DIRS_KEY, JSON.stringify({ ...dirs(), save: picked }));
	} catch {
		return picked;
	}
	return picked;
}

export async function saveInto(dir: string, px: Uint8Array, w: number, h: number, filename: string, format: Format, quality: number) {
	const { invoke } = await import('@tauri-apps/api/core');
	if (format === 'jpeg') px = await flatten(px);
	await invoke('save_image', px, {
		headers: {
			'x-path': encodeURIComponent(`${dir}${sep(dir)}${filename}`),
			'x-width': String(w),
			'x-height': String(h),
			'x-format': format,
			'x-quality': String(quality)
		}
	});
}
