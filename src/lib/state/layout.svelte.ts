import { tick } from 'svelte';
import { drag } from '#lib/core/drag.ts';
import { animateFrames, frame } from '#lib/core/frame.ts';
import { EDGE, GAP, TITLE_H, css } from '#lib/core/geometry.ts';
import { motion } from '#lib/toast.svelte.ts';
import { columns, defaultPlaces, dropLabel, fillerOf, ghostStyle, isPinned, pickPlace, validPlaces, WINS, type Box, type Places, type Win } from './columns.ts';
import { prefs } from './prefs.svelte.ts';

const KEY = 'hrain.layout.v2';
const FOOT_H = 62;
export const OUT_W = 280;
export const LENS_IN = 12;
export const LENS_OUT = 16;

export interface Anchor {
	ax: 'l' | 'r';
	dx: number;
	ay: 't' | 'b';
	dy: number;
}

const samePlaces = (a: Places, b: Places) => JSON.stringify(a) === JSON.stringify(b);

class Layout {
	places = $state<Places>(defaultPlaces());
	viewW = $state(1440);
	viewH = $state(900);
	glide = $state(false);
	moving = $state<{ win: Win; to: Places } | null>(null);
	dragXY = $state({ x: 0, y: 0 });

	dockEl = $state<HTMLElement>();
	layerEl = $state<HTMLElement>();
	outEl = $state<HTMLElement>();
	lensEls = $state<(HTMLDivElement | undefined)[]>([]);
	histCanvases = $state<(HTMLCanvasElement | undefined)[]>([]);

	loupeIn = $state(true);
	loupeAt = $state<Anchor>({ ax: 'r', dx: EDGE, ay: 'b', dy: EDGE });
	loupeDragging = $state(false);
	loupeDrop = $state<DOMRect | null>(null);

	headH = $state(0);
	layersH = $state(0);
	layersNat = $state(0);
	inspH = $state(0);
	outH = $state(0);
	panelH = $state<Record<string, number>>({});
	dockSize = $state({ w: 0, h: 0 });
	tab = $state('grain');

	private glideTimer = 0;
	private holes = new WeakMap<HTMLElement, string>();

	readonly folded = $derived({ dock: prefs.collapsed, layers: prefs.layersCollapsed });
	readonly sameSide = $derived(this.places.dock.side === this.places.layers.side);
	readonly dockPinned = $derived(isPinned(this.places, this.places.dock.side));
	readonly layersFill = $derived(fillerOf(this.places, this.places.layers.side, this.folded) === 'layers');
	readonly dockFill = $derived(fillerOf(this.places, this.places.dock.side, this.folded) === 'dock');
	readonly below = $derived(this.sameSide && this.layersNat ? this.layersNat + (this.dockPinned ? 0 : GAP) : 0);
	readonly bodyH = $derived(this.panelH[this.tab] ?? 0);
	readonly inspSpace = $derived(this.viewH - TITLE_H - EDGE * 2 - (this.headH + this.bodyH + FOOT_H + 2) - this.below);
	readonly histoInDock = $derived(prefs.showHisto && (!prefs.showLoupe || this.inspSpace - 154 >= 110));
	readonly lensH = $derived(Math.max(70, Math.min(200, this.inspSpace - 60 - (this.histoInDock ? 94 : 0))));
	readonly dockNat = $derived(
		Math.min((prefs.collapsed ? this.headH + 2 : this.headH + this.bodyH + FOOT_H + 2) + this.inspH, this.viewH - TITLE_H - EDGE * 2 - this.below)
	);
	readonly shape = $derived(columns(this.places, { dock: this.dockNat, layers: this.layersNat }, this.folded, this.viewH));
	readonly ghosts = $derived.by(() => {
		const m = this.moving;
		if (!m) return [];
		const next = columns(m.to, { dock: this.dockNat, layers: this.layersNat }, this.folded, this.viewH);
		return WINS.filter((w) => w === m.win || JSON.stringify(next[w]) !== JSON.stringify(this.shape[w])).map((w) => ({ style: ghostStyle(next[w], css), lead: w === m.win }));
	});
	readonly dragLabel = $derived(this.moving ? dropLabel(this.moving.to, this.moving.win) : '');
	readonly lensEl = $derived(this.lensEls[this.loupeIn ? 1 : 0]);
	readonly histCanvas = $derived(this.histCanvases[this.loupeIn ? 1 : 0]);
	readonly outPos = $derived.by(() => {
		const a = this.loupeAt;
		const x = a.ax === 'l' ? a.dx : this.viewW - a.dx - OUT_W;
		const y = a.ay === 't' ? TITLE_H + a.dy : this.viewH - a.dy - this.outH;
		return {
			x: Math.round(Math.max(8, Math.min(this.viewW - OUT_W - 8, x))),
			y: Math.round(Math.max(TITLE_H + 8, Math.min(this.viewH - this.outH - 8, y)))
		};
	});

	measure() {
		this.viewW = window.innerWidth;
		this.viewH = window.innerHeight;
	}

