import { animateFor, frame } from '#lib/core/frame.ts';
import { dpr, sameRect } from '#lib/core/geometry.ts';
import { fresh, applyLook, toRender, type Stack } from '#lib/grain/params.ts';
import type { Glass, GrainRenderer, View } from '#lib/grain/renderer.ts';
import { editor } from '#lib/state/editor.svelte.ts';
import { engine } from '#lib/state/engine.svelte.ts';
import { LENS_IN, LENS_OUT, layout } from '#lib/state/layout.svelte.ts';
import { mix } from '#lib/state/mixer.svelte.ts';
import { prefs } from '#lib/state/prefs.svelte.ts';
import { presets } from '#lib/state/presets.svelte.ts';
import { ui } from '#lib/state/ui.svelte.ts';
import { view } from '#lib/state/view.svelte.ts';
import { drawHistogram } from './histogram.ts';

const HIST_EVERY = 150;

class Compositor {
	canvas: HTMLCanvasElement | null = null;
	guidesEl = $state.raw<HTMLElement | null>(null);
	lockEl = $state.raw<HTMLElement | null>(null);
	private needProcess = false;
	private needDraw = false;
	private raf = 0;
	private drawnKey = '';
	private needHist = false;
	private histAt = 0;
	private histLater = 0;

	constructor() {
		frame.schedule = (p) => this.schedule(p);
	}

	schedule(process = false) {
		this.needProcess ||= process;
		this.needDraw = true;
		if (!this.raf) this.raf = requestAnimationFrame(() => this.render());
	}

	renderNow() {
		if (this.raf) cancelAnimationFrame(this.raf);
		this.raf = 0;
		this.needDraw = true;
		this.render();
	}

	histogramDirty() {
		this.needHist = true;
	}

	effectiveLayers() {
		let list = ($state.snapshot(editor.stack) as Stack).layers;
		const lp = presets.lookPreview;
		const picked = editor.picked;
		if (lp) {
			list = list.map((l) => {
				if (!picked.includes(l.id)) return l;
				const p = fresh();
				applyLook(p, lp);
				return { ...l, params: { ...p, seed: l.params.seed } };
			});
		}
		const bp = presets.blendPreview;
		if (bp) list = list.map((l) => (l.id === bp.id || (picked.includes(bp.id) && picked.includes(l.id)) ? { ...l, mode: bp.v } : l));
		return toRender(list);
	}

	watch() {
		return $effect.root(() => {
			$effect(() => {
				void presets.blendPreview, presets.lookPreview;
				this.schedule(true);
			});
			$effect(() => {
				void mix.hover, mix.picking, mix.under;
				this.schedule();
			});
			$effect(() => {
				void prefs.showHisto, layout.histCanvas;
				this.needHist = true;
				this.schedule();
			});
			$effect(() => {
				void prefs.clipWarn, ui.monoView, ui.splitView, ui.splitAt, view.cropping, prefs.guides, this.guidesEl;
				this.schedule();
			});
			$effect(() => {
				void layout.bodyH, prefs.collapsed, prefs.layersCollapsed;
				animateFor(180);
			});
			$effect(() => {
				void layout.loupeDragging, view.zoom, view.loupeZoom, ui.comparing, prefs.showLoupe, editor.tab, prefs.collapsed, layout.lensEl;
				void layout.inspH, JSON.stringify(layout.places), prefs.layersCollapsed, layout.loupeIn, layout.dockSize.w, layout.dockSize.h, layout.bodyH, view.cropping;
				this.schedule();
			});
		});
	}

	private placeGuides() {
		const g = this.guidesEl;
		if (!g || !editor.doc) return;
		const z = view.current() / dpr();
		const r = view.region();
		g.style.transform = `translate(${window.innerWidth / 2 - (view.cx - r.x) * z}px, ${window.innerHeight / 2 - (view.cy - r.y) * z}px)`;
		g.style.width = `${r.w * z}px`;
		g.style.height = `${r.h * z}px`;
	}

	private placeLock() {
		const m = this.lockEl;
		const lens = layout.lensEl;
		if (!m || !lens || !editor.doc) return;
		const z = view.current() / dpr();
		const w = Math.max(10, (lens.clientWidth * z) / view.loupeZoom);
		const h = Math.max(10, (lens.clientHeight * z) / view.loupeZoom);
		const x = window.innerWidth / 2 + (view.lx - view.cx) * z - w / 2;
		const y = window.innerHeight / 2 + (view.ly - view.cy) * z - h / 2;
		m.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
		m.style.width = `${Math.round(w)}px`;
		m.style.height = `${Math.round(h)}px`;
	}

	private imageBox(d: number) {
		const doc = editor.doc!;
		const z = view.current() / d;
		return { left: window.innerWidth / 2 - view.cx * z, top: window.innerHeight / 2 - view.cy * z, width: doc.width * z, height: doc.height * z };
	}

