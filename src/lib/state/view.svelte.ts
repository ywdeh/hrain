import { frame } from '#lib/core/frame.ts';
import { TITLE_H, dpr } from '#lib/core/geometry.ts';
import { editor } from './editor.svelte.ts';
import type { Doc } from './doc.svelte.ts';

type LockMode = 'follow' | 'placing' | 'locked';

class View {
	zoom = $state<'fit' | number>('fit');
	cropping = $state(false);
	loupeZoom = $state(2);
	lockMode = $state<LockMode>('follow');
	panning = $state(false);
	box = $state({ left: 0, top: 0, width: 0, height: 0 });
	cx = 0;
	cy = 0;
	lx = 0;
	ly = 0;
	pointerX = -1;
	spaceDown = false;

	readonly zoomLabel = $derived(this.zoom === 'fit' ? 'Fit' : `${Math.round(this.zoom * 100)}%`);

	load(d: Doc) {
		this.zoom = d.view.zoom;
		this.cx = d.view.cx;
		this.cy = d.view.cy;
		this.lx = d.view.lx;
		this.ly = d.view.ly;
	}

	save(d: Doc | null) {
		if (!d) return;
		d.view = { zoom: this.zoom, cx: this.cx, cy: this.cy, lx: this.lx, ly: this.ly };
	}

	safeRect() {
		const gap = 24;
		return { l: gap, t: TITLE_H + gap, r: window.innerWidth - gap, b: window.innerHeight - gap };
	}

	region() {
		const d = editor.doc;
		if (!d) return { x: 0, y: 0, w: 1, h: 1 };
		const c = this.cropping ? [0, 0, 1, 1] : editor.stack.crop;
		return { x: c[0] * d.width, y: c[1] * d.height, w: c[2] * d.width, h: c[3] * d.height };
	}

	fitZoom() {
		if (!editor.doc) return 1;
		const s = this.safeRect();
		const r = this.region();
		return Math.min((s.r - s.l) / r.w, (s.b - s.t) / r.h) * dpr();
	}

	current() {
		return this.zoom === 'fit' ? this.fitZoom() : this.zoom;
	}

	syncFit() {
		if (!editor.doc || this.zoom !== 'fit') return;
		const s = this.safeRect();
		const z = this.fitZoom();
		const dx = ((s.l + s.r) / 2 - window.innerWidth / 2) * dpr();
		const dy = ((s.t + s.b) / 2 - window.innerHeight / 2) * dpr();
		const r = this.region();
		this.cx = r.x + r.w / 2 - dx / z;
		this.cy = r.y + r.h / 2 - dy / z;
	}

	clampCenter() {
		if (!editor.doc) return;
		const r = this.region();
		this.cx = Math.min(r.x + r.w, Math.max(r.x, this.cx));
		this.cy = Math.min(r.y + r.h, Math.max(r.y, this.cy));
	}

	toImage(clientX: number, clientY: number) {
		this.syncFit();
		const d = dpr();
		const z = this.current();
		return { x: this.cx + ((clientX - window.innerWidth / 2) * d) / z, y: this.cy + ((clientY - window.innerHeight / 2) * d) / z };
	}

	inRegion(p: { x: number; y: number }) {
		const r = this.region();
		return p.x >= r.x && p.y >= r.y && p.x <= r.x + r.w && p.y <= r.y + r.h;
	}

	zoomAt(next: number, clientX: number, clientY: number) {
		if (!editor.doc) return;
		next = Math.min(32, Math.max(Math.min(this.fitZoom(), 1), next));
		const before = this.toImage(clientX, clientY);
		this.zoom = next;
		const after = this.toImage(clientX, clientY);
		this.cx += before.x - after.x;
		this.cy += before.y - after.y;
		this.clampCenter();
		frame.schedule();
	}

	zoomBy(f: number) {
		this.zoomAt(this.current() * f, window.innerWidth / 2, window.innerHeight / 2);
	}

	zoomTo(z: 'fit' | number) {
		if (z !== 'fit') {
			this.syncFit();
			this.clampCenter();
		}
		this.zoom = z;
		frame.schedule();
	}

	panBy(dx: number, dy: number) {
		const z = this.current();
		this.cx -= (dx * dpr()) / z;
		this.cy -= (dy * dpr()) / z;
		this.clampCenter();
	}

	wheel(e: WheelEvent) {
		const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
		this.zoomAt(this.current() * Math.pow(1.0018, -delta), e.clientX, e.clientY);
	}

	toggleLock() {
		this.lockMode = this.lockMode === 'follow' ? 'placing' : 'follow';
	}
}

export const view = new View();