	save() {
		try {
			localStorage.setItem(KEY, JSON.stringify({ places: this.places, loupeIn: this.loupeIn, loupeAt: this.loupeAt }));
		} catch {
			return;
		}
	}

	load() {
		try {
			const l = JSON.parse(localStorage.getItem(KEY) ?? '{}');
			if (validPlaces(l.places)) this.places = l.places;
			if (typeof l.loupeIn === 'boolean') this.loupeIn = l.loupeIn;
			const a = l.loupeAt;
			if (a && ['l', 'r'].includes(a.ax) && ['t', 'b'].includes(a.ay) && typeof a.dx === 'number' && typeof a.dy === 'number') this.loupeAt = a;
		} catch {
			return;
		}
	}

	watch() {
		return $effect.root(() => {
			$effect(() => {
				if (!(this.loupeIn && !prefs.collapsed && (prefs.showLoupe || this.histoInDock))) this.inspH = 0;
			});
		});
	}

	private glideFor() {
		this.glide = true;
		clearTimeout(this.glideTimer);
		this.glideTimer = window.setTimeout(() => (this.glide = false), motion(160) + 60);
	}

	foldDock() {
		this.glideFor();
		prefs.collapsed = !prefs.collapsed;
	}

	foldLayers() {
		this.glideFor();
		prefs.layersCollapsed = !prefs.layersCollapsed;
	}

	anchorAt(x: number, y: number, h: number): Anchor {
		const ax = x + OUT_W / 2 > this.viewW / 2 ? 'r' : 'l';
		const ay = y + h / 2 > (this.viewH + TITLE_H) / 2 ? 'b' : 't';
		return { ax, dx: ax === 'l' ? x : this.viewW - x - OUT_W, ay, dy: ay === 't' ? y - TITLE_H : this.viewH - y - h };
	}

	private overDock(cx: number, cy: number) {
		if (!this.dockEl) return null;
		const r = this.dockEl.getBoundingClientRect();
		return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom ? r : null;
	}

	placeWindows() {
		const { dockEl, layerEl } = this;
		if (!dockEl || !layerEl) return;
		if (this.viewH !== window.innerHeight) this.viewH = window.innerHeight;
		if (this.viewW !== window.innerWidth) this.viewW = window.innerWidth;
		const els: Record<Win, HTMLElement> = { dock: dockEl, layers: layerEl };
		const inner = layerEl.firstElementChild as HTMLElement | null;
		if (inner && !this.layersFill) {
			const body = inner.querySelector<HTMLElement>(':scope > .body');
			const lh = inner.offsetHeight - (body?.offsetHeight ?? 0) + (body?.scrollHeight ?? 0) + 2;
			if (lh !== this.layersH) this.layersH = lh;
		}
		const nat = { dock: this.dockNat, layers: this.layersNat };
		const hs = {} as Record<Win, number>;
		for (const w of WINS) hs[w] = isPinned(this.places, this.places[w].side) && nat[w] ? nat[w] : els[w].offsetHeight;
		const boxes = columns(this.places, hs, this.folded, this.viewH);
		for (const w of WINS) {
			const el = els[w];
			const b: Box | undefined = boxes[w];
			if (!b) continue;
			const top = `${Math.round(b.top)}px`;
			if (el.style.top !== top) el.style.top = top;
			const height = b.pinned ? `${Math.round(b.h)}px` : '';
			if (el.style.height !== height) el.style.height = height;
		}
		const other = this.sameSide ? (this.layersFill ? this.layersNat : layerEl.offsetHeight) + (boxes.dock?.pinned ? 0 : GAP) : 0;
		const cap = boxes.dock?.fill ? '' : `${Math.max(120, this.viewH - TITLE_H - (boxes.dock?.pinned ? 0 : EDGE * 2) - other)}px`;
		if (dockEl.style.maxHeight !== cap) dockEl.style.maxHeight = cap;
	}

	punchHoles(lens: DOMRect | null, lensClip: DOMRect | null, squircle: (w: number, h: number, r: number, cut?: number[]) => string) {
		for (const el of [this.dockEl, this.layerEl]) {
			if (!el) continue;
			const er = el.getBoundingClientRect();
			const hit = lens && lens.width > 0 && lens.right > er.left && lens.left < er.right && lens.bottom > er.top && lens.top < er.bottom;
			const hole = hit && !(this.loupeIn && el.querySelector('[role=menu]')) ? lens : null;
			const vals: Record<string, string> = {
				'--hx': hole ? `${hole.left - er.left}px` : '0px',
				'--hy': hole ? `${hole.top - er.top}px` : '0px',
				'--hw': hole ? `${hole.width}px` : '0px',
				'--hh': hole ? `${hole.height}px` : '0px'
			};
			for (const k in vals) if (el.style.getPropertyValue(k) !== vals[k]) el.style.setProperty(k, vals[k]);
			const cut = hole && lensClip ? [lensClip.left - hole.left, lensClip.top - hole.top, lensClip.width, lensClip.height].map(Math.round) : undefined;
			const shape = hole ? squircle(Math.round(hole.width), Math.round(hole.height), this.loupeIn ? LENS_IN : LENS_OUT, cut) : '';
			if (shape !== (this.holes.get(el) ?? '')) {
				this.holes.set(el, shape);
				el.style.setProperty('--hole', shape ? `url("${shape}")` : 'linear-gradient(#000, #000)');
			}
		}
	}

