export interface Toast {
	id: number;
	text: string;
	kind: 'info' | 'error';
	action?: { label: string; run: () => void };
}

export const toasts = $state<Toast[]>([]);
let next = 0;
const timers = new Map<number, { left: number; at: number; t: number }>();
const MAX = 3;

export function dismiss(id: number) {
	const tm = timers.get(id);
	if (tm) clearTimeout(tm.t);
	timers.delete(id);
	const i = toasts.findIndex((t) => t.id === id);
	if (i >= 0) toasts.splice(i, 1);
}

function arm(id: number, ms: number) {
	timers.set(id, { left: ms, at: Date.now(), t: window.setTimeout(() => dismiss(id), ms) });
}

export function hold(id: number, on: boolean) {
	const tm = timers.get(id);
	if (!tm) return;
	if (on) {
		clearTimeout(tm.t);
		tm.left = Math.max(800, tm.left - (Date.now() - tm.at));
	} else arm(id, tm.left);
}

export function toast(text: string, kind: Toast['kind'] = 'info', ms = kind === 'error' ? 6000 : 2400, action?: Toast['action']) {
	const clean = text.trim().replace(/\.$/, '');
	for (const t of toasts.filter((t) => t.text === clean || (action && t.action))) dismiss(t.id);
	const id = ++next;
	toasts.unshift({ id, text: clean, kind, action });
	while (toasts.length > MAX) dismiss(toasts[toasts.length - 1].id);
	arm(id, ms);
}

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function motion(ms: number) {
	return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms;
}