	private collectGlass(d: number) {
		const glass: Glass[] = [];
		let animating = false;
		for (const el of document.querySelectorAll<HTMLElement>('[data-glass]')) {
			const r = el.getBoundingClientRect();
			if (r.width < 1 || r.height < 1) continue;
			let a = 1;
			let radius = 0;
			for (let n: HTMLElement | null = el; n && a > 0.01; n = n.parentElement) {
				const cs = getComputedStyle(n);
				if (n === el) radius = parseFloat(cs.borderTopLeftRadius) || 0;
				a *= cs.visibility === 'hidden' && n === el ? 0 : parseFloat(cs.opacity);
				if (!animating && n.getAnimations().some((x) => x.playState === 'running')) animating = true;
			}
			if (a <= 0.01) continue;
			glass.push({ x: r.left * d, y: r.top * d, w: r.width * d, h: r.height * d, r: radius * d, a });
		}
		return { glass, animating };
	}

	private render() {
		this.raf = 0;
		const renderer = engine.renderer as GrainRenderer | null;
		const canvas = this.canvas;
		if (!renderer || !canvas) return;
		const d = dpr();
		const cw = Math.round(window.innerWidth * d);
		const ch = Math.round(window.innerHeight * d);
		if (canvas.width !== cw || canvas.height !== ch) {
			canvas.width = cw;
			canvas.height = ch;
			this.needDraw = true;
		}
		const doc = editor.doc;
		if (!doc) {
			renderer.draw([]);
			this.drawnKey = '';
			return;
		}
		renderer.crop = view.cropping ? null : [...editor.stack.crop];
		if (this.needProcess) {
			renderer.begin(this.effectiveLayers(), editor.stack.crop);
			this.needProcess = false;
		}
		renderer.work();
		if (engine.rendering !== renderer.busy) engine.rendering = renderer.busy;
		if (!this.needDraw) return;
		this.needDraw = false;
		const histCanvas = layout.histCanvas;
		if (this.needHist && prefs.showHisto && histCanvas) {
			const now = performance.now();
			if (now - this.histAt >= HIST_EVERY) {
				this.needHist = false;
				this.histAt = now;
				const bins = renderer.histogram();
				if (bins) drawHistogram(histCanvas, bins);
			} else if (!this.histLater) this.histLater = window.setTimeout(() => ((this.histLater = 0), this.schedule()), HIST_EVERY - (now - this.histAt));
		}
		view.syncFit();
		this.placeGuides();
		this.placeLock();
		if (view.cropping || ui.splitView) {
			const next = this.imageBox(d);
			if (!sameRect(next, view.box)) view.box = next;
		}
		const views: View[] = [{ x: 0, y: 0, w: cw, h: ch, zoom: view.current(), cx: view.cx, cy: view.cy }];
		const { glass, animating } = this.collectGlass(d);
		if (animating) this.schedule();
		layout.placeWindows();
		const lensEl = layout.lensEl;
		const fig = prefs.showLoupe && lensEl ? (layout.loupeIn ? lensEl : lensEl.closest('figure')) : null;
		const lensBox = fig ? fig.getBoundingClientRect() : null;
		let lensClip: DOMRect | null = null;
		let lens: { c: HTMLCanvasElement | null; x: number; y: number; w: number; h: number } | null = null;
		if (lensBox && layout.loupeIn && fig) {
			let c = lensBox;
			for (const n of [fig.closest('.inspector'), layout.dockEl]) {
				if (!n) continue;
				const r = n.getBoundingClientRect();
				const l = Math.max(c.left, r.left);
				const t = Math.max(c.top, r.top);
				c = new DOMRect(l, t, Math.max(0, Math.min(c.right, r.right) - l), Math.max(0, Math.min(c.bottom, r.bottom) - t));
			}
			if (c.width < lensBox.width - 0.5 || c.height < lensBox.height - 0.5) lensClip = c;
		}
		if (prefs.showLoupe && lensEl) {
			const l = lensEl.getBoundingClientRect();
			const round: [number, number] = layout.loupeIn ? [LENS_IN * d, LENS_IN * d] : [LENS_OUT * d, 0];
			const clip: [number, number, number, number] | undefined = lensClip ? [lensClip.left * d, lensClip.top * d, lensClip.width * d, lensClip.height * d] : undefined;
			if (l.width > 0) {
				views.push({ x: l.left * d, y: l.top * d, w: l.width * d, h: l.height * d, zoom: view.loupeZoom, cx: view.lx, cy: view.ly, round, clip });
				lens = { c: lensEl.querySelector('canvas'), x: Math.round(l.left * d), y: Math.round(l.top * d), w: Math.round(l.width * d), h: Math.round(l.height * d) };
				if (lens.c && (lens.c.width !== lens.w || lens.c.height !== lens.h)) {
					lens.c.width = lens.w;
					lens.c.height = lens.h;
					this.drawnKey = '';
				}
			}
		}
		const comparing = ui.comparing;
		const look = {
			clip: prefs.clipWarn && !comparing,
			mono: ui.monoView,
			split: ui.splitView && !view.cropping && !comparing ? ui.splitAt : null,
			band: comparing ? null : mix.picking ? mix.under : (mix.hover ?? null)
		};
		const key = JSON.stringify([renderer.version, cw, ch, renderer.crop, comparing, views, glass, look]);
		if (key === this.drawnKey) return;
		this.drawnKey = key;
		renderer.draw(views, comparing, glass, look);
		const copy = lens?.c?.getContext('2d');
		if (lens && copy) {
			copy.clearRect(0, 0, lens.w, lens.h);
			copy.drawImage(canvas, lens.x, lens.y, lens.w, lens.h, 0, 0, lens.w, lens.h);
		}
	}
}

export const compositor = new Compositor();
