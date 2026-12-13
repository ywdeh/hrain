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

export async function pickPaths(): Promise<string[]> {
	const { open } = await import('@tauri-apps/plugin-dialog');
	const picked = await open({
		multiple: true,
		directory: false,
		filters: [{ name: 'Images', extensions: IMAGE_EXTENSIONS }]
	});
	if (!picked) return [];
	return Array.isArray(picked) ? picked : [picked];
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

export async function save(
	px: Uint8Array,
	w: number,
	h: number,
	name: string,
	format: Format,
	quality: number
): Promise<boolean> {
	const filename = exportName(name, format);

	if (isTauri()) {
		const { save: saveDialog } = await import('@tauri-apps/plugin-dialog');
		const { invoke } = await import('@tauri-apps/api/core');
		const path = await saveDialog({
			defaultPath: filename,
			filters: [
				format === 'jpeg'
					? { name: 'JPEG image', extensions: ['jpg', 'jpeg'] }
					: { name: 'PNG image', extensions: ['png'] }
			]
		});
		if (!path) return false;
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
