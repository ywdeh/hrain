export const TITLE_H = 42;
export const EDGE = 20;
export const GAP = 10;

export const dpr = () => window.devicePixelRatio || 1;

export interface Rect {
	left: number;
	top: number;
	width: number;
	height: number;
}

export const css = (r: Record<string, number | null>) =>
	Object.entries(r)
		.filter(([, v]) => v !== null)
		.map(([k, v]) => `${k}: ${v}px`)
		.join('; ');

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function sameRect(a: Rect, b: Rect, eps = 0.25) {
	return Math.abs(a.left - b.left) <= eps && Math.abs(a.top - b.top) <= eps && Math.abs(a.width - b.width) <= eps && Math.abs(a.height - b.height) <= eps;
}
