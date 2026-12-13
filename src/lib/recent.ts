export interface Recent {
	path: string;
	name: string;
	thumb: string;
	at: number;
}

const KEY = 'hrain.recent.v1';
const MAX = 8;

export function loadRecent(): Recent[] {
	try {
		const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
		return Array.isArray(list) ? list.filter((r) => r && typeof r.path === 'string' && typeof r.name === 'string') : [];
	} catch {
		return [];
	}
}

export function storeRecent(list: Recent[]) {
	try {
		localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
	} catch {
		return;
	}
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function addRecent(list: Recent[], item: Recent): Recent[] {
	return [item, ...list.filter((r) => !same(r.path, item.path))].slice(0, MAX);
}

export function removeRecent(list: Recent[], path: string): Recent[] {
	return list.filter((r) => !same(r.path, path));
}

export function thumbnail(bitmap: ImageBitmap, size = 240): string {
	const s = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
	const c = document.createElement('canvas');
	c.width = Math.max(1, Math.round(bitmap.width * s));
	c.height = Math.max(1, Math.round(bitmap.height * s));
	const ctx = c.getContext('2d');
	if (!ctx) return '';
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(bitmap, 0, 0, c.width, c.height);
	return c.toDataURL('image/jpeg', 0.72);
}