	dragWindow(e: PointerEvent, w: Win, ontap?: () => void) {
		const el = w === 'dock' ? this.dockEl : this.layerEl;
		if (!el || e.button !== 0) return;
		e.preventDefault();
		const sx = e.clientX;
		const sy = e.clientY;
		let lx = sx;
		let ly = sy;
		let raf = 0;
		const place = () => {
			raf = 0;
			el.style.transform = `translate3d(${lx - sx}px, ${ly - sy}px, 0)`;
			this.dragXY = { x: lx, y: ly };
			frame.schedule();
		};
		const pick = (x: number, y: number) => {
			const o: Win = w === 'dock' ? 'layers' : 'dock';
			const oel = o === 'dock' ? this.dockEl : this.layerEl;
			return pickPlace(this.places, w, x, y, this.viewW, this.viewH, oel ? oel.getBoundingClientRect() : null);
		};
		const reset = () => {
			if (raf) cancelAnimationFrame(raf);
			raf = 0;
			this.moving = null;
			el.style.transform = '';
			el.classList.remove('moving');
			el.style.transition = '';
		};
		drag(e, {
			onStart: () => {
				el.style.transition = 'none';
				el.classList.add('moving');
			},
			onMove: (ev) => {
				lx = ev.clientX;
				ly = ev.clientY;
				const to = pick(lx, ly);
				if (!this.moving || !samePlaces(this.moving.to, to)) this.moving = { win: w, to };
				if (!raf) raf = requestAnimationFrame(place);
			},
			onCancel: () => {
				reset();
				frame.schedule();
			},
			onEnd: async (ev, moved) => {
				if (!moved) {
					reset();
					ontap?.();
					return;
				}
				const to = pick(ev.clientX, ev.clientY);
				const wins = [this.dockEl, this.layerEl].filter((x): x is HTMLElement => !!x);
				const from = wins.map((x) => x.getBoundingClientRect());
				reset();
				this.places = to;
				await tick();
				this.placeWindows();
				wins.forEach((x, i) => {
					const r = x.getBoundingClientRect();
					const dx = from[i].left - r.left;
					const dy = from[i].top - r.top;
					const dh = from[i].height - r.height;
					if (Math.abs(dx) + Math.abs(dy) + Math.abs(dh) < 1) return;
					x.animate(
						[
							{ transform: `translate3d(${dx}px, ${dy}px, 0)`, height: `${from[i].height}px` },
							{ transform: 'none', height: `${r.height}px` }
						],
						{ duration: motion(240), easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
					);
				});
				this.save();
				animateFrames(motion(220) + 40);
			}
		});
	}

	dragLoupe(e: PointerEvent) {
		if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
		const fig = e.currentTarget as HTMLElement;
		const el = this.loupeIn ? fig : (fig.closest('.inspector') as HTMLElement);
		const sx = e.clientX;
		const sy = e.clientY;
		let lx = sx;
		let ly = sy;
		let raf = 0;
		const place = () => {
			raf = 0;
			el.style.transform = `translate3d(${lx - sx}px, ${ly - sy}px, 0)`;
			frame.schedule();
		};
		const reset = () => {
			if (raf) cancelAnimationFrame(raf);
			raf = 0;
			this.loupeDragging = false;
			this.loupeDrop = null;
		};
		drag(e, {
			threshold: 6,
			onStart: () => (this.loupeDragging = true),
			onMove: (ev) => {
				lx = ev.clientX;
				ly = ev.clientY;
				const r = this.overDock(lx, ly);
				if (r?.top !== this.loupeDrop?.top || r?.left !== this.loupeDrop?.left) this.loupeDrop = r;
				if (!raf) raf = requestAnimationFrame(place);
			},
			onCancel: () => {
				reset();
				el.style.transform = '';
				frame.schedule();
			},
			onEnd: async (ev, moved) => {
				reset();
				const fr = fig.getBoundingClientRect();
				const er = el.getBoundingClientRect();
				el.style.transform = '';
				if (!moved) return;
				if (this.overDock(ev.clientX, ev.clientY)) {
					this.loupeIn = true;
				} else if (!this.loupeIn) {
					this.loupeAt = this.anchorAt(er.left, er.top, er.height);
				} else {
					this.loupeIn = false;
					await tick();
					const off = this.outEl ? (this.outEl.querySelector('figure')?.offsetTop ?? 0) : 0;
					this.loupeAt = this.anchorAt(fr.left, fr.top - off, this.outEl?.offsetHeight ?? fr.height);
				}
				this.save();
				frame.schedule();
				animateFrames(motion(220) + 40);
			}
		});
	}
}

export const layout = new Layout();
