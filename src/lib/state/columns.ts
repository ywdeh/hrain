import { TITLE_H, EDGE, GAP } from '#lib/core/geometry.ts';

export type Side = 'left' | 'right';
export type Win = 'dock' | 'layers';
export type Slot = 'top' | 'bottom' | 'full';
export interface Place {
	side: Side;
	slot: Slot;
	order: number;
}
export type Places = Record<Win, Place>;
export interface Box {
	side: Side;
	top: number;
	h: number;
	pinned: boolean;
	fill: boolean;
	follow: boolean;
}

export const WINS: Win[] = ['dock', 'layers'];
export const PIN_W = 96;
export const PANEL_W = 348;

export const defaultPlaces = (): Places => ({
	dock: { side: 'left', slot: 'top', order: 0 },
	layers: { side: 'left', slot: 'top', order: 1 }
});

export function validPlaces(p: unknown): p is Places {
	const ok = (x: Place) => !!x && ['left', 'right'].includes(x.side) && ['top', 'bottom', 'full'].includes(x.slot) && typeof x.order === 'number';
	const v = p as Places;
	return !!v && ok(v.dock) && ok(v.layers);
}

export const isPinned = (pl: Places, side: Side) => WINS.some((w) => pl[w].side === side && pl[w].slot === 'full');

export function fillerOf(pl: Places, side: Side, folded: Record<Win, boolean>): Win | undefined {
	const all = WINS.filter((w) => pl[w].side === side && pl[w].slot === 'full');
	const open = all.filter((w) => !folded[w]);
	if (!open.length) return [...all].sort((a, b) => pl[a].order - pl[b].order).pop();
	return open.includes('dock') ? 'dock' : open[0];
}

export function columns(pl: Places, heights: Record<Win, number>, folded: Record<Win, boolean>, viewH: number): Record<Win, Box> {
	const out = {} as Record<Win, Box>;
	for (const side of ['left', 'right'] as Side[]) {
		const wins = WINS.filter((w) => pl[w].side === side).sort((a, b) => pl[a].order - pl[b].order);
		if (!wins.length) continue;
		if (isPinned(pl, side)) {
			const filler = fillerOf(pl, side, folded);
			const rest = wins.reduce((s, w) => s + (w === filler ? 0 : heights[w]), 0);
			let y = TITLE_H;
			wins.forEach((w, i) => {
				const h = w === filler ? Math.max(0, viewH - TITLE_H - rest) : heights[w];
				out[w] = { side, top: y, h, pinned: true, fill: w === filler, follow: i > 0 };
				y += h;
			});
			continue;
		}
		let y = TITLE_H + EDGE;
		for (const w of wins.filter((w) => pl[w].slot === 'top')) {
			out[w] = { side, top: y, h: heights[w], pinned: false, fill: false, follow: false };
			y += heights[w] + GAP;
		}
		let yb = viewH - EDGE;
		for (const w of wins.filter((w) => pl[w].slot === 'bottom').reverse()) {
			yb -= heights[w];
			out[w] = { side, top: yb, h: heights[w], pinned: false, fill: false, follow: false };
			yb -= GAP;
		}
	}
	return out;
}

export function pickPlace(places: Places, w: Win, cx: number, cy: number, viewW: number, viewH: number, other: DOMRect | null): Places {
	const o: Win = w === 'dock' ? 'layers' : 'dock';
	const side: Side = cx > viewW / 2 ? 'right' : 'left';
	const edge = side === 'left' ? cx < PIN_W : cx > viewW - PIN_W;
	const op = places[o];
	const next: Places = { dock: { ...places.dock }, layers: { ...places.layers } };
	let slot: Slot = edge ? 'full' : cy > (viewH + TITLE_H) / 2 ? 'bottom' : 'top';
	let order = 2;
	if (op.side === side && other) {
		const before = cy < other.top + other.height / 2;
		const inside = cy >= other.top && cy <= other.bottom && cx >= other.left && cx <= other.right;
		if (inside && (!edge || op.slot === 'full')) slot = op.slot;
		order = before ? op.order - 1 : op.order + 1;
	}
	next[w] = { side, slot, order };
	[...WINS].sort((a, b) => next[a].order - next[b].order).forEach((x, i) => (next[x].order = i));
	return next;
}

export function dropLabel(to: Places, w: Win) {
	const o: Win = w === 'dock' ? 'layers' : 'dock';
	const a = to[w];
	const b = to[o];
	const name = o === 'dock' ? 'settings' : 'layers';
	if (a.side === b.side && a.slot === b.slot) return a.order < b.order ? `above ${name}` : `below ${name}`;
	if (a.slot === 'full') return `pin to the ${a.side}`;
	return `${a.slot} ${a.side}`;
}

export function ghostStyle(b: Box | undefined, css: (r: Record<string, number | null>) => string) {
	if (!b) return '';
	return css({ top: Math.round(b.top), [b.side]: b.pinned ? 0 : EDGE, width: PANEL_W, height: Math.round(b.h) }) + (b.pinned ? '; border-radius: 0' : '');
}
