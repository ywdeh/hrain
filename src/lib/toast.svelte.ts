export interface Toast {
	id: number;
	text: string;
	kind: 'info' | 'error';
	key?: string;
}

export const toasts = $state<Toast[]>([]);
let next = 0;

export function toast(text: string, kind: Toast['kind'] = 'info', ms = kind === 'error' ? 6000 : 2600, key?: string) {
	const id = ++next;
	toasts.push({ id, text: text.trim().replace(/\.$/, ''), kind, key });
	setTimeout(() => {
		const i = toasts.findIndex((t) => t.id === id);
		if (i >= 0) toasts.splice(i, 1);
	}, ms);
}

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function motion(ms: number) {
	return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms;
}
