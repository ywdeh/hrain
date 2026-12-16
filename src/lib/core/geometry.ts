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

export function squircle(w: number, h: number, r: number, cut?: number[]) {
	const pts: string[] = [];
	const corner = (cx: number, cy: number, sx: number, sy: number, from: number) => {
		for (let i = 0; i <= 12; i++) {
			const t = ((from + i / 12) * Math.PI) / 2;
			const c = Math.cos(t);
			const s = Math.sin(t);
			const x = Math.sign(c) * Math.sqrt(Math.abs(c));
			const y = Math.sign(s) * Math.sqrt(Math.abs(s));
			pts.push(`${(cx + sx * Math.abs(x) * r).toFixed(2)} ${(cy + sy * Math.abs(y) * r).toFixed(2)}`);
		}
	};
	corner(w - r, r, 1, -1, 0);
	corner(r, r, -1, -1, 1);
	corner(r, h - r, -1, 1, 2);
	corner(w - r, h - r, 1, 1, 3);
	const clip = cut ? `<clipPath id='c'><rect x='${cut[0]}' y='${cut[1]}' width='${cut[2]}' height='${cut[3]}'/></clipPath>` : '';
	const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${clip}<path${cut ? " clip-path='url(#c)'" : ''} d='M${pts.join('L')}Z'/></svg>`;
	return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
