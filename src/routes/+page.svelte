<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { GrainRenderer, type View, type Glass } from '#lib/grain/renderer.ts';
	import {
		Sun, Blend as BlendIcon, PaintBucket, Orbit, CircleDotDashed, Lock, LockOpen,
		RectangleHorizontal, RectangleVertical, ChevronLeft, ChevronRight, Undo2, Redo2, GripVertical
	} from '@lucide/svelte';
	import ViewMenu, { GUIDES, type Guides } from '#lib/ui/ViewMenu.svelte';
	import Confirm, { type Action } from '#lib/ui/Confirm.svelte';
	import Toasts from '#lib/ui/Toasts.svelte';
	import { toast, motion } from '#lib/toast.svelte.ts';
	import { slide, fade, fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import {
		DEFAULTS, BUILT_IN, BANDS, fresh, sameLook, sameParams, isEmpty, applyLook, toLook, loadUserPresets, storeUserPresets, freshStack, newLayer,
		buildLayers, stackLook, stackKey, toRender, layerId,
		type GrainParams, type Look, type UserPreset, type Stack, type StackLook, type Layer
	} from '#lib/grain/params.ts';
	import { decode, save, pickFolder, saveInto, exportName, isTauri, pickPaths, readPath, fileName, type Format } from '#lib/io.ts';
	import { prepareWindow, windowReady, systemMenu, isBrowserKey } from '#lib/native.svelte.ts';
	import { loadRecent, storeRecent, addRecent, removeRecent, thumbnail, type Recent } from '#lib/recent.ts';
	import Slider from '#lib/ui/Slider.svelte';
	import Tint from '#lib/ui/Tint.svelte';
	import Tooltip from '#lib/ui/Tooltip.svelte';
	import CropOverlay from '#lib/ui/CropOverlay.svelte';
	import Mixer from '#lib/ui/Mixer.svelte';
	import Presets from '#lib/ui/Presets.svelte';
	import TitleBar from '#lib/ui/TitleBar.svelte';
	import Keys from '#lib/ui/Keys.svelte';
	import { ACTIONS, keys, comboOf, hitKey, needsMod, type Action as KeyAction } from '#lib/keys.svelte.ts';
	import NewCanvas from '#lib/ui/NewCanvas.svelte';
	import Blend, { BLEND_MODES } from '#lib/ui/Blend.svelte';
	import Layers from '#lib/ui/Layers.svelte';
	import Scrub from '#lib/ui/Scrub.svelte';
	import { handleBridge, type BridgeApi } from '#lib/bridge.ts';

	interface Doc {
		id: number;
		name: string;
		path?: string;
		size: number;
		modified: number;
		bitmap: ImageBitmap;
		width: number;
		height: number;
		scaledFrom?: [number, number];
		blank?: boolean;
		stack: Stack;
		selId: number;
		baseline: string;
		past: string[];
		future: string[];
		committed: string;
		zoom: 'fit' | number;
		center: { x: number; y: number };
		loupe: { x: number; y: number };
	}

	let canvas: HTMLCanvasElement;
	let dockEl: HTMLElement;
	let loupeEls = $state<(HTMLDivElement | undefined)[]>([]);
	let fileInput: HTMLInputElement;

	let renderer = $state.raw<GrainRenderer | null>(null);

	let docs = $state.raw<Doc[]>([]);
	let activeId = $state<number | null>(null);
	let nextId = 1;
	const doc = $derived(docs.find((d) => d.id === activeId) ?? null);

	let stack = $state<Stack>(freshStack());
	let selId = $state(0);
	let extraIds = $state<number[]>([]);
	let anchorId = 0;
	const picked = $derived([selId, ...extraIds].filter((id, i, a) => a.indexOf(id) === i && stack.layers.some((l) => l.id === id)));
	const layer = $derived(stack.layers.find((l) => l.id === selId) ?? stack.layers[stack.layers.length - 1]);
	const params = $derived(layer.params);
	const topId = () => stack.layers[stack.layers.length - 1].id;
	function fixSel() {
		if (!stack.layers.some((l) => l.id === selId)) selId = topId();
		if (extraIds.some((id) => !stack.layers.some((l) => l.id === id))) extraIds = extraIds.filter((id) => stack.layers.some((l) => l.id === id));
	}
	fixSel();
	let userPresets = $state<UserPreset[]>([]);
	let recent = $state<Recent[]>([]);

	let error = $state('');
	let loading = $state(0);

	type Tab = 'light' | 'colour' | 'mixer' | 'glow' | 'grain';
	let tab = $state<Tab>('grain');
	let making = $state(false);
	let mixBand = $state(0);
	let mixHover = $state<number | null>(null);
	let mixPicking = $state(false);
	let mixUnder = $state<number | null>(null);
	let sampler: OffscreenCanvasRenderingContext2D | null = null;
	let sampled: ImageBitmap | null = null;
	function bandAt(x: number, y: number): number | null {
		if (!doc) return null;
		if (sampled !== doc.bitmap) {
			const c = new OffscreenCanvas(doc.width, doc.height);
			sampler = c.getContext('2d', { willReadFrequently: true });
			sampler?.drawImage(doc.bitmap, 0, 0);
			sampled = doc.bitmap;
		}
		if (!sampler) return null;
		const [r, g, b] = sampler.getImageData(Math.floor(x), Math.floor(y), 1, 1).data;
		const mx = Math.max(r, g, b);
		const d = mx - Math.min(r, g, b);
		if (d < 8 || d / mx < 0.08) return null;
		let h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
		h *= 60;
		let best = 0;
		let dist = 360;
		BANDS.forEach((band, i) => {
			const dd = Math.min(Math.abs(h - band.hue), 360 - Math.abs(h - band.hue));
			if (dd < dist) {
				dist = dd;
				best = i;
			}
		});
		return best;
	}
	let canvasCount = 0;
	let collapsed = $state(false);
	let layersCollapsed = $state(true);

	let zoom = $state<'fit' | number>('fit');
	let center = { x: 0, y: 0 };
	let loupe = { x: 0, y: 0 };
	let loupeZoom = $state(2);
	let lockMode = $state<'follow' | 'placing' | 'locked'>('follow');
	const toggleLock = () => (lockMode = lockMode === 'follow' ? 'placing' : 'follow');
	let lockMark = $state<HTMLElement>();
	function placeLockMark() {
		if (!lockMark || !loupeEl || !doc) return;
		const z = currentZoom() / dpr();
		const lw = loupeEl.clientWidth;
		const lh = loupeEl.clientHeight;
		const w = Math.max(10, (lw * z) / loupeZoom);
		const h = Math.max(10, (lh * z) / loupeZoom);
		const x = window.innerWidth / 2 + (loupe.x - center.x) * z - w / 2;
		const y = window.innerHeight / 2 + (loupe.y - center.y) * z - h / 2;
		lockMark.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
		lockMark.style.width = `${Math.round(w)}px`;
		lockMark.style.height = `${Math.round(h)}px`;
	}
	let showLoupe = $state(true);
	let comparing = $state(false);
	let dragging = $state(false);
	let dropping = $state(false);

	let format = $state<Format>('jpeg');
	let quality = $state(95);
	let exporting = $state(false);

	let confirm = $state<{ title: string; body: string; actions: Action[] } | null>(null);
	let confirmDone: (() => void) | null = null;
	let quitting = false;

	let showHisto = $state(false);
	let clipWarn = $state(false);
	let monoView = $state(false);
	let splitView = $state(false);
	let splitAt = $state(0.5);
	let splitBox = $state({ left: 0, top: 0, width: 0, height: 0 });
	let guides = $state<Guides>('off');
	let histCanvases = $state<(HTMLCanvasElement | undefined)[]>([]);
	let guidesEl = $state<HTMLDivElement>();
	let needHist = false;
	let histAt = 0;
	const LOAD_FULL = 100;
	let histLater = 0;
	const HIST_EVERY = 150;
	let histVersion = $state(0);
	const PREFS_KEY = 'hrain.prefs.v1';

	let needProcess = false;
	let needDraw = false;
	let frame = 0;

	const TITLE_H = 42;
	const dpr = () => window.devicePixelRatio || 1;

	type Side = 'left' | 'right';
	type Win = 'dock' | 'layers';
	type Slot = 'top' | 'bottom' | 'full';
	type Place = { side: Side; slot: Slot; order: number };
	type Places = Record<Win, Place>;
	type Box = { side: Side; top: number; h: number; pinned: boolean; fill: boolean; follow: boolean };
	const WINS: Win[] = ['dock', 'layers'];
	const LAYOUT_KEY = 'hrain.layout.v2';
	const EDGE = 20;
	const GAP = 10;
	const DOCK_PIN = 96;
	const FOOT_H = 62;
	let places = $state<Places>({ dock: { side: 'left', slot: 'top', order: 0 }, layers: { side: 'left', slot: 'top', order: 1 } });
	const dockSide = $derived(places.dock.side);
	const sameSide = $derived(places.dock.side === places.layers.side);
	const dockShut = $derived(collapsed);
	const layersShut = $derived(layersCollapsed);
	const folded = $derived({ dock: dockShut, layers: layersShut });
	let glide = $state(false);
	let glideTimer = 0;
	function glideFor() {
		glide = true;
		clearTimeout(glideTimer);
		glideTimer = window.setTimeout(() => (glide = false), motion(160) + 60);
	}
	function foldDock() {
		glideFor();
		collapsed = !collapsed;
	}
	function foldLayers() {
		glideFor();
		layersCollapsed = !layersCollapsed;
	}
	const isPinned = (pl: Places, side: Side) => WINS.some((w) => pl[w].side === side && pl[w].slot === 'full');
	function fillerOf(pl: Places, side: Side, f: Record<Win, boolean>): Win | undefined {
		const all = WINS.filter((w) => pl[w].side === side && pl[w].slot === 'full');
		const full = all.filter((w) => !f[w]);
		if (!full.length) return [...all].sort((a, b) => pl[a].order - pl[b].order).pop();
		return full.includes('dock') ? 'dock' : full[0];
	}
	function columns(pl: Places, h: Record<Win, number>, f: Record<Win, boolean>): Record<Win, Box> {
		const out = {} as Record<Win, Box>;
		for (const side of ['left', 'right'] as Side[]) {
			const wins = WINS.filter((w) => pl[w].side === side);
			if (!wins.length) continue;
			if (isPinned(pl, side)) {
				wins.sort((a, b) => pl[a].order - pl[b].order);
				const filler = fillerOf(pl, side, f);
				const rest = wins.reduce((s, w) => s + (w === filler ? 0 : h[w]), 0);
				let y = TITLE_H;
				wins.forEach((w, i) => {
					const hh = w === filler ? Math.max(0, viewH - TITLE_H - rest) : h[w];
					out[w] = { side, top: y, h: hh, pinned: true, fill: w === filler, follow: i > 0 };
					y += hh;
				});
				continue;
			}
			wins.sort((a, b) => pl[a].order - pl[b].order);
			let y = TITLE_H + EDGE;
			for (const w of wins.filter((w) => pl[w].slot === 'top')) {
				out[w] = { side, top: y, h: h[w], pinned: false, fill: false, follow: false };
				y += h[w] + GAP;
			}
			let yb = viewH - EDGE;
			for (const w of wins.filter((w) => pl[w].slot === 'bottom').reverse()) {
				yb -= h[w];
				out[w] = { side, top: yb, h: h[w], pinned: false, fill: false, follow: false };
				yb -= GAP;
			}
		}
		return out;
	}
	let inspH = $state(0);
	let menuOpen = $state(false);
	let editingKeys = $state(false);
	let bodyEl = $state<HTMLElement>();
	let fadeTop = $state(false);
	let fadeBottom = $state(false);
	function updateFade() {
		if (!bodyEl) return;
		const t = bodyEl.scrollTop > 1;
		const b = bodyEl.scrollTop + bodyEl.clientHeight < bodyEl.scrollHeight - 1;
		if (t !== fadeTop) fadeTop = t;
		if (b !== fadeBottom) fadeBottom = b;
	}
	$effect(() => {
		if (!bodyEl) return;
		const ro = new ResizeObserver(updateFade);
		ro.observe(bodyEl);
		const panels = bodyEl.firstElementChild;
		if (panels) ro.observe(panels);
		return () => ro.disconnect();
	});
	let loupeIn = $state(true);
	const loupeEl = $derived(loupeEls[loupeIn ? 1 : 0]);
	const histCanvas = $derived(histCanvases[loupeIn ? 1 : 0]);
	type Anchor = { ax: 'l' | 'r'; dx: number; ay: 't' | 'b'; dy: number };
	const OUT_W = 280;
	let loupeAt = $state<Anchor>({ ax: 'r', dx: EDGE, ay: 'b', dy: EDGE });
	let outH = $state(0);
	let outEl = $state<HTMLElement>();
	let loupeDrop = $state<DOMRect | null>(null);
	let loupeDragging = $state(false);
	const outPos = $derived.by(() => {
		const x = loupeAt.ax === 'l' ? loupeAt.dx : viewW - loupeAt.dx - OUT_W;
		const y = loupeAt.ay === 't' ? TITLE_H + loupeAt.dy : viewH - loupeAt.dy - outH;
		return { x: Math.round(Math.max(8, Math.min(viewW - OUT_W - 8, x))), y: Math.round(Math.max(TITLE_H + 8, Math.min(viewH - outH - 8, y))) };
	});
	function anchorAt(x: number, y: number, h: number): Anchor {
		const ax = x + OUT_W / 2 > viewW / 2 ? 'r' : 'l';
		const ay = y + h / 2 > (viewH + TITLE_H) / 2 ? 'b' : 't';
		return { ax, dx: ax === 'l' ? x : viewW - x - OUT_W, ay, dy: ay === 't' ? y - TITLE_H : viewH - y - h };
	}
	function overDock(cx: number, cy: number) {
		if (!dockEl) return null;
		const r = dockEl.getBoundingClientRect();
		return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom ? r : null;
	}
	function dragLoupe(e: PointerEvent) {
		if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
		const fig = e.currentTarget as HTMLElement;
		const el = loupeIn ? fig : (fig.closest('.inspector') as HTMLElement);
		const sx = e.clientX;
		const sy = e.clientY;
		let moved = false;
		let raf = 0;
		let lx = sx;
		let ly = sy;
		const place = () => {
			raf = 0;
			el.style.transform = `translate3d(${lx - sx}px, ${ly - sy}px, 0)`;
			schedule();
		};
		const move = (ev: PointerEvent) => {
			lx = ev.clientX;
			ly = ev.clientY;
			if (!moved && Math.hypot(lx - sx, ly - sy) < 6) return;
			if (!moved) {
				moved = true;
				loupeDragging = true;
				document.documentElement.classList.add('grabbing');
			}
			const r = overDock(lx, ly);
			if (r?.top !== loupeDrop?.top || r?.left !== loupeDrop?.left) loupeDrop = r;
			if (!raf) raf = requestAnimationFrame(place);
		};
		const esc = (ev: KeyboardEvent) => {
			if (ev.key !== 'Escape') return;
			ev.preventDefault();
			ev.stopPropagation();
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
			window.removeEventListener('keydown', esc, true);
			if (raf) cancelAnimationFrame(raf);
			loupeDragging = false;
			loupeDrop = null;
			el.style.transform = '';
			document.documentElement.classList.remove('grabbing');
			schedule();
		};
		const up = async (ev: PointerEvent) => {
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
			window.removeEventListener('keydown', esc, true);
			if (raf) cancelAnimationFrame(raf);
			loupeDragging = false;
			loupeDrop = null;
			document.documentElement.classList.remove('grabbing');
			const fr = fig.getBoundingClientRect();
			const er = el.getBoundingClientRect();
			el.style.transform = '';
			if (!moved) return;
			if (overDock(ev.clientX, ev.clientY)) {
				loupeIn = true;
			} else if (!loupeIn) {
				loupeAt = anchorAt(er.left, er.top, er.height);
			} else {
				loupeIn = false;
				await tick();
				const off = outEl ? (outEl.querySelector('figure')?.offsetTop ?? 0) : 0;
				loupeAt = anchorAt(fr.left, fr.top - off, outEl?.offsetHeight ?? fr.height);
			}
			storeLayout();
			schedule();
			animateFrames(motion(220) + 40);
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
		window.addEventListener('keydown', esc, true);
	}
	$effect(() => {
		if (!(loupeIn && !dockShut && (showLoupe || histoInDock))) inspH = 0;
	});
	let dockSize = $state({ w: 0, h: 0 });
	let headH = $state(0);
	let layersH = $state(0);
	let layersNat = $state(0);
	let layerEl = $state<HTMLElement>();
	const dockPinned = $derived(isPinned(places, places.dock.side));
	const layersFill = $derived(fillerOf(places, places.layers.side, folded) === 'layers');
	const dockFill = $derived(fillerOf(places, places.dock.side, folded) === 'dock');
	$effect(() => {
		if (!layersFill && layersH) layersNat = layersH;
	});
	const below = $derived(sameSide && layersNat ? layersNat + (dockPinned ? 0 : GAP) : 0);
	let viewH = $state(900);
	let viewW = $state(1440);
	let panelH = $state<Record<string, number>>({});
	const maxPanel = $derived(Math.max(0, ...Object.values(panelH)));
	const bodyH = $derived(panelH[tab] ?? 0);
	const inspSpace = $derived(viewH - TITLE_H - EDGE * 2 - (headH + bodyH + FOOT_H + 2) - below);
	const histoInDock = $derived(showHisto && (!showLoupe || inspSpace - 154 >= 110));
	const lensH = $derived(Math.max(70, Math.min(200, inspSpace - 60 - (histoInDock ? 94 : 0))));
	const dockNat = $derived(Math.min((dockShut ? headH + 2 : headH + bodyH + FOOT_H + 2) + inspH, viewH - TITLE_H - EDGE * 2 - below));
	const shape = $derived(columns(places, { dock: dockNat, layers: layersNat }, folded));
	const reserve = $derived(dockSize);
	let moving = $state<{ win: Win; to: Places } | null>(null);
	let loupeFig = $state<HTMLElement>();

	function safeRect() {
		const W = window.innerWidth;
		const H = window.innerHeight;
		const gap = 24;
		return { l: gap, t: TITLE_H + gap, r: W - gap, b: H - gap };
	}

	const css = (r: Record<string, number | null>) =>
		Object.entries(r)
			.filter(([, v]) => v !== null)
			.map(([k, v]) => `${k}: ${v}px`)
			.join('; ');

	const VERTICAL_W = 348;
	function ghostStyle(b?: Box) {
		if (!b) return '';
		return css({ top: Math.round(b.top), [b.side]: b.pinned ? 0 : EDGE, width: VERTICAL_W, height: Math.round(b.h) }) + (b.pinned ? '; border-radius: 0' : '');
	}
	function dropLabel(to: Places, w: Win) {
		const o: Win = w === 'dock' ? 'layers' : 'dock';
		const a = to[w];
		const b = to[o];
		const name = o === 'dock' ? 'settings' : 'layers';
		if (a.side === b.side && a.slot === b.slot) return a.order < b.order ? `above ${name}` : `below ${name}`;
		if (a.slot === 'full') return `pin to the ${a.side}`;
		return `${a.slot} ${a.side}`;
	}
	let dragXY = $state({ x: 0, y: 0 });
	const dragLabel = $derived(moving ? dropLabel(moving.to, moving.win) : '');
	const ghosts = $derived.by(() => {
		if (!moving) return [];
		const next = columns(moving.to, { dock: dockNat, layers: layersNat }, folded);
		return WINS.filter((w) => w === moving!.win || JSON.stringify(next[w]) !== JSON.stringify(shape[w])).map((w) => ({ style: ghostStyle(next[w]), lead: w === moving!.win }));
	});

	function placeWindows() {
		if (!dockEl || !layerEl) return;
		if (viewH !== window.innerHeight) viewH = window.innerHeight;
		if (viewW !== window.innerWidth) viewW = window.innerWidth;
		const els: Record<Win, HTMLElement> = { dock: dockEl, layers: layerEl };
		const inner = layerEl.firstElementChild as HTMLElement | null;
		if (inner && !layersFill) {
			const body = inner.querySelector<HTMLElement>(':scope > .body');
			const lh = inner.offsetHeight - (body?.offsetHeight ?? 0) + (body?.scrollHeight ?? 0) + 2;
			if (lh !== layersH) layersH = lh;
		}
		const nat = { dock: dockNat, layers: layersNat };
		const hs = {} as Record<Win, number>;
		for (const w of WINS) hs[w] = isPinned(places, places[w].side) && nat[w] ? nat[w] : els[w].offsetHeight;
		const boxes = columns(places, hs, folded);
		for (const w of WINS) {
			const el = els[w];
			const b = boxes[w];
			if (!b) continue;
			const top = `${Math.round(b.top)}px`;
			if (el.style.top !== top) el.style.top = top;
			const height = b.pinned ? `${Math.round(b.h)}px` : '';
			if (el.style.height !== height) el.style.height = height;
		}
		const other = sameSide ? (layersFill ? layersNat : layerEl.offsetHeight) + (boxes.dock?.pinned ? 0 : GAP) : 0;
		const cap = boxes.dock?.fill ? '' : `${Math.max(120, viewH - TITLE_H - (boxes.dock?.pinned ? 0 : EDGE * 2) - other)}px`;
		if (dockEl.style.maxHeight !== cap) dockEl.style.maxHeight = cap;
	}

	function storeLayout() {
		try {
			localStorage.setItem(LAYOUT_KEY, JSON.stringify({ places, loupeIn, loupeAt }));
		} catch {
			return;
		}
	}
	function loadLayout() {
		try {
			const l = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? '{}');
			const ok = (p: Place) => p && ['left', 'right'].includes(p.side) && ['top', 'bottom', 'full'].includes(p.slot) && typeof p.order === 'number';
			if (l.places && ok(l.places.dock) && ok(l.places.layers)) places = l.places;
			if (typeof l.loupeIn === 'boolean') loupeIn = l.loupeIn;
			const a = l.loupeAt;
			if (a && ['l', 'r'].includes(a.ax) && ['t', 'b'].includes(a.ay) && typeof a.dx === 'number' && typeof a.dy === 'number') loupeAt = a;
		} catch {
			return;
		}
	}

	function animateFrames(ms: number) {
		const t0 = performance.now();
		const step = () => {
			schedule();
			if (performance.now() - t0 < ms) requestAnimationFrame(step);
		};
		requestAnimationFrame(step);
	}

	function pickPlace(w: Win, cx: number, cy: number): Places {
		const o: Win = w === 'dock' ? 'layers' : 'dock';
		const side: Side = cx > viewW / 2 ? 'right' : 'left';
		const edge = side === 'left' ? cx < DOCK_PIN : cx > viewW - DOCK_PIN;
		const op = places[o];
		const next: Places = { dock: { ...places.dock }, layers: { ...places.layers } };
		let slot: Slot = edge ? 'full' : cy > (viewH + TITLE_H) / 2 ? 'bottom' : 'top';
		let order = 2;
		const oel = o === 'dock' ? dockEl : layerEl;
		if (op.side === side && oel) {
			const r = oel.getBoundingClientRect();
			const before = cy < r.top + r.height / 2;
			if (cy >= r.top && cy <= r.bottom && cx >= r.left && cx <= r.right && (!edge || op.slot === 'full')) slot = op.slot;
			order = before ? op.order - 1 : op.order + 1;
		}
		next[w] = { side, slot, order };
		[...WINS].sort((a, b) => next[a].order - next[b].order).forEach((x, i) => (next[x].order = i));
		return next;
	}

	function dragWin(e: PointerEvent, w: Win, ontap?: () => void) {
		const el = w === 'dock' ? dockEl : layerEl;
		if (!el || e.button !== 0) return;
		e.preventDefault();
		const sx = e.clientX;
		const sy = e.clientY;
		let moved = false;
		let raf = 0;
		let lx = sx;
		let ly = sy;
		const place = () => {
			raf = 0;
			el.style.transform = `translate3d(${lx - sx}px, ${ly - sy}px, 0)`;
			dragXY = { x: lx, y: ly };
			schedule();
		};
		const move = (ev: PointerEvent) => {
			lx = ev.clientX;
			ly = ev.clientY;
			if (!moved && Math.hypot(lx - sx, ly - sy) < 4) return;
			if (!moved) {
				moved = true;
				el.style.transition = 'none';
				el.classList.add('moving');
				document.documentElement.classList.add('grabbing');
			}
			const to = pickPlace(w, lx, ly);
			if (!moving || JSON.stringify(moving.to) !== JSON.stringify(to)) moving = { win: w, to };
			if (!raf) raf = requestAnimationFrame(place);
		};
		const esc = (ev: KeyboardEvent) => {
			if (ev.key !== 'Escape') return;
			ev.preventDefault();
			ev.stopPropagation();
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
			window.removeEventListener('keydown', esc, true);
			if (raf) cancelAnimationFrame(raf);
			moving = null;
			el.style.transform = '';
			el.classList.remove('moving');
			el.style.transition = '';
			document.documentElement.classList.remove('grabbing');
			schedule();
		};
		const up = async (ev: PointerEvent) => {
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
			window.removeEventListener('keydown', esc, true);
			if (raf) cancelAnimationFrame(raf);
			moving = null;
			document.documentElement.classList.remove('grabbing');
			if (!moved) {
				ontap?.();
				return;
			}
			const to = pickPlace(w, ev.clientX, ev.clientY);
			const wins = [dockEl, layerEl].filter((x): x is HTMLElement => !!x);
			const from = wins.map((x) => x.getBoundingClientRect());
			el.style.transform = '';
			el.classList.remove('moving');
			el.style.transition = '';
			places = to;
			await tick();
			placeWindows();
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
			storeLayout();
			animateFrames(motion(220) + 40);
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
		window.addEventListener('keydown', esc, true);
	}


	let cropping = $state(false);
	let cropDraft = $state<number[]>([0, 0, 1, 1]);
	let cropRatio = $state<number | null>(null);
	let cropRect = $state({ left: 0, top: 0, width: 0, height: 0 });
	const RATIOS: { label: string; r: number[] | 'image' | null }[] = [
		{ label: 'Free', r: null },
		{ label: 'Original', r: 'image' },
		{ label: '1:1', r: [1, 1] },
		{ label: '4:5', r: [5, 4] },
		{ label: '3:2', r: [3, 2] },
		{ label: '16:9', r: [16, 9] }
	];
	let cropArmed = $state(false);
	const isFull = (c: number[]) => c.join() === '0,0,1,1';
	let cropChoice = $state('Free');
	let cropTall = $state(false);
	let ratioW = $state('');
	let ratioH = $state('');
	let ratioBase: number[] | null = null;
	let flipMemo: { from: number[]; to: number[] } | null = null;
	const num = (v: string) => {
		const n = parseFloat(v.replace(',', '.'));
		return Number.isFinite(n) && n > 0 ? n : 0;
	};
	const trim = (n: number) => String(Math.round(n * 100) / 100);
	function sides(label: string, tall: boolean) {
		const o = RATIOS.find((x) => x.label === label);
		if (!o || o.r === null || !doc) return null;
		const [a, b] = o.r === 'image' ? [doc.width, doc.height] : o.r;
		const big = Math.max(a, b);
		const small = Math.min(a, b);
		return tall ? [small, big] : [big, small];
	}
	function fitRatio(r: number, base = cropDraft) {
		if (!doc) return;
		const W = doc.width;
		const H = doc.height;
		const area = base[2] * W * base[3] * H;
		let w = Math.sqrt(area * r);
		let h = w / r;
		const k = Math.min(1, W / w, H / h);
		w *= k;
		h *= k;
		const cx = Math.min(W - w / 2, Math.max(w / 2, (base[0] + base[2] / 2) * W));
		const cy = Math.min(H - h / 2, Math.max(h / 2, (base[1] + base[3] / 2) * H));
		cropDraft = [(cx - w / 2) / W, (cy - h / 2) / H, w / W, h / H];
	}
	function chooseRatio(label: string, tall = cropTall) {
		flipMemo = null;
		cropChoice = label;
		cropTall = tall;
		const s = sides(label, tall);
		if (!s) {
			cropRatio = null;
			ratioW = '';
			ratioH = '';
			cropArmed = !isFull(cropDraft);
			return;
		}
		cropArmed = true;
		if (label === 'Original' && doc) {
			const natural = doc.height > doc.width;
			const big = Math.round((Math.max(doc.width, doc.height) / Math.min(doc.width, doc.height)) * 100) / 100;
			[ratioW, ratioH] = tall ? ['1', trim(big)] : [trim(big), '1'];
			cropRatio = tall === natural ? doc.width / doc.height : doc.height / doc.width;
			if (tall === natural) cropDraft = [0, 0, 1, 1];
			else fitRatio(cropRatio);
			return;
		}
		ratioW = trim(s[0]);
		ratioH = trim(s[1]);
		cropRatio = s[0] / s[1];
		fitRatio(cropRatio);
	}
	function flipCrop() {
		if (cropChoice === 'Original') {
			const from = [...cropDraft];
			chooseRatio('Original', !cropTall);
			flipMemo = { from, to: [...cropDraft] };
			return;
		}
		const memo = flipMemo;
		const from = [...cropDraft];
		if (cropChoice === 'Custom') [ratioW, ratioH] = [ratioH, ratioW];
		else {
			cropTall = !cropTall;
			const s = sides(cropChoice, cropTall);
			if (s) [ratioW, ratioH] = [trim(s[0]), trim(s[1])];
		}
		cropTall = num(ratioH) > num(ratioW);
		cropRatio = num(ratioW) / num(ratioH);
		if (memo && memo.to.join() === from.join()) cropDraft = [...memo.from];
		else fitRatio(cropRatio);
		flipMemo = { from, to: [...cropDraft] };
	}
	function typeRatio() {
		const w = num(ratioW);
		const h = num(ratioH);
		if (!w || !h) return;
		ratioBase ??= [...cropDraft];
		flipMemo = null;
		cropArmed = true;
		cropChoice = 'Custom';
		cropTall = h > w;
		cropRatio = w / h;
		fitRatio(cropRatio, ratioBase);
	}
	function ratioKey(e: KeyboardEvent) {
		if (e.key === 'Enter' || e.key === 'Escape') {
			e.stopPropagation();
			(e.currentTarget as HTMLInputElement).blur();
		}
	}
	function startCrop() {
		if (!doc) return;
		cropDraft = [...stack.crop];
		cropArmed = !isFull(stack.crop);
		cropChoice = 'Free';
		cropRatio = null;
		cropTall = doc.height > doc.width;
		ratioW = '';
		ratioH = '';
		flipMemo = null;
		zoom = 'fit';
		cropping = true;
		schedule();
	}
	function applyCrop() {
		const c = cropDraft.map((v) => Math.round(v * 1e5) / 1e5);
		if (JSON.stringify(c) !== JSON.stringify(stack.crop)) stack.crop = c;
		cropping = false;
		zoom = 'fit';
		schedule();
	}
	function cancelCrop() {
		cropping = false;
		schedule();
	}
	function resetCrop() {
		cropDraft = [0, 0, 1, 1];
		cropArmed = false;
		cropChoice = 'Free';
		cropRatio = null;
		ratioW = '';
		ratioH = '';
		flipMemo = null;
	}
	function region() {
		if (!doc) return { x: 0, y: 0, w: 1, h: 1 };
		const c = cropping ? [0, 0, 1, 1] : stack.crop;
		return { x: c[0] * doc.width, y: c[1] * doc.height, w: c[2] * doc.width, h: c[3] * doc.height };
	}
	function fitZoom() {
		if (!doc) return 1;
		const s = safeRect();
		const r = region();
		return Math.min((s.r - s.l) / r.w, (s.b - s.t) / r.h) * dpr();
	}
	const currentZoom = () => (zoom === 'fit' ? fitZoom() : zoom);

	function syncFit() {
		if (!doc || zoom !== 'fit') return;
		const s = safeRect();
		const z = fitZoom();
		const dx = ((s.l + s.r) / 2 - window.innerWidth / 2) * dpr();
		const dy = ((s.t + s.b) / 2 - window.innerHeight / 2) * dpr();
		const r = region();
		center = { x: r.x + r.w / 2 - dx / z, y: r.y + r.h / 2 - dy / z };
	}

	let lookPreview = $state.raw<Look | null>(null);
	function effectiveLayers() {
		let list = ($state.snapshot(stack) as Stack).layers;
		const lp = lookPreview;
		if (lp) {
			const sel = picked;
			list = list.map((l) => {
				if (!sel.includes(l.id)) return l;
				const p = fresh();
				applyLook(p, lp);
				return { ...l, params: { ...p, seed: l.params.seed } };
			});
		}
		const bp = blendPreview;
		if (bp) list = list.map((l) => (l.id === bp.id || (picked.includes(bp.id) && picked.includes(l.id)) ? { ...l, mode: bp.v } : l));
		return toRender(list);
	}
	let blendPreview = $state<{ id: number; v: number } | null>(null);
	$effect(() => {
		void blendPreview, lookPreview;
		schedule(true);
	});

	function schedule(process = false) {
		needProcess ||= process;
		needDraw = true;
		if (!frame) frame = requestAnimationFrame(render);
	}

	function renderNow() {
		if (frame) cancelAnimationFrame(frame);
		frame = 0;
		needDraw = true;
		render();
	}

	function render() {
		frame = 0;
		if (!renderer) return;
		const d = dpr();
		const cw = Math.round(window.innerWidth * d);
		const ch = Math.round(window.innerHeight * d);
		if (canvas.width !== cw || canvas.height !== ch) {
			canvas.width = cw;
			canvas.height = ch;
			needDraw = true;
		}
		if (!doc) {
			renderer.draw([]);
			drawnKey = '';
			return;
		}
		renderer.crop = cropping ? null : [...stack.crop];
		if (needProcess) {
			renderer.begin(effectiveLayers(), stack.crop);
			needProcess = false;
		}
		renderer.work();
		if (rendering !== renderer.busy) rendering = renderer.busy;
		if (!needDraw) return;
		needDraw = false;
		if (needHist && showHisto && histCanvas) {
			const now = performance.now();
			if (now - histAt >= HIST_EVERY) {
				needHist = false;
				histAt = now;
				const bins = renderer.histogram();
				if (bins) drawHistogram(histCanvas, bins);
			} else if (!histLater) histLater = window.setTimeout(() => ((histLater = 0), schedule()), HIST_EVERY - (now - histAt));
		}
		syncFit();
		placeGuides();
		placeLockMark();
		if (cropping) {
			const z = currentZoom() / d;
			const next = {
				left: window.innerWidth / 2 - center.x * z,
				top: window.innerHeight / 2 - center.y * z,
				width: doc.width * z,
				height: doc.height * z
			};
			if (Object.entries(next).some(([k, v]) => Math.abs(v - cropRect[k as keyof typeof next]) > 0.25)) cropRect = next;
		}
		if (splitView) {
			const z = currentZoom() / d;
			const next = {
				left: window.innerWidth / 2 - center.x * z,
				top: window.innerHeight / 2 - center.y * z,
				width: doc.width * z,
				height: doc.height * z
			};
			if (Object.entries(next).some(([k, v]) => Math.abs(v - splitBox[k as keyof typeof next]) > 0.25)) splitBox = next;
		}
		const views: View[] = [{ x: 0, y: 0, w: cw, h: ch, zoom: currentZoom(), cx: center.x, cy: center.y }];
		const glass: Glass[] = [];
		let animating = false;
		for (const el of document.querySelectorAll<HTMLElement>('[data-glass]')) {
			const r = el.getBoundingClientRect();
			if (r.width < 1 || r.height < 1) continue;
			let a = 1;
			for (let n: HTMLElement | null = el; n && a > 0; n = n.parentElement) {
				const cs = getComputedStyle(n);
				a *= cs.visibility === 'hidden' && n === el ? 0 : parseFloat(cs.opacity);
				if (n.getAnimations().some((x) => x.playState === 'running')) animating = true;
			}
			if (a <= 0.01) continue;
			const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
			glass.push({ x: r.left * d, y: r.top * d, w: r.width * d, h: r.height * d, r: radius * d, a });
		}
		if (animating) schedule();
		placeWindows();
		const fig = showLoupe && loupeEl ? (loupeIn ? loupeEl : loupeEl.closest('figure')) : null;
		const lensBox = fig ? fig.getBoundingClientRect() : null;
		let lensClip: DOMRect | null = null;
		if (lensBox && loupeIn && fig) {
			let c = lensBox;
			for (const n of [fig.closest('.inspector'), dockEl]) {
				if (!n) continue;
				const r = n.getBoundingClientRect();
				const l = Math.max(c.left, r.left);
				const t = Math.max(c.top, r.top);
				c = new DOMRect(l, t, Math.max(0, Math.min(c.right, r.right) - l), Math.max(0, Math.min(c.bottom, r.bottom) - t));
			}
			if (c.width < lensBox.width - 0.5 || c.height < lensBox.height - 0.5) lensClip = c;
		}
		for (const el of [dockEl, layerEl]) {
			if (!el) continue;
			const er = el.getBoundingClientRect();
			const hit = lensBox && lensBox.width > 0 && lensBox.right > er.left && lensBox.left < er.right && lensBox.bottom > er.top && lensBox.top < er.bottom;
			const hole = hit && !(loupeIn && el.querySelector('[role=menu]')) ? lensBox : null;
			const vals: Record<string, string> = {
				'--hx': hole ? `${hole.left - er.left}px` : '0px',
				'--hy': hole ? `${hole.top - er.top}px` : '0px',
				'--hw': hole ? `${hole.width}px` : '0px',
				'--hh': hole ? `${hole.height}px` : '0px'
			};
			for (const k in vals) if (el.style.getPropertyValue(k) !== vals[k]) el.style.setProperty(k, vals[k]);
			const cut = hole && lensClip ? [lensClip.left - hole.left, lensClip.top - hole.top, lensClip.width, lensClip.height].map(Math.round) : undefined;
			const shape = hole ? squircle(Math.round(hole.width), Math.round(hole.height), loupeIn ? LENS_IN : LENS_OUT, cut) : '';
			if (shape !== (holeShapes.get(el) ?? '')) {
				holeShapes.set(el, shape);
				el.style.setProperty('--hole', shape ? `url("${shape}")` : 'linear-gradient(#000, #000)');
			}
		}
		if (showLoupe && loupeEl) {
			const l = loupeEl.getBoundingClientRect();
			const round: [number, number] = loupeIn ? [LENS_IN * d, LENS_IN * d] : [LENS_OUT * d, 0];
			const clip: [number, number, number, number] | undefined = lensClip ? [lensClip.left * d, lensClip.top * d, lensClip.width * d, lensClip.height * d] : undefined;
			if (l.width > 0) views.push({ x: l.left * d, y: l.top * d, w: l.width * d, h: l.height * d, zoom: loupeZoom, cx: loupe.x, cy: loupe.y, round, clip });
		}
		const look = { clip: clipWarn && !comparing, mono: monoView, split: splitView && !cropping && !comparing ? splitAt : null, band: comparing ? null : mixPicking ? mixUnder : (mixHover ?? null) };
		const key = JSON.stringify([renderer.version, cw, ch, renderer.crop, comparing, views, glass, look]);
		if (key === drawnKey) return;
		drawnKey = key;
		renderer.draw(views, comparing, glass, look);
	}
	let drawnKey = '';

	const LENS_IN = 12;
	const LENS_OUT = 16;
	const holeShapes = new WeakMap<HTMLElement, string>();
	function squircle(w: number, h: number, r: number, cut?: number[]) {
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

	function placeGuides() {
		if (!guidesEl || !doc) return;
		const z = currentZoom() / dpr();
		const r = region();
		const left = window.innerWidth / 2 - (center.x - r.x) * z;
		const top = window.innerHeight / 2 - (center.y - r.y) * z;
		guidesEl.style.transform = `translate(${left}px, ${top}px)`;
		guidesEl.style.width = `${r.w * z}px`;
		guidesEl.style.height = `${r.h * z}px`;
	}

	function drawHistogram(c: HTMLCanvasElement, bins: Uint32Array) {
		const d = dpr();
		const W = Math.round(c.clientWidth * d);
		const H = Math.round(c.clientHeight * d);
		if (c.width !== W || c.height !== H) {
			c.width = W;
			c.height = H;
		}
		const ctx = c.getContext('2d');
		if (!ctx) return;
		ctx.clearRect(0, 0, W, H);
		let total = 0;
		for (let i = 0; i < 256; i++) total += bins[768 + i];
		let peak = 1;
		for (let k = 0; k < 3; k++) for (let i = 1; i < 255; i++) peak = Math.max(peak, bins[k * 256 + i]);
		const colours = ['rgb(255 90 80 / 0.75)', 'rgb(90 220 110 / 0.75)', 'rgb(90 140 255 / 0.8)'];
		ctx.globalCompositeOperation = 'lighter';
		for (let k = 0; k < 3; k++) {
			ctx.beginPath();
			ctx.moveTo(0, H);
			for (let i = 0; i < 256; i++) {
				const v = Math.min(1, Math.sqrt(bins[k * 256 + i] / peak));
				ctx.lineTo((i / 255) * W, H - v * (H - 2));
			}
			ctx.lineTo(W, H);
			ctx.closePath();
			ctx.fillStyle = colours[k];
			ctx.fill();
		}
		ctx.globalCompositeOperation = 'source-over';
		const lowClip = bins[768] / Math.max(1, total) > 0.002;
		const highClip = bins[768 + 255] / Math.max(1, total) > 0.002;
		const t = 7 * d;
		ctx.fillStyle = 'rgb(90 140 255)';
		if (lowClip) {
			ctx.beginPath();
			ctx.moveTo(0, 0);
			ctx.lineTo(t, 0);
			ctx.lineTo(0, t);
			ctx.fill();
		}
		ctx.fillStyle = 'rgb(255 90 80)';
		if (highClip) {
			ctx.beginPath();
			ctx.moveTo(W, 0);
			ctx.lineTo(W - t, 0);
			ctx.lineTo(W, t);
			ctx.fill();
		}
	}

	function dragSplit(e: PointerEvent) {
		if (e.button !== 0) return;
		e.preventDefault();
		const el = e.currentTarget as HTMLElement;
		el.setPointerCapture(e.pointerId);
		const move = (ev: PointerEvent) => (splitAt = Math.min(1, Math.max(0, (ev.clientX - splitBox.left) / splitBox.width)));
		const up = () => {
			el.removeEventListener('pointermove', move);
			el.removeEventListener('pointerup', up);
			el.removeEventListener('pointercancel', up);
		};
		el.addEventListener('pointermove', move);
		el.addEventListener('pointerup', up);
		el.addEventListener('pointercancel', up);
		move(e);
	}

	const sameDoc = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

	function snapshotJSON() {
		return JSON.stringify($state.snapshot(stack));
	}
	let historyTimer = 0;
	let holdHistory = false;
	function commitHistory() {
		clearTimeout(historyTimer);
		const d = doc;
		if (!d) return;
		const now = snapshotJSON();
		if (now === d.committed) return;
		d.past.push(d.committed);
		if (d.past.length > 200) d.past.shift();
		d.committed = now;
		d.future = [];
		histVersion++;
	}
	function undo() {
		const d = doc;
		if (!d) return;
		commitHistory();
		const prev = d.past.pop();
		if (prev === undefined) return;
		d.future.push(d.committed);
		d.committed = prev;
		stack = JSON.parse(prev);
		fixSel();
		histVersion++;
	}
	function redo() {
		const d = doc;
		if (!d) return;
		commitHistory();
		const next = d.future.pop();
		if (next === undefined) return;
		d.past.push(d.committed);
		d.committed = next;
		stack = JSON.parse(next);
		fixSel();
		histVersion++;
	}
	const canUndo = $derived.by(() => {
		void histVersion;
		JSON.stringify(stack);
		return !!doc && (doc.past.length > 0 || snapshotJSON() !== doc.committed);
	});
	const canRedo = $derived.by(() => {
		void histVersion;
		return !!doc && doc.future.length > 0;
	});

	$effect(() => {
		JSON.stringify(stack);
		clearTimeout(historyTimer);
		if (!holdHistory) historyTimer = window.setTimeout(commitHistory, 400);
	});

	$effect(() => {
		void mixHover, mixPicking, mixUnder;
		schedule();
	});

	$effect(() => {
		void showHisto, histCanvas;
		needHist = true;
		schedule();
	});
	$effect(() => {
		void clipWarn, monoView, splitView, splitAt, cropping, guides, guidesEl;
		schedule();
	});
	$effect(() => {
		const prefs = { format, collapsed, layersCollapsed, showLoupe, showHisto, clipWarn, guides };
		try {
			localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
		} catch {
			return;
		}
	});
	function loadPrefs() {
		try {
			const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}');
			if (p.format === 'jpeg' || p.format === 'png') format = p.format;
			if (typeof p.collapsed === 'boolean') collapsed = p.collapsed;
			if (typeof p.layersCollapsed === 'boolean') layersCollapsed = p.layersCollapsed;
			if (typeof p.showLoupe === 'boolean') showLoupe = p.showLoupe;
			if (typeof p.showHisto === 'boolean') showHisto = p.showHisto;
			if (typeof p.clipWarn === 'boolean') clipWarn = p.clipWarn;
			if (GUIDES.some((g) => g.id === p.guides)) guides = p.guides;
		} catch {
			return;
		}
	}

	$effect(() => {
		JSON.stringify(stack);
		schedule(true);
	});
	$effect(() => {
		void bodyH, dockShut, layersShut;
		animateFrames(motion(180) + 40);
	});
	$effect(() => {
		void loupeDragging, zoom, loupeZoom, comparing, showLoupe, tab, collapsed, loupeEl, dockSide, inspH, places, layersCollapsed, loupeIn, reserve.w, reserve.h, bodyH, cropping;
		schedule();
	});

	function stash() {
		const d = doc;
		if (!d) return;
		d.stack = $state.snapshot(stack) as Stack;
		d.selId = selId;
		d.zoom = zoom;
		d.center = { ...center };
		d.loupe = { ...loupe };
	}

	function activate(id: number) {
		if (id === activeId) return;
		cropping = false;
		commitHistory();
		stash();
		const d = docs.find((x) => x.id === id);
		if (!d || !renderer) return;
		renderer.load(d.bitmap, d.width, d.height, !!d.blank);
		activeId = id;
		stack = structuredClone(d.stack);
		selId = d.selId;
		extraIds = [];
		fixSel();
		zoom = d.zoom;
		center = { ...d.center };
		loupe = { ...d.loupe };
		schedule(true);
	}

	const isDirty = (d: Doc) => stackKey(d.id === activeId ? stack : d.stack) !== d.baseline;
	const dirtyIds = $derived.by(() => {
		JSON.stringify(stack);
		return new Set(docs.filter(isDirty).map((d) => d.id));
	});

	function requestClose(id: number) {
		const d = docs.find((x) => x.id === id);
		if (!d) return;
		if (!isDirty(d)) return closeDoc(id);
		confirm = {
			title: `Close ${d.name}?`,
			body: 'Your edits to this photo haven\'t been exported. If you close it, they are lost.',
			actions: [
				{ label: 'Close without exporting', kind: 'danger', run: () => { confirm = null; closeDoc(id); } },
				{
					label: 'Export…',
					kind: 'primary',
					run: async () => {
						confirm = null;
						activate(id);
						if (await exportImage()) closeDoc(id);
					}
				}
			]
		};
	}

	function requestUpdate(go: () => void) {
		const n = dirtyIds.size;
		if (!n) return go();
		confirm = {
			title: 'Update hrain?',
			body: n === 1 ? 'One photo has edits that haven\'t been exported. The update restarts hrain and they are lost.' : `${n} photos have edits that haven't been exported. The update restarts hrain and they are lost.`,
			actions: [{ label: 'Update without exporting', kind: 'danger', run: () => { confirm = null; go(); } }]
		};
	}

	function requestQuit(quit: () => void) {
		const n = dirtyIds.size;
		if (!n || quitting) return quit();
		confirm = {
			title: 'Quit hrain?',
			body: n === 1 ? 'One photo has edits that haven\'t been exported. They are lost if you quit.' : `${n} photos have edits that haven't been exported. They are lost if you quit.`,
			actions: [{ label: 'Quit without exporting', kind: 'danger', run: () => { confirm = null; quitting = true; quit(); } }]
		};
	}

	function closeDoc(id: number) {
		const i = docs.findIndex((d) => d.id === id);
		if (i < 0) return;
		const d = docs[i];
		const rest = docs.filter((x) => x.id !== id);
		if (id === activeId) {
			const next = rest[i] ?? rest[i - 1];
			activeId = null;
			docs = rest;
			if (next) activate(next.id);
			else {
				stack = freshStack();
				fixSel();
				schedule();
			}
		} else {
			docs = rest;
		}
		d.bitmap.close();
	}

	const isImage = (f: File) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|avif|gif|bmp|tiff?)$/i.test(f.name);

	type Source = { file: File; path?: undefined } | { path: string; file?: undefined };

	function remember(path: string, bitmap: ImageBitmap) {
		recent = addRecent(recent, { path, name: fileName(path), thumb: thumbnail(bitmap), at: Date.now() });
		storeRecent($state.snapshot(recent));
	}
	function forget(path: string) {
		recent = removeRecent(recent, path);
		storeRecent($state.snapshot(recent));
	}

	async function openSources(list: Source[]) {
		if (!renderer || !list.length) return;
		const problems: string[] = [];
		const skipped: string[] = [];
		let lastId: number | null = null;
		for (const src of list) {
			const f = src.file;
			const p = src.path;
			const dup = f
				? docs.find((x) => !x.path && x.name === f.name && x.size === f.size && x.modified === f.lastModified)
				: docs.find((x) => x.path && p && sameDoc(x.path, p));
			if (dup) {
				lastId = dup.id;
				toast(`${dup.name} is already open.`);
				continue;
			}
			loading++;
			try {
				let file: File;
				try {
					file = src.file ?? (await readPath(src.path!));
				} catch (err) {
					const msg = String(err instanceof Error ? err.message : err);
					if (src.path && msg.includes('no longer there')) forget(src.path);
					problems.push(msg);
					continue;
				}
				if (!isImage(file)) {
					skipped.push(file.name);
					continue;
				}
				const dec = await decode(file, renderer.maxSize);
				const st = freshStack();
				const d: Doc = {
					id: nextId++,
					name: file.name,
					path: src.path,
					bitmap: dec.bitmap,
					width: dec.width,
					height: dec.height,
					scaledFrom: dec.width !== dec.originalWidth ? [dec.originalWidth, dec.originalHeight] : undefined,
					stack: st,
					selId: st.layers[0].id,
					baseline: stackKey(st),
					past: [],
					future: [],
					committed: JSON.stringify(st),
					size: file.size,
					modified: file.lastModified,
					zoom: 'fit',
					center: { x: dec.width / 2, y: dec.height / 2 },
					loupe: { x: dec.width / 2, y: dec.height / 2 }
				};
				docs = [...docs, d];
				lastId = d.id;
				if (src.path) remember(src.path, dec.bitmap);
				if (d.scaledFrom) toast(`${d.name} was reduced from ${d.scaledFrom[0]} × ${d.scaledFrom[1]} to fit this GPU.`, 'info', 5000);
			} catch (err) {
				problems.push(`Could not open ${src.file?.name ?? fileName(src.path!)}. ${err instanceof Error ? err.message : ''}`.trim());
			} finally {
				loading--;
			}
		}
		if (skipped.length) problems.push(`${skipped.join(', ')} ${skipped.length > 1 ? 'are not images' : 'is not an image'} this app can open.`);
		if (problems.length) toast(problems.join(' '), 'error');
		if (lastId !== null) activate(lastId);
	}

	async function createCanvas(w: number, h: number) {
		making = false;
		if (!renderer) return;
		const c = new OffscreenCanvas(w, h);
		c.getContext('2d')?.clearRect(0, 0, w, h);
		const bitmap = await createImageBitmap(c);
		const start = freshStack();
		start.layers[0].params.amount = 16;
		const d: Doc = {
			id: nextId++,
			name: `canvas ${++canvasCount}.png`,
			bitmap,
			blank: true,
			width: w,
			height: h,
			stack: start,
			selId: start.layers[0].id,
			baseline: stackKey(freshStack()),
			past: [],
			future: [],
			committed: JSON.stringify(start),
			size: 0,
			modified: Date.now(),
			zoom: 'fit',
			center: { x: w / 2, y: h / 2 },
			loupe: { x: w / 2, y: h / 2 }
		};
		docs = [...docs, d];
		activate(d.id);
		tab = 'grain';
	}

	const openFiles = (files: Iterable<File>) => openSources([...files].map((file) => ({ file })));
	const openPaths = (paths: string[]) => openSources(paths.map((path) => ({ path })));

	async function openDialog() {
		if (!isTauri()) return fileInput.click();
		try {
			const paths = await pickPaths();
			if (paths.length) await openPaths(paths);
		} catch (err) {
			toast(err instanceof Error ? err.message : String(err), 'error');
		}
	}

	function clampCenter() {
		if (!doc) return;
		const r = region();
		center.x = Math.min(r.x + r.w, Math.max(r.x, center.x));
		center.y = Math.min(r.y + r.h, Math.max(r.y, center.y));
	}

	function toImage(clientX: number, clientY: number) {
		syncFit();
		const d = dpr();
		const z = currentZoom();
		return {
			x: center.x + ((clientX - window.innerWidth / 2) * d) / z,
			y: center.y + ((clientY - window.innerHeight / 2) * d) / z
		};
	}

	function setZoomAt(next: number, clientX: number, clientY: number) {
		if (!doc) return;
		next = Math.min(32, Math.max(Math.min(fitZoom(), 1), next));
		const before = toImage(clientX, clientY);
		zoom = next;
		const after = toImage(clientX, clientY);
		center.x += before.x - after.x;
		center.y += before.y - after.y;
		clampCenter();
		schedule();
	}

	function zoomTo(z: 'fit' | number) {
		if (z !== 'fit') {
			syncFit();
			clampCenter();
		}
		zoom = z;
		schedule();
	}

	let last = { x: 0, y: 0 };
	function onPointerDown(e: PointerEvent) {
		if (!doc || cropping || (e.button !== 0 && e.button !== 1)) return;
		if (e.button === 1) e.preventDefault();
		if (e.button === 0 && mixPicking) {
			const p = toImage(e.clientX, e.clientY);
			const b = bandAt(p.x, p.y);
			if (b !== null) mixBand = b;
			mixPicking = false;
			mixUnder = null;
			schedule();
			return;
		}
		if (e.button === 0 && lockMode === 'placing') {
			const p = toImage(e.clientX, e.clientY);
			const r = region();
			if (p.x >= r.x && p.y >= r.y && p.x <= r.x + r.w && p.y <= r.y + r.h) {
				loupe = p;
				lockMode = 'locked';
				schedule();
			}
			return;
		}
		if (zoom === 'fit') return;
		dragging = true;
		last = { x: e.clientX, y: e.clientY };
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}
	let pointerX = -1;
	let spaceDown = false;
	$effect(() => {
		if (!cropping) return;
		const wheel = (e: WheelEvent) => {
			if (!doc || (e.target as HTMLElement).closest('.dock, .cropbar, .titlebar')) return;
			e.preventDefault();
			const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
			setZoomAt(currentZoom() * Math.pow(1.0018, -delta), e.clientX, e.clientY);
		};
		const down = (e: PointerEvent) => {
			if (!doc || zoom === 'fit' || !(e.button === 1 || (e.button === 0 && spaceDown))) return;
			e.preventDefault();
			e.stopPropagation();
			let from = { x: e.clientX, y: e.clientY };
			const move = (ev: PointerEvent) => {
				const z = currentZoom();
				center.x -= ((ev.clientX - from.x) * dpr()) / z;
				center.y -= ((ev.clientY - from.y) * dpr()) / z;
				from = { x: ev.clientX, y: ev.clientY };
				clampCenter();
				schedule();
			};
			const up = () => {
				window.removeEventListener('pointermove', move);
				window.removeEventListener('pointerup', up);
			};
			window.addEventListener('pointermove', move);
			window.addEventListener('pointerup', up);
		};
		window.addEventListener('wheel', wheel, { passive: false });
		window.addEventListener('pointerdown', down, true);
		return () => {
			window.removeEventListener('wheel', wheel);
			window.removeEventListener('pointerdown', down, true);
		};
	});
	function toggleSplit() {
		if (splitView) {
			splitView = false;
			return;
		}
		if (doc && pointerX >= 0) {
			const z = currentZoom() / dpr();
			const left = window.innerWidth / 2 - center.x * z;
			splitAt = Math.min(1, Math.max(0, (pointerX - left) / (doc.width * z)));
		}
		splitView = true;
	}
	function onPointerMove(e: PointerEvent) {
		pointerX = e.clientX;
		if (!doc) return;
		if (dragging) {
			const z = currentZoom();
			center.x -= ((e.clientX - last.x) * dpr()) / z;
			center.y -= ((e.clientY - last.y) * dpr()) / z;
			last = { x: e.clientX, y: e.clientY };
			clampCenter();
		} else {
			const p = toImage(e.clientX, e.clientY);
			const r = region();
			if (mixPicking) mixUnder = p.x >= 0 && p.y >= 0 && p.x < doc.width && p.y < doc.height ? bandAt(p.x, p.y) : null;
			if (lockMode !== 'locked' && p.x >= r.x && p.y >= r.y && p.x <= r.x + r.w && p.y <= r.y + r.h) loupe = p;
		}
		schedule();
	}
	function onWheel(e: WheelEvent) {
		if (!doc || cropping) return;
		e.preventDefault();
		const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
		setZoomAt(currentZoom() * Math.pow(1.0018, -delta), e.clientX, e.clientY);
	}
	function onDoubleClick(e: MouseEvent) {
		if (!doc || cropping) return;
		if (zoom === 'fit') setZoomAt(1, e.clientX, e.clientY);
		else zoomTo('fit');
	}

	async function grabPixels(d: Doc, snap: Stack) {
		const r = renderer!;
		r.process(toRender(snap.layers), snap.crop);
		const full = r.readPixels();
		const c = snap.crop;
		const x0 = Math.round(c[0] * d.width);
		const y0 = Math.round(c[1] * d.height);
		const w = Math.max(1, Math.min(d.width - x0, Math.round(c[2] * d.width)));
		const h = Math.max(1, Math.min(d.height - y0, Math.round(c[3] * d.height)));
		let px = full;
		if (w !== d.width || h !== d.height) {
			px = new Uint8Array(w * h * 4);
			for (let y = 0; y < h; y++) px.set(full.subarray(((y0 + y) * d.width + x0) * 4, ((y0 + y) * d.width + x0 + w) * 4), y * w * 4);
		}
		return { px, w, h };
	}

	async function exportAll(f: Format) {
		if (!renderer || exporting || docs.length < 2) return;
		const dir = await pickFolder();
		if (!dir) return;
		const n = docs.length;
		const go = await new Promise<boolean>((resolve) => {
			confirm = {
				title: `Save ${n} photos?`,
				body: `They are saved as ${f === 'jpeg' ? 'JPG' : 'PNG'} in ${dir}. Files with the same names there are replaced.`,
				actions: [{ label: `Save ${n} photos`, kind: 'primary', run: () => { confirm = null; resolve(true); } }]
			};
			confirmDone = () => resolve(false);
		});
		if (!go) return;
		exporting = true;
		commitHistory();
		stash();
		const keep = activeId;
		const used = new Set<string>();
		let done = 0;
		try {
			for (const d of docs) {
				renderer.load(d.bitmap, d.width, d.height, !!d.blank);
				const snap = structuredClone($state.snapshot(d.stack)) as Stack;
				const { px, w, h } = await grabPixels(d, snap);
				let name = exportName(d.name, f);
				for (let n = 2; used.has(name.toLowerCase()); n++) name = exportName(d.name, f).replace(/(\.[^.]+)$/, `-${n}$1`);
				used.add(name.toLowerCase());
				await saveInto(dir, px, w, h, name, f, quality);
				d.baseline = stackKey(snap);
				done++;
			}
			toast(`Saved ${done} photos`);
		} catch (err) {
			toast(`Export failed. ${err instanceof Error ? err.message : String(err)}`, 'error');
		} finally {
			const back = docs.find((x) => x.id === keep);
			if (back) renderer.load(back.bitmap, back.width, back.height, !!back.blank);
			docs = [...docs];
			exporting = false;
			schedule(true);
		}
	}

	let clipLook = $state.raw<StackLook | null>(null);
	function copySettings() {
		if (!doc) return;
		clipLook = stackLook($state.snapshot(stack) as Stack);
		toast('Settings copied');
	}
	function pasteSettings(all = false) {
		if (!doc || !clipLook) return;
		const look = clipLook;
		if (all) {
			const n = docs.length;
			confirm = {
				title: `Paste settings to ${n} photos?`,
				body: `Every open photo gets the copied layers and loses its own. Each keeps its crop. Only the photo you're on can be undone.`,
				actions: [
					{
						label: `Paste to ${n} photos`,
						kind: 'danger',
						run: () => {
							confirm = null;
							for (const d of docs) {
								if (d.id === activeId) continue;
								d.stack = { ...d.stack, layers: buildLayers(look) };
								d.selId = d.stack.layers[d.stack.layers.length - 1].id;
							}
							docs = [...docs];
							setLayers(look);
							toast(`Settings pasted to ${n} photos`);
						}
					}
				]
			};
			return;
		}
		setLayers(look);
		toast('Settings pasted');
	}

	async function exportImage(): Promise<boolean> {
		const d = doc;
		if (!renderer || !d || exporting) return false;
		exporting = true;
		try {
			const snap = $state.snapshot(stack) as Stack;
			const { px, w, h } = await grabPixels(d, snap);
			const ok = await save(px, w, h, d.name, format, quality, d.path);
			if (ok) {
				d.baseline = stackKey(snap);
				docs = [...docs];
				toast(`Saved as ${format === 'jpeg' ? 'JPG' : 'PNG'}`);
			}
			return ok;
		} catch (err) {
			toast(`Export failed. ${err instanceof Error ? err.message : String(err)}`, 'error');
			return false;
		} finally {
			exporting = false;
			schedule();
		}
	}

	function savePreset(name: string) {
		const look = toLook($state.snapshot(params) as GrainParams);
		const rest = userPresets.filter((p) => p.name.toLowerCase() !== name.toLowerCase());
		userPresets = [{ name, params: look }, ...rest];
		storeUserPresets($state.snapshot(userPresets));
	}
	function importPreset(name: string, look: Look) {
		const rest = userPresets.filter((p) => p.name.toLowerCase() !== name.toLowerCase());
		userPresets = [{ name, params: look }, ...rest];
		storeUserPresets($state.snapshot(userPresets));
	}
	function deletePreset(name: string) {
		userPresets = userPresets.filter((p) => p.name !== name);
		storeUserPresets($state.snapshot(userPresets));
	}
	function setLayers(look: StackLook) {
		stack.layers = buildLayers(look);
		selId = topId();
	}
	function applyPreset(look: Look) {
		for (const l of pickedLayers) {
			const seed = l.params.seed;
			applyLook(l.params, look);
			l.params.seed = seed;
		}
	}
	function resetLayer() {
		applyPreset({});
	}
	function resetAll() {
		stack = freshStack();
		fixSel();
	}
	function nextName() {
		let n = 1;
		for (const l of stack.layers) {
			const m = /^layer (\d+)$/i.exec(l.name);
			if (m) n = Math.max(n, Number(m[1]) + 1);
		}
		return `layer ${n}`;
	}
	const indexOf = (id: number) => stack.layers.findIndex((l) => l.id === id);
	function selectLayer(id: number, mode: 'one' | 'range' | 'toggle' = 'one') {
		const at = indexOf(id);
		if (at < 0) return false;
		if (mode === 'range') {
			if (indexOf(anchorId) < 0) anchorId = selId;
			const from = indexOf(anchorId);
			if (from < 0) {
				selId = id;
				extraIds = [];
			} else {
				const [a, b] = from < at ? [from, at] : [at, from];
				extraIds = stack.layers.slice(a, b + 1).map((l) => l.id).filter((x) => x !== id);
				selId = id;
			}
			return true;
		}
		if (mode === 'toggle') {
			if (picked.includes(id)) {
				if (picked.length > 1) {
					const rest = picked.filter((x) => x !== id);
					if (selId === id) selId = rest[rest.length - 1];
					extraIds = rest.filter((x) => x !== selId);
				}
			} else {
				extraIds = picked;
				selId = id;
			}
			anchorId = id;
			return true;
		}
		selId = id;
		extraIds = [];
		anchorId = id;
		return true;
	}
	const groupOf = (id: number) => (picked.length > 1 && picked.includes(id) ? picked : [id]);
	let syncFrom: Layer | null = null;
	let syncSel = '';
	let syncWas: Record<string, string> = {};
	$effect(() => {
		const l = layer;
		const now: Record<string, string> = { opacity: JSON.stringify(l.opacity), mode: JSON.stringify(l.mode) };
		for (const [k, v] of Object.entries(l.params)) if (k !== 'seed') now[k] = JSON.stringify(v);
		const sel = extraIds.join(',');
		if (l === syncFrom && sel === syncSel && extraIds.length) {
			const diff = Object.keys(now).filter((k) => now[k] !== syncWas[k]);
			if (diff.length)
				untrack(() => {
					for (const o of stack.layers) {
						if (o === l || !extraIds.includes(o.id)) continue;
						for (const k of diff) {
							const v = JSON.parse(now[k]);
							if (k === 'opacity') o.opacity = v;
							else if (k === 'mode') o.mode = v;
							else (o.params as unknown as Record<string, unknown>)[k] = v;
						}
					}
				});
		}
		syncFrom = l;
		syncSel = sel;
		syncWas = now;
	});
	const pickedLayers = $derived(stack.layers.filter((l) => picked.includes(l.id)));
	function newPattern() {
		for (const l of pickedLayers) l.params.seed = (Math.random() * 2 ** 31) | 0;
	}
	function addLayer(name?: string) {
		const l = newLayer(name?.trim().slice(0, 40) || nextName());
		stack.layers.splice(indexOf(layer.id) + 1, 0, l);
		selId = l.id;
		extraIds = [];
		anchorId = l.id;
		return l.id;
	}
	function duplicateLayer(id: number) {
		if (indexOf(id) < 0) return null;
		const group = groupOf(id);
		const order = stack.layers.filter((l) => group.includes(l.id)).map((l) => l.id);
		const made: Record<number, number> = {};
		for (const gid of [...order].reverse()) {
			const i = indexOf(gid);
			const src = $state.snapshot(stack.layers[i]) as Layer;
			const copy = { ...structuredClone(src), id: layerId(), name: `${src.name} copy`.slice(0, 40) };
			stack.layers.splice(i + 1, 0, copy);
			made[gid] = copy.id;
		}
		selId = made[id];
		extraIds = order.map((x) => made[x]).filter((x) => x !== selId);
		anchorId = selId;
		return made[id];
	}
	function deleteLayer(id: number) {
		if (indexOf(id) < 0) return false;
		const group = groupOf(id);
		if (stack.layers.length - group.length < 1) return false;
		const gone = stack.layers.map((l, i) => ({ l: $state.snapshot(l) as Layer, i })).filter((x) => group.includes(x.l.id));
		const first = gone[0].i;
		stack.layers = stack.layers.filter((l) => !group.includes(l.id));
		selId = stack.layers[Math.max(0, Math.min(first - 1, stack.layers.length - 1))].id;
		extraIds = [];
		anchorId = selId;
		const owner = doc;
		toast(gone.length === 1 ? `Deleted ${gone[0].l.name}` : `Deleted ${gone.length} layers`, 'info', 5000, {
			label: 'Undo',
			run: () => {
				if (doc !== owner || gone.some((g) => stack.layers.some((l) => l.id === g.l.id))) return;
				for (const g of gone) stack.layers.splice(Math.min(g.i, stack.layers.length), 0, g.l);
				selId = gone[gone.length - 1].l.id;
				extraIds = gone.map((g) => g.l.id).filter((x) => x !== selId);
			}
		});
		return true;
	}
	function moveLayer(id: number, to: number) {
		const i = indexOf(id);
		if (i < 0) return;
		const group = groupOf(id);
		if (group.length > 1) {
			const block = stack.layers.filter((l) => group.includes(l.id));
			const rest = stack.layers.filter((l) => !group.includes(l.id));
			const within = block.findIndex((l) => l.id === id);
			const at = Math.max(0, Math.min(rest.length, to - within));
			stack.layers = [...rest.slice(0, at), ...block, ...rest.slice(at)];
			return;
		}
		const t = Math.max(0, Math.min(stack.layers.length - 1, to));
		if (t === i) return;
		const [l] = stack.layers.splice(i, 1);
		stack.layers.splice(t, 0, l);
	}
	function updateLayer(id: number, patch: { name?: string; hidden?: boolean; opacity?: number; mode?: number; position?: number }) {
		const l = stack.layers.find((x) => x.id === id);
		if (!l) return false;
		if (patch.name !== undefined && patch.name.trim()) l.name = patch.name.trim().slice(0, 40);
		if (patch.hidden !== undefined) l.hidden = patch.hidden;
		if (patch.opacity !== undefined) l.opacity = Math.round(Math.min(100, Math.max(0, patch.opacity)));
		if (patch.mode !== undefined) l.mode = Math.round(Math.min(BLEND_MODES.length - 1, Math.max(0, patch.mode)));
		if (patch.position !== undefined) moveLayer(id, stack.layers.length - 1 - Math.round(patch.position));
		return true;
	}
	let passMs = $state(0);
	let rendering = $state(false);
	const layerLoad = $derived.by(() => {
		const full = passMs * toRender(stack.layers).length;
		return { value: Math.min(1, full / LOAD_FULL), ms: Math.round(full), busy: rendering };
	});
	const layersDirty = $derived(pickedLayers.some((l) => !sameLook(l.params, {})));

	const TAB_KEYS: Record<Tab, (keyof GrainParams)[]> = {
		light: ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'clarity', 'sharpen', 'fade'],
		colour: ['temperature', 'tint', 'vibrance', 'saturation', 'shadowTint', 'shadowTintAmount', 'highlightTint', 'highlightTintAmount'],
		mixer: ['mixer'],
		glow: ['bloom', 'halation', 'glowSize', 'glowThreshold', 'aberration', 'edgeSoftness', 'vignette', 'leak', 'leakPosition', 'fisheye'],
		grain: ['amount', 'size', 'roughness', 'softness', 'color', 'grainTint', 'grainTintAmount', 'grainShadows', 'grainMidtones', 'grainHighlights']
	};
	function resetTab(id: Tab = tab) {
		for (const l of pickedLayers) {
			const f = fresh() as unknown as Record<string, unknown>;
			const p = l.params as unknown as Record<string, unknown>;
			for (const k of TAB_KEYS[id]) p[k] = f[k];
		}
	}
	const bridgeApi: BridgeApi = {
		photo: () => doc?.name ?? null,
		read: () => $state.snapshot(params) as unknown as Record<string, unknown>,
		write: (key, value) => {
			(params as unknown as Record<string, unknown>)[key] = Array.isArray(value) ? [...value] : value;
		},
		presets: () => ({ saved: userPresets.map((p) => p.name), builtIn: BUILT_IN.map((p) => p.name) }),
		applyPreset: (name) => {
			const lower = name.toLowerCase();
			const mine = userPresets.find((p) => p.name.toLowerCase() === lower);
			const found = mine ?? BUILT_IN.find((p) => p.name.toLowerCase() === lower);
			if (found) return applyPreset(found.params), true;
			return false;
		},
		savePreset,
		reset: (id) => {
			if (id === null) resetAll();
			else resetTab(id === 'effects' ? 'glow' : (id as Tab));
		},
		blendModes: BLEND_MODES,
		layers: () => [...stack.layers].reverse().map((l) => ({ id: l.id, name: l.name, hidden: l.hidden, opacity: l.opacity, blend: l.mode, selected: l.id === layer.id })),
		selectLayer: (id) => selectLayer(id),
		addLayer: (name) => addLayer(name),
		duplicateLayer: (id) => duplicateLayer(id),
		deleteLayer: (id) => deleteLayer(id),
		updateLayer: (id, patch) => updateLayer(id, patch),
		preview: async (max) => {
			const d = doc;
			if (!renderer || !d) throw new Error('No photo is open in hrain. Open one first.');
			const snap = $state.snapshot(stack) as Stack;
			renderer.process(toRender(snap.layers), snap.crop);
			const full = renderer.readPixels();
			schedule(true);
			const c = snap.crop;
			const x0 = Math.round(c[0] * d.width);
			const y0 = Math.round(c[1] * d.height);
			const w = Math.max(1, Math.min(d.width - x0, Math.round(c[2] * d.width)));
			const h = Math.max(1, Math.min(d.height - y0, Math.round(c[3] * d.height)));
			const px = new Uint8ClampedArray(w * h * 4);
			for (let y = 0; y < h; y++) px.set(full.subarray(((y0 + y) * d.width + x0) * 4, ((y0 + y) * d.width + x0 + w) * 4), y * w * 4);
			const source = document.createElement('canvas');
			source.width = w;
			source.height = h;
			source.getContext('2d')!.putImageData(new ImageData(px, w, h), 0, 0);
			const k = Math.min(1, max / Math.max(w, h));
			const out = document.createElement('canvas');
			out.width = Math.max(1, Math.round(w * k));
			out.height = Math.max(1, Math.round(h * k));
			const ctx = out.getContext('2d')!;
			ctx.fillStyle = '#fff';
			ctx.fillRect(0, 0, out.width, out.height);
			ctx.imageSmoothingQuality = 'high';
			ctx.drawImage(source, 0, 0, out.width, out.height);
			const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/jpeg', 0.86));
			if (!blob) throw new Error('Could not make the preview.');
			const bytes = new Uint8Array(await blob.arrayBuffer());
			let bin = '';
			for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
			return { image: btoa(bin), mimeType: 'image/jpeg', width: out.width, height: out.height };
		}
	};

	const SUBS: Partial<Record<Tab, { id: string; label: string; keys: (keyof GrainParams)[] }[]>> = {
		light: [
			{ id: 'tone', label: 'Tone', keys: ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks'] },
			{ id: 'finish', label: 'Finish', keys: ['clarity', 'sharpen', 'fade'] }
		],
		glow: [
			{ id: 'glow', label: 'Glow', keys: ['bloom', 'halation', 'glowSize', 'glowThreshold'] },
			{ id: 'leak', label: 'Light leak', keys: ['leak', 'leakPosition'] },
			{ id: 'lens', label: 'Lens', keys: ['aberration', 'edgeSoftness', 'fisheye', 'vignette'] }
		],
		grain: [
			{ id: 'texture', label: 'Texture', keys: ['amount', 'size', 'roughness', 'softness', 'color', 'grainTint', 'grainTintAmount'] },
			{ id: 'response', label: 'Tones', keys: ['grainShadows', 'grainMidtones', 'grainHighlights'] }
		]
	};
	let sub = $state<Record<string, string>>({ light: 'tone', glow: 'glow', grain: 'texture' });
	const changedTabs = $derived(
		new Set((Object.keys(TAB_KEYS) as Tab[]).filter((t) => pickedLayers.some((l) => !sameLook(l.params, {}, TAB_KEYS[t]))))
	);
	const currentPreset = $derived.by(() => {
		const mine = userPresets.find((u) => sameParams(params, u.params));
		if (mine) return mine.name;
		if (isEmpty(params)) return 'Original';
		return BUILT_IN.find((b) => sameParams(params, b.params))?.name ?? null;
	});

	function onKey(e: KeyboardEvent, down: boolean) {
		const target = e.target as HTMLElement;
		const typing = target.tagName === 'INPUT' && ['text', 'number', ''].includes((target as HTMLInputElement).type);
		if (down && e.altKey && e.code === 'Space') {
			e.preventDefault();
			systemMenu(10, 40);
			return;
		}
		if (e.code === 'Space' && !typing) spaceDown = down;
		if (making || confirm || editingKeys) return;
		if (!typing && hitKey(e, 'compare') && !e.ctrlKey && !e.metaKey) {
			comparing = down;
			e.preventDefault();
			return;
		}
		if (!down) return;
		const mod = e.metaKey || e.ctrlKey;
		const combo = comboOf(e);
		const act = combo ? ACTIONS.find((a) => keys[a.id] === combo)?.id : undefined;
		const plain = !!combo && !needsMod(combo);
		if (act && !(plain && typing) && !(typing && ['undo', 'redo', 'copySettings', 'pasteSettings'].includes(act))) {
			if (runAction(act, e)) {
				e.preventDefault();
				return;
			}
		}
		if (isBrowserKey(e)) {
			e.preventDefault();
			return;
		}
		if (mod && (e.key === 'Tab' || e.key === 'PageDown' || e.key === 'PageUp')) {
			e.preventDefault();
			if (docs.length < 2) return;
			const back = e.key === 'PageUp' || (e.key === 'Tab' && e.shiftKey);
			const i = docs.findIndex((d) => d.id === activeId);
			activate(docs[(i + (back ? docs.length - 1 : 1)) % docs.length].id);
		} else if (mod && /^Digit[1-9]$/.test(e.code)) {
			e.preventDefault();
			const n = Number(e.code.slice(5));
			const d = n === 9 ? docs[docs.length - 1] : docs[n - 1];
			if (d) activate(d.id);
		} else if (mod && !typing && e.key.toLowerCase() === 'y') {
			e.preventDefault();
			redo();
		} else if (mod && ['r', 'p', 'f', 'g', 'u', 'j'].includes(e.key.toLowerCase())) {
			e.preventDefault();
		} else if (['F1', 'F3', 'F5', 'F7'].includes(e.key) || (e.key === 'F12' && !import.meta.env.DEV)) {
			e.preventDefault();
		} else if (cropping && !typing && (e.key === 'Enter' || e.key === 'Escape')) {
			e.preventDefault();
			if (e.key === 'Enter') applyCrop();
			else cancelCrop();
		} else if (!typing && e.key === 'Escape') {
			if (lockMode === 'placing') lockMode = 'follow';
			if (mixPicking) mixPicking = false;
		}
	}

	function runAction(a: KeyAction, e: KeyboardEvent): boolean {
		const zoomBy = (f: number) => doc && setZoomAt(currentZoom() * f, window.innerWidth / 2, window.innerHeight / 2);
		switch (a) {
			case 'menu':
				menuOpen = !menuOpen;
				return true;
			case 'open':
				openDialog();
				return true;
			case 'newCanvas':
				making = true;
				return true;
			case 'save':
				exportImage();
				return true;
			case 'close':
				if (activeId !== null) requestClose(activeId);
				return true;
			case 'copySettings':
				copySettings();
				return true;
			case 'pasteSettings':
				pasteSettings();
				return true;
			case 'undo':
				undo();
				return true;
			case 'redo':
				redo();
				return true;
			case 'fit':
				if (doc) zoomTo('fit');
				return true;
			case 'zoomIn':
				zoomBy(1.25);
				return true;
			case 'zoomOut':
				zoomBy(0.8);
				return true;
			case 'compare':
				return false;
		}
		if (!doc || e.repeat) return !!doc;
		if (a === 'crop') {
			if (cropping) applyCrop();
			else startCrop();
			return true;
		}
		if (cropping) return false;
		switch (a) {
			case 'addLayer':
				addLayer();
				break;
			case 'duplicateLayer':
				duplicateLayer(selId);
				break;
			case 'actualSize':
				zoomTo(zoom === 'fit' ? 1 : 'fit');
				break;
			case 'loupe':
				showLoupe = !showLoupe;
				break;
			case 'pinLoupe':
				if (showLoupe) toggleLock();
				break;
			case 'histogram':
				showHisto = !showHisto;
				break;
			case 'clipping':
				clipWarn = !clipWarn;
				break;
			case 'mono':
				monoView = !monoView;
				break;
			case 'split':
				toggleSplit();
				break;
			case 'guides': {
				const i = GUIDES.findIndex((g) => g.id === guides);
				guides = GUIDES[(i + 1) % GUIDES.length].id;
				break;
			}
			case 'hidePanel':
				foldDock();
				break;
		}
		return true;
	}

	onMount(() => {
		prepareWindow().finally(windowReady);
		userPresets = loadUserPresets();
		loadPrefs();
		const noZoom = (e: WheelEvent) => {
			if (e.ctrlKey) e.preventDefault();
		};
		window.addEventListener('wheel', noZoom, { passive: false });
		let unopen: (() => void) | undefined;
		let unbridge: (() => void) | undefined;
		recent = isTauri() ? loadRecent() : [];
		let undrop: (() => void) | undefined;
		if (isTauri()) {
			import('@tauri-apps/api/core').then(async ({ invoke }) => {
				const paths = await invoke<string[]>('startup_paths').catch(() => []);
				if (paths.length) {
					const wait = () => (renderer ? openPaths(paths) : setTimeout(wait, 50));
					wait();
				}
			});
			import('@tauri-apps/api/event').then(async ({ listen }) => {
				unopen = await listen<string[]>('open-paths', (e) => openPaths(e.payload));
				const { invoke } = await import('@tauri-apps/api/core');
				unbridge = await listen<{ id: number; op: string; args: Record<string, unknown> }>('bridge-request', async (e) => {
					const { id, op, args } = e.payload;
					try {
						const result = await handleBridge(op, args ?? {}, bridgeApi);
						await invoke('bridge_reply', { id, result, error: null });
					} catch (err) {
						await invoke('bridge_reply', { id, result: null, error: err instanceof Error ? err.message : String(err) });
					}
				});
			});
			import('@tauri-apps/api/webview').then(async ({ getCurrentWebview }) => {
				undrop = await getCurrentWebview().onDragDropEvent((e) => {
					const p = e.payload;
					if (p.type === 'enter') dropping = true;
					else if (p.type === 'leave') dropping = false;
					else if (p.type === 'drop') {
						dropping = false;
						openPaths(p.paths);
					}
				});
			});
		}
		try {
			const r = new GrainRenderer(canvas);
			r.oncommit = () => {
				needHist = true;
				if (r.lastPasses > 0) passMs = r.lastMs;
				schedule();
			};
			renderer = r;
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		}
		loadLayout();
		const ro = new ResizeObserver(() => {
			dockSize = { w: dockEl.offsetWidth, h: dockEl.offsetHeight };
			viewH = window.innerHeight;
			viewW = window.innerWidth;
			tick().then(renderNow);
		});
		ro.observe(document.body);
		ro.observe(dockEl);
		const fade = () => animateFrames(motion(400));
		document.addEventListener('introstart', fade, true);
		document.addEventListener('outrostart', fade, true);
		const mo = new MutationObserver(() => schedule());
		mo.observe(document.body, { childList: true, subtree: true });
		let unclose: (() => void) | undefined;
		if (isTauri()) {
			import('@tauri-apps/api/window').then(async ({ getCurrentWindow }) => {
				const w = getCurrentWindow();
				unclose = await w.onCloseRequested((e) => {
					if (quitting || !dirtyIds.size) return;
					e.preventDefault();
					requestQuit(() => w.destroy());
				});
			});
		}
		const beforeUnload = (e: BeforeUnloadEvent) => {
			if (!isTauri() && dirtyIds.size) e.preventDefault();
		};
		window.addEventListener('beforeunload', beforeUnload);
		const onResize = () => {
			viewH = window.innerHeight;
			viewW = window.innerWidth;
			tick().then(renderNow);
		};
		window.addEventListener('resize', onResize);
		return () => {
			undrop?.();
			unclose?.();
			unopen?.();
			unbridge?.();
			window.removeEventListener('wheel', noZoom);
			mo.disconnect();
			window.removeEventListener('beforeunload', beforeUnload);
			ro.disconnect();
			window.removeEventListener('resize', onResize);
			cancelAnimationFrame(frame);
			renderer?.destroy();
		};
	});

	const zoomLabel = $derived(zoom === 'fit' ? 'Fit' : `${Math.round(zoom * 100)}%`);
	const tabs: { id: Tab; label: string; hint: string; icon: typeof Sun }[] = [
		{ id: 'grain', label: 'Grain', hint: 'Film grain', icon: CircleDotDashed },
		{ id: 'light', label: 'Light', hint: 'Exposure, contrast, clarity, sharpening and fade', icon: Sun },
		{ id: 'colour', label: 'Colour', hint: 'White balance, vibrance, saturation and tints', icon: PaintBucket },
		{ id: 'mixer', label: 'Mixer', hint: 'Adjust each colour on its own', icon: BlendIcon },
		{ id: 'glow', label: 'Effects', hint: 'Bloom, halation, light leaks and lens effects', icon: Orbit }
	];
</script>

<svelte:window
	onkeydown={(e) => onKey(e, true)}
	onkeyup={(e) => onKey(e, false)}
	onblur={() => (comparing = false)}
	oncontextmenu={(e) => {
		const t = e.target as HTMLElement;
		if (!(t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'text')) e.preventDefault();
	}}
	ondragstart={(e) => e.preventDefault()}
	ondragover={(e) => {
		e.preventDefault();
		if (e.dataTransfer?.types.includes('Files')) dropping = true;
	}}
	ondragleave={(e) => {
		if (!e.relatedTarget) dropping = false;
	}}
	ondrop={(e) => {
		e.preventDefault();
		dropping = false;
		if (e.dataTransfer?.files.length) openFiles(e.dataTransfer.files);
	}}
/>

<input
	bind:this={fileInput}
	type="file"
	accept="image/*"
	multiple
	hidden
	onchange={(e) => {
		if (e.currentTarget.files?.length) openFiles(e.currentTarget.files);
		e.currentTarget.value = '';
	}}
/>

<canvas bind:this={canvas} class="gl" aria-hidden="true"></canvas>

<div
	class="stage"
	role="application"
	aria-label="Photo"
	class:pannable={doc && zoom !== 'fit'}
	class:placing={(lockMode === 'placing' && showLoupe) || mixPicking}
	class:dragging
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={() => (dragging = false)}
	onpointercancel={() => (dragging = false)}
	onwheel={onWheel}
	ondblclick={onDoubleClick}
>
	{#if !doc}
		<div class="empty">
			{#if loading}
				<p>Opening…</p>
			{:else}
				<div class="starts">
					<button class="tile" onclick={openDialog}>
						<span class="swatch photo" style:background-image={recent[0]?.thumb ? `url(${recent[0].thumb})` : null}></span>
						<span class="cap"><span>Open photos</span><kbd>Ctrl O</kbd></span>
					</button>
					<button class="tile" onclick={() => (making = true)}>
						<span class="swatch canvas"></span>
						<span class="cap"><span>New canvas</span><kbd>Ctrl N</kbd></span>
					</button>
				</div>
				{#if recent.length}
					<ul class="recents" aria-label="Recent photos">
						{#each recent.slice(0, 6) as r (r.path)}
							<li>
								<button class="rthumb" data-keep-case title={r.name} onclick={() => openPaths([r.path])}>
									{#if r.thumb}<img src={r.thumb} alt={r.name} draggable="false" />{/if}
								</button>
								<button class="rx" aria-label="Remove {r.name} from recent" onclick={() => forget(r.path)}>
									<svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><path d="M1 1l6 6M7 1L1 7" stroke="currentColor" stroke-width="1.2" /></svg>
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			{/if}
			{#if error}<p class="error" role="alert">{error}</p>{/if}
		</div>
	{/if}
</div>

<TitleBar
	tabs={docs.map((d) => ({ id: d.id, name: d.name, dirty: dirtyIds.has(d.id) }))}
	active={activeId}
	onselect={activate}
	onclose={requestClose}
	onopen={openDialog}
	onnew={() => (making = true)}
	multi={docs.length > 1}
	canPaste={!!clipLook}
	oncopy={doc ? copySettings : undefined}
	onpaste={doc && clipLook ? () => pasteSettings() : undefined}
	onpasteall={doc && clipLook && docs.length > 1 ? () => pasteSettings(true) : undefined}
	onexportall={docs.length > 1 && isTauri() ? exportAll : undefined}
	exportFormat={format}
	onbeforeupdate={requestUpdate}
	bind:menuOpen
	onkeys={() => (editingKeys = true)}
	onexport={doc ? (f: Format) => { format = f; exportImage(); } : undefined}
>
	{#if doc}
		<ViewMenu bind:loupe={showLoupe} bind:histogram={showHisto} bind:clip={clipWarn} bind:mono={monoView} bind:split={splitView} bind:guides />
		<div class="seg" role="group" aria-label="Zoom">
			<button aria-pressed={zoom === 'fit'} onclick={() => zoomTo('fit')}>Fit</button>
			<button aria-pressed={zoom !== 'fit'} onclick={() => zoomTo(1)}>{zoom === 'fit' ? '100%' : zoomLabel}</button>
		</div>
		<button class="labelled" aria-pressed={cropping} onclick={() => (cropping ? applyCrop() : startCrop())}>
			<span>Crop</span>
		</button>
		<button
			class="labelled"
			aria-pressed={comparing}
			title="Hold to see the original"
			onpointerdown={() => (comparing = true)}
			onpointerup={() => (comparing = false)}
			onpointerleave={() => (comparing = false)}
		>
			<span>Compare</span>
		</button>
	{/if}
</TitleBar>

{#if doc && splitView && !cropping}
	<div
		class="split"
		style="left: {splitBox.left + splitAt * splitBox.width}px; top: {Math.max(42, splitBox.top)}px; height: {Math.min(window.innerHeight, splitBox.top + splitBox.height) - Math.max(42, splitBox.top)}px"
		role="slider"
		tabindex="0"
		aria-label="Before and after divider"
		aria-valuemin={0}
		aria-valuemax={100}
		aria-valuenow={Math.round(splitAt * 100)}
		onpointerdown={dragSplit}
		onkeydown={(e) => {
			if (e.key === 'ArrowLeft') splitAt = Math.max(0, splitAt - 0.02);
			if (e.key === 'ArrowRight') splitAt = Math.min(1, splitAt + 0.02);
		}}
	>
		<span class="split-line"></span>
		<span class="split-grip"><ChevronLeft size={14} strokeWidth={2.2} /><ChevronRight size={14} strokeWidth={2.2} /></span>
	</div>
{/if}

{#if doc && showLoupe && lockMode !== 'follow' && !cropping}
	<div class="lock-mark" class:placing={lockMode === 'placing'} bind:this={lockMark} aria-hidden="true"></div>
{/if}

{#if doc && guides !== 'off'}
	<div class="guides" bind:this={guidesEl} aria-hidden="true">
		<svg viewBox="0 0 100 100" preserveAspectRatio="none">
			{#if guides === 'thirds'}
				<path d="M33.333 0V100M66.667 0V100M0 33.333H100M0 66.667H100" />
			{:else if guides === 'golden'}
				<path d="M38.2 0V100M61.8 0V100M0 38.2H100M0 61.8H100" />
			{:else if guides === 'grid'}
				<path d="M16.667 0V100M33.333 0V100M50 0V100M66.667 0V100M83.333 0V100M0 16.667H100M0 33.333H100M0 50H100M0 66.667H100M0 83.333H100" />
			{:else}
				<path d="M50 0V100M0 50H100" />
			{/if}
		</svg>
	</div>
{/if}

{#if doc && cropping}
	<CropOverlay rect={cropRect} imgW={doc.width} imgH={doc.height} bind:crop={cropDraft} ratio={cropRatio} bind:armed={cropArmed} />
	<div class="cropbar" data-glass role="toolbar" aria-label="Crop" transition:fly={{ y: -6, duration: motion(140), easing: cubicOut }}>
		<div class="seg" role="group" aria-label="Aspect ratio">
			{#each RATIOS as o}
				<button aria-pressed={cropChoice === o.label} onclick={() => chooseRatio(o.label)}>{o.label}</button>
			{/each}
		</div>
		<div class="ratio" class:on={cropChoice === 'Custom'} role="group" aria-label="Custom ratio">
			<input aria-label="Ratio width" inputmode="decimal" placeholder="W" bind:value={ratioW} oninput={typeRatio} onfocus={() => (ratioBase = null)} onkeydown={ratioKey} />
			<span class="colon" aria-hidden="true">:</span>
			<input aria-label="Ratio height" inputmode="decimal" placeholder="H" bind:value={ratioH} oninput={typeRatio} onfocus={() => (ratioBase = null)} onkeydown={ratioKey} />
			<button
				class="flip"
				disabled={cropRatio === null || cropRatio === 1}
				aria-label={cropTall ? 'Make landscape' : 'Make portrait'}
				title={cropTall ? 'Landscape' : 'Portrait'}
				onclick={flipCrop}
			>
				{#if cropTall}<RectangleVertical size={16} strokeWidth={1.9} />{:else}<RectangleHorizontal size={16} strokeWidth={1.9} />{/if}
			</button>
		</div>
		<span class="sep" aria-hidden="true"></span>
		<button class="labelled" onclick={resetCrop} disabled={cropDraft.join() === '0,0,1,1'}>Reset</button>
		<button class="labelled" onclick={cancelCrop}>Cancel</button>
		<button class="done" onclick={applyCrop}>Done</button>
	</div>
{/if}

<Toasts />
<Tooltip />

{#if doc && (showLoupe || showHisto) && !loupeIn}
	<div class="inspector out" class:lifted={loupeDragging} role="presentation" bind:this={outEl} bind:offsetHeight={outH} style="left: {outPos.x}px; top: {outPos.y}px">
		{@render inspectorBody(0)}
	</div>
{/if}

{#snippet inspectorBody(slot: number)}
		{#if showHisto && (!loupeIn || histoInDock)}
			<div class="histo" data-glass={loupeIn ? undefined : ''}>
				<canvas bind:this={histCanvases[slot]}></canvas>
			</div>
		{/if}
		{#if showLoupe}
			<figure class="loupe" class:lifted={loupeDragging && loupeIn} onpointerdown={dragLoupe}>
				<div class="lens" bind:this={loupeEls[slot]} style:height={loupeIn ? `${lensH}px` : undefined}></div>
				<figcaption>
					{#each [1, 2, 4] as z}
						<button aria-pressed={loupeZoom === z} onclick={() => (loupeZoom = z)}>{z * 100}%</button>
					{/each}
					<button class="lock" aria-pressed={lockMode !== 'follow'} aria-label={lockMode === 'follow' ? 'Pin the preview' : 'Unpin the preview'} title={lockMode === 'follow' ? 'Pin to a spot, then click the photo' : 'Follow the pointer again'} onclick={toggleLock}>
						{#if lockMode !== 'follow'}<Lock size={14} strokeWidth={2} />{:else}<LockOpen size={14} strokeWidth={2} />{/if}
					</button>
				</figcaption>
			</figure>
		{/if}
{/snippet}


{#snippet subSeg(id: Tab)}
	<div class="seg fx-seg" role="group" aria-label="{tabs.find((t) => t.id === id)?.label} groups">
		{#each SUBS[id] ?? [] as g}
			<button aria-pressed={sub[id] === g.id} onclick={() => (sub[id] = g.id)}>
				{g.label}
				<span class="fx-dot" class:on={!sameLook(params, {}, g.keys)} aria-hidden="true"></span>
			</button>
		{/each}
	</div>
{/snippet}

{#snippet resetButton(id: Tab)}
	<button class="ghost" disabled={!changedTabs.has(id)} onclick={() => resetTab(id)}>
		Reset {tabs.find((t) => t.id === id)?.label.toLowerCase()}
	</button>
{/snippet}

{#if moving}
	{@const pin = moving.to[moving.win]}
	<div class="pin-zone left" class:on={pin.slot === 'full' && pin.side === 'left'} aria-hidden="true"></div>
	<div class="pin-zone right" class:on={pin.slot === 'full' && pin.side === 'right'} aria-hidden="true"></div>
	<div class="drop-label" style="transform: translate3d({Math.min(dragXY.x + 18, viewW - 170)}px, {Math.min(dragXY.y + 20, viewH - 40)}px, 0)" aria-hidden="true">{dragLabel}</div>
{/if}
{#each ghosts as g}
	<div class="snap-ghost" class:lead={g.lead} style={g.style} aria-hidden="true"></div>
{/each}
{#if loupeDrop}
	{@const r = loupeDrop}
	<div class="snap-ghost" style="left: {r.left}px; top: {r.top}px; width: {r.width}px; height: {r.height}px" aria-hidden="true"></div>
{/if}

<section
	class="dock vertical side-{dockSide}"
	class:pinned={shape.dock?.pinned}
	class:fill={shape.dock?.fill}
	class:follow={shape.dock?.follow}
	class:collapsed={dockShut}
	class:glide
	class:idle={!doc}
	inert={!doc}
	bind:this={dockEl}
	aria-label="Adjustments"
	data-glass
	data-drag
>
	<div class="dock-head" data-drag bind:offsetHeight={headH}>
		<div class="tabs" role="tablist" aria-label="Adjustments" data-drag>
			{#each tabs as t}
				<button
					role="tab"
					aria-selected={tab === t.id}
					aria-label={t.label}
					title={t.label}
					class:changed={changedTabs.has(t.id)}
					onclick={() => {
						tab = t.id;
						if (collapsed) foldDock();
					}}
				>
					<t.icon size={20} strokeWidth={1.8} />
					<span>{t.label}</span>
				</button>
			{/each}
		</div>
		<div class="tools" data-drag>
			<button class="icon" aria-label="Undo" title="Undo" disabled={!canUndo} onclick={undo}>
				<Undo2 size={18} strokeWidth={1.9} />
			</button>
			<button class="icon" aria-label="Redo" title="Redo" disabled={!canRedo} onclick={redo}>
				<Redo2 size={18} strokeWidth={1.9} />
			</button>
		</div>
		<button class="icon chev-btn grip" aria-label="Move adjustments" title={`Drag to move, click to ${dockShut ? 'show' : 'hide'}`} onpointerdown={(e) => dragWin(e, 'dock', foldDock)} onclick={(e) => e.detail === 0 && foldDock()}>
			<GripVertical size={18} strokeWidth={1.9} />
		</button>
	</div>

	{#if !dockShut}
		<div class="dock-body" data-drag data-scroll class:fade-top={fadeTop} class:fade-bottom={fadeBottom} bind:this={bodyEl} onscroll={updateFade} style:height="{bodyH}px" transition:slide={{ duration: motion(160), easing: cubicOut }}>
			<div class="panels" data-drag>
				<div class="panel" data-drag class:on={tab === 'light'} bind:offsetHeight={panelH.light} role="tabpanel" aria-label={tabs.find((t) => t.id === 'light')?.label} inert={tab !== 'light'}>
					{@render subSeg('light')}
					{#if sub.light === 'tone'}
						<Slider label="Exposure" bind:value={params.exposure} min={-3} max={3} step={0.05} digits={2} reset={0} />
						<Slider label="Contrast" bind:value={params.contrast} min={-100} max={100} reset={0} />
						<Slider label="Highlights" bind:value={params.highlights} min={-100} max={100} reset={0} />
						<Slider label="Shadows" bind:value={params.shadows} min={-100} max={100} reset={0} />
						<Slider label="Whites" bind:value={params.whites} min={-100} max={100} reset={0} />
						<Slider label="Blacks" bind:value={params.blacks} min={-100} max={100} reset={0} />
					{:else}
						<Slider label="Clarity" bind:value={params.clarity} min={-100} max={100} reset={0} hint="Local contrast in midtones" />
						<Slider label="Sharpen" bind:value={params.sharpen} min={0} max={100} reset={0} />
						<Slider label="Fade" bind:value={params.fade} min={0} max={100} reset={0} hint="Lifts the blacks, like a faded print" />
					{/if}
				</div>
				<div class="panel" data-drag class:on={tab === 'colour'} bind:offsetHeight={panelH.colour} role="tabpanel" aria-label={tabs.find((t) => t.id === 'colour')?.label} inert={tab !== 'colour'}>
					<Slider label="Temperature" track="linear-gradient(to right, #3f6fc4, #8f9aa6 50%, #d6a93a)" bind:value={params.temperature} min={-100} max={100} reset={0} hint="Cooler to warmer" />
					<Slider label="Tint" track="linear-gradient(to right, #4f9a4a, #9a949c 50%, #b54fae)" bind:value={params.tint} min={-100} max={100} reset={0} hint="Greener to more magenta" />
					<Slider label="Vibrance" track="linear-gradient(to right, #6f6f6f, #8a8a8a 50%, #c9823c)" bind:value={params.vibrance} min={-100} max={100} reset={0} hint="Boosts muted colours more than strong ones" />
					<Slider label="Saturation" track="linear-gradient(to right, #6f6f6f, #8a8a8a 50%, #c44a3a 70%, #3f6fc4)" bind:value={params.saturation} min={-100} max={100} reset={0} />
					<Tint label="Shadow tint" bind:color={params.shadowTint} bind:amount={params.shadowTintAmount}
						resetColor={DEFAULTS.shadowTint} hint="Tints the dark parts of the photo" />
					<Tint label="Highlight tint" bind:color={params.highlightTint} bind:amount={params.highlightTintAmount}
						resetColor={DEFAULTS.highlightTint} hint="Tints the bright parts of the photo" />
				</div>
				<div class="panel" data-drag class:on={tab === 'mixer'} bind:offsetHeight={panelH.mixer} role="tabpanel" aria-label={tabs.find((t) => t.id === 'mixer')?.label} inert={tab !== 'mixer'}>
					<Mixer bind:mixer={params.mixer} bind:band={mixBand} bind:hover={mixHover} bind:picking={mixPicking} />
				</div>
				<div class="panel" data-drag class:on={tab === 'glow'} bind:offsetHeight={panelH.glow} role="tabpanel" aria-label={tabs.find((t) => t.id === 'glow')?.label} inert={tab !== 'glow'}>
					{@render subSeg('glow')}
					{#if sub.glow === 'glow'}
						<Slider label="Bloom" bind:value={params.bloom} min={0} max={100} reset={0} hint="Soft light spilling from bright areas" />
						<Slider label="Halation" bind:value={params.halation} min={0} max={100} reset={0} hint="Red-orange glow around highlights, like film" />
						<Slider label="Size" bind:value={params.glowSize} min={0} max={100} reset={50} hint="How far bloom and halation spread" />
						<Slider label="Threshold" bind:value={params.glowThreshold} min={0} max={100} reset={55} hint="How bright light must be to glow" />
					{:else if sub.glow === 'leak'}
						<Slider label="Amount" bind:value={params.leak} min={0} max={100} reset={0} hint="Warm light bleeding in from the edge" />
						<Slider label="Position" bind:value={params.leakPosition} min={0} max={100} reset={12} hint="Where around the frame the leak comes from" />
					{:else}
						<Slider label="Chromatic aberration" bind:value={params.aberration} min={0} max={100} reset={0} hint="Red and blue fringes toward the edges" />
						<Slider label="Edge softness" bind:value={params.edgeSoftness} min={0} max={100} reset={0} hint="Lens blur toward the corners" />
						<Slider label="Fisheye" bind:value={params.fisheye} min={0} max={100} reset={0} hint="Bulges the middle like a wide lens" />
						<Slider label="Vignette" bind:value={params.vignette} min={-100} max={100} reset={0} hint="Darkens or lightens the corners" />
					{/if}
				</div>
				<div class="panel" data-drag class:on={tab === 'grain'} bind:offsetHeight={panelH.grain} role="tabpanel" aria-label={tabs.find((t) => t.id === 'grain')?.label} inert={tab !== 'grain'}>
					{@render subSeg('grain')}
					{#if sub.grain === 'texture'}
					<Slider label="Amount" bind:value={params.amount} min={0} max={100} reset={DEFAULTS.amount} />
					<Slider label="Size" bind:value={params.size} min={0.5} max={12} step={0.1} digits={1} unit=" px" reset={DEFAULTS.size}
						hint="Size of one grain clump in image pixels" />
					<Slider label="Roughness" bind:value={params.roughness} min={0} max={100} reset={DEFAULTS.roughness}
						hint="From even and fine to clumpy and irregular" />
					<Slider label="Softness" bind:value={params.softness} min={0} max={100} reset={DEFAULTS.softness}
						hint="Softer, blurrier clumps, like motion picture film" />
					<Slider label="Colour" bind:value={params.color} min={0} max={100} reset={DEFAULTS.color}
						hint="From mono grain to separate grain in each colour" />
					<Tint label="Tint" bind:color={params.grainTint} bind:amount={params.grainTintAmount}
						resetColor={DEFAULTS.grainTint} hint="Gives the grain itself a colour" />
					{:else}
					<Slider label="In shadows" bind:value={params.grainShadows} min={0} max={200} unit="%" reset={DEFAULTS.grainShadows} hint="How strong the grain is in dark areas" />
					<Slider label="In midtones" bind:value={params.grainMidtones} min={0} max={200} unit="%" reset={DEFAULTS.grainMidtones} />
					<Slider label="In highlights" bind:value={params.grainHighlights} min={0} max={200} unit="%" reset={DEFAULTS.grainHighlights} />
					{/if}
				</div>
			</div>
		</div>
		{#if (showLoupe || histoInDock) && loupeIn}
			<div class="inspector" bind:offsetHeight={inspH} data-drag transition:slide|global={{ duration: motion(160), easing: cubicOut }}>
				{@render inspectorBody(1)}
			</div>
		{/if}

		<div class="dock-foot" data-drag transition:slide={{ duration: motion(160), easing: cubicOut }}>
			<button class="ghost" disabled={!layersDirty} onclick={resetLayer}>{pickedLayers.length > 1 ? 'Reset layers' : 'Reset layer'}</button>
			{@render resetButton(tab)}
			{#if tab === 'grain'}
				<button class="ghost push" disabled={!pickedLayers.some((l) => l.params.amount)} onclick={newPattern}>New pattern</button>
			{/if}
		</div>
	{/if}
</section>

<section
	class="layer-panel side-{places.layers.side}"
	class:pinned={shape.layers?.pinned}
	class:fill={layersFill}
	class:follow={shape.layers?.follow}
	class:glide
	class:idle={!doc}
	inert={!doc}
	bind:this={layerEl}
	aria-label="Layers"
	data-glass
	data-drag
>
		<Layers
			layers={stack.layers}
			selected={layer.id}
			selectedIds={picked}
			collapsed={layersShut}
			onfold={foldLayers}
			ongrip={(e) => dragWin(e, 'layers', foldLayers)}
			onselect={selectLayer}
			onadd={() => addLayer()}
			onduplicate={duplicateLayer}
			ondelete={deleteLayer}
			onrename={(id, name) => updateLayer(id, { name })}
			ontoggle={(id, hidden) => updateLayer(id, { hidden })}
			load={layerLoad}
			onsweep={(on) => {
				commitHistory();
				holdHistory = on;
			}}
			onmove={(id, to) => moveLayer(id, to)}
		>
			{#snippet head()}
				<Presets
					user={userPresets}
					current={currentPreset}
					onapply={applyPreset}
					onsave={savePreset}
					onimport={importPreset}
					ondelete={deletePreset}
					onreset={resetLayer}
					onpreview={(p) => (lookPreview = p)}
				/>
			{/snippet}
			{#snippet controls()}
				<Blend bare label="Blend" bind:value={layer.mode} onpreview={(v) => (blendPreview = v === null ? null : { id: layer.id, v })} />
				<Scrub label="Opacity" bind:value={layer.opacity} />
			{/snippet}
		</Layers>
</section>

{#if editingKeys}
	<Keys onclose={() => (editingKeys = false)} />
{/if}

{#if making}
	<NewCanvas max={renderer?.maxSize ?? 4096} oncreate={createCanvas} oncancel={() => (making = false)} />
{/if}

{#if confirm}
	<Confirm title={confirm.title} body={confirm.body} actions={confirm.actions} oncancel={() => { confirm = null; confirmDone?.(); confirmDone = null; }} />
{/if}

{#if dropping}
	<div class="drop" aria-hidden="true"><p data-glass>Drop to open {docs.length ? 'in new tabs' : ''}</p></div>
{/if}

<style>
	.gl {
		position: fixed;
		inset: 0;
		width: 100vw;
		height: 100vh;
		pointer-events: none;
	}
	.stage {
		position: fixed;
		inset: 0;
		touch-action: none;
	}
	.stage.pannable {
		cursor: grab;
	}
	.stage.dragging {
		cursor: grabbing;
	}
	.empty {
		position: absolute;
		inset: 42px 0 0 0;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 28px;
		text-align: center;
	}
	.empty p {
		margin: 0;
		color: var(--ink-2);
	}
	.starts {
		display: flex;
		gap: 16px;
	}
	.tile {
		display: grid;
		gap: 0;
		width: 248px;
		padding: 10px;
		border: 0;
		border-radius: 20px;
		background: rgb(255 255 255 / 0.035);
		color: var(--ink-2);
		text-align: left;
		transition: background-color 0.12s ease-out;
	}
	.tile:hover,
	.tile:focus-visible {
		background: rgb(255 255 255 / 0.08);
		color: var(--ink);
	}
	.swatch {
		position: relative;
		display: block;
		aspect-ratio: 4 / 3;
		border-radius: 10px;
		overflow: hidden;
		background-color: #262626;
		background-size: cover;
		background-position: center;
		filter: brightness(0.8);
	}
	.tile:hover .swatch {
		filter: none;
	}
	.swatch::after {
		content: '';
		position: absolute;
		inset: 0;
		background-image: var(--noise);
		background-size: 160px 160px;
		mix-blend-mode: overlay;
		opacity: 0.55;
	}
	.swatch.canvas {
		background-color: #2b2b2b;
		background-image: conic-gradient(#333 25%, #262626 0 50%, #333 0 75%, #262626 0);
		background-size: 16px 16px;
	}
	.cap {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 12px 6px 4px;
		font-weight: 520;
		font-variation-settings: 'wght' 520;
	}
	.recents {
		display: grid;
		grid-template-columns: repeat(6, 1fr);
		gap: 2px;
		width: 498px;
		margin: -12px 0 0;
		padding: 0;
		list-style: none;
	}
	.recents li {
		position: relative;
	}
	.rthumb {
		display: block;
		width: 100%;
		aspect-ratio: 4 / 3;
		padding: 3px;
		border: 0;
		border-radius: 11px;
		background: none;
		transition: background-color 0.12s ease-out;
	}
	.rthumb:hover,
	.rthumb:focus-visible {
		outline: none;
		background: rgb(255 255 255 / 0.08);
	}
	.rthumb img {
		display: block;
		width: 100%;
		height: 100%;
		border-radius: 8px;
		object-fit: cover;
		background: #262626;
		opacity: 0.7;
	}
	.rthumb:hover img,
	.rthumb:focus-visible img {
		opacity: 1;
	}
	.rx {
		position: absolute;
		top: 7px;
		right: 7px;
		display: grid;
		place-items: center;
		width: 18px;
		height: 18px;
		padding: 0;
		border: 0;
		border-radius: 5px;
		background: rgb(20 20 20 / 0.75);
		color: var(--ink-2);
		opacity: 0;
	}
	.recents li:hover .rx,
	.rx:focus-visible {
		opacity: 1;
	}
	.rx:hover {
		color: var(--ink);
	}
	.cap kbd {
		padding: 2px 6px;
		border-radius: 6px;
		background: rgb(255 255 255 / 0.06);
		color: var(--ink-3);
		font: inherit;
		font-size: 12px;
		font-weight: 500;
		font-variation-settings: 'wght' 500;
	}
	.error {
		color: #f2a99a;
		max-width: 52ch;
	}
	.drop {
		position: fixed;
		inset: 42px 0 0 0;
		display: grid;
		place-items: center;
		background: rgb(10 10 10 / 0.45);
		pointer-events: none;
		z-index: 30;
	}
	.drop p {
		position: relative;
		padding: 12px 22px;
		border-radius: 999px;
		background: var(--glass);
		backdrop-filter: blur(20px);
		-webkit-backdrop-filter: blur(20px);
	}

	.inspector {
		flex: none;
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px 22px 0;
	}
	.inspector.out {
		position: fixed;
		width: 280px;
		padding: 0;
		z-index: 30;
	}
	.inspector.out.lifted {
		z-index: 41;
		opacity: 0.92;
	}
	.inspector.out.lifted .loupe {
		cursor: grabbing;
		box-shadow: 0 0 0 var(--stroke) var(--line), 0 30px 80px rgb(0 0 0 / 0.55);
	}
	.inspector.out .histo {
		border-radius: 16px;
		background: var(--glass);
		border: var(--stroke) solid var(--line);
	}
	.inspector.out .loupe figcaption {
		padding: 6px 8px 8px;
		background: var(--glass);
		border-radius: 0 0 16px 16px;
	}
	.inspector.out .loupe {
		border-radius: 16px;
		box-shadow: 0 0 0 var(--stroke) var(--line), 0 18px 50px rgb(0 0 0 / 0.35);
	}
	.histo {
		position: relative;
		height: 84px;
		padding: 8px;
		border-radius: 12px;
		background: rgb(255 255 255 / 0.05);
	}
	.histo canvas {
		display: block;
		width: 100%;
		height: 100%;
		border-radius: 6px;
	}
	.guides {
		position: fixed;
		left: 0;
		top: 0;
		pointer-events: none;
		z-index: 1;
	}
	.guides svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.guides path {
		fill: none;
		stroke: rgb(255 255 255 / 0.4);
		stroke-width: 2;
		vector-effect: non-scaling-stroke;
		filter: drop-shadow(0 0 1px rgb(0 0 0 / 0.6));
	}
	.loupe {
		position: relative;
		margin: 0;
		border-radius: 12px;
		overflow: hidden;
	}
	.lens {
		width: 100%;
		height: 200px;
	}
	.loupe figcaption {
		display: flex;
		gap: 2px;
		padding: 8px 0 0;
	}
	.loupe figcaption button {
		border: 0;
		background: none;
		color: var(--ink-2);
		font-size: 12px;
		padding: 2px 7px;
		border-radius: 5px;
		font-variant-numeric: tabular-nums;
	}
	.loupe figcaption .lock {
		display: grid;
		place-items: center;
		width: 26px;
		padding: 0;
	}
	.lock-mark {
		position: fixed;
		left: 0;
		top: 0;
		z-index: 1;
		border: 2px solid rgb(255 255 255 / 0.85);
		border-radius: 4px;
		box-shadow: 0 0 0 1px rgb(0 0 0 / 0.35);
		pointer-events: none;
	}
	.lock-mark.placing {
		border-style: dashed;
	}
	.stage.placing {
		cursor: crosshair;
	}
	.loupe figcaption button[aria-pressed='true'] {
		color: var(--ink);
		background: rgb(255 255 255 / 0.12);
	}

	.dock {
		position: fixed;
		z-index: 2;
		left: 20px;
		right: 20px;
		bottom: 20px;
		max-width: 1140px;
		margin: 0 auto;
		border-radius: 20px;
		background: var(--glass);
		backdrop-filter: blur(20px) saturate(1.35);
		-webkit-backdrop-filter: blur(20px) saturate(1.35);
		border: var(--stroke) solid var(--line);
		box-shadow: 0 24px 60px rgb(0 0 0 / 0.4);
		container: dock / inline-size;
		--hx: 0px;
		--hy: 0px;
		--hw: 0px;
		--hh: 0px;
		--hole: linear-gradient(#000, #000);
		mask-image: linear-gradient(#000, #000), var(--hole);
		mask-size: 100000px 100000px, var(--hw) var(--hh);
		mask-position: -50000px -50000px, var(--hx) var(--hy);
		mask-repeat: no-repeat;
		mask-composite: exclude;
		mask-clip: no-clip;
	}
	.dock.idle {
		opacity: 0;
		visibility: hidden;
	}
	.dock {
		transition:
			opacity 0.16s ease-out,
			visibility 0s;
	}
	.dock :global(:not([data-drag])) {
		cursor: default;
	}
	:global(.moving) {
		cursor: grabbing;
		opacity: 0.88;
		box-shadow: 0 30px 80px rgb(0 0 0 / 0.55);
		z-index: 40;
	}
	.loupe.lifted {
		position: relative;
		z-index: 40;
		opacity: 0.92;
		box-shadow: 0 30px 80px rgb(0 0 0 / 0.55);
		cursor: grabbing;
	}
	.loupe {
		cursor: grab;
	}
	.pin-zone {
		position: fixed;
		top: 42px;
		bottom: 0;
		width: 96px;
		z-index: 1;
		pointer-events: none;
		background: rgb(255 255 255 / 0.03);
		transition: background-color 0.12s ease-out;
		animation: ghost-in 0.12s ease-out;
	}
	.pin-zone.left {
		left: 0;
	}
	.pin-zone.right {
		right: 0;
	}
	.pin-zone.on {
		background: rgb(255 255 255 / 0.07);
	}
	.drop-label {
		position: fixed;
		left: 0;
		top: 0;
		z-index: 80;
		padding: 6px 11px;
		border-radius: 10px;
		background: rgb(56 56 56);
		color: var(--ink);
		font-size: 13px;
		white-space: nowrap;
		pointer-events: none;
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.4);
	}
	.snap-ghost.lead {
		border-color: rgb(255 255 255 / 0.55);
		background: rgb(255 255 255 / 0.1);
	}
	.snap-ghost {
		position: fixed;
		z-index: 2;
		border-radius: 20px;
		border: 1px solid rgb(255 255 255 / 0.4);
		background: rgb(255 255 255 / 0.07);
		pointer-events: none;
		transition:
			top 0.14s cubic-bezier(0.2, 0.8, 0.2, 1),
			bottom 0.14s cubic-bezier(0.2, 0.8, 0.2, 1),
			left 0.14s cubic-bezier(0.2, 0.8, 0.2, 1),
			right 0.14s cubic-bezier(0.2, 0.8, 0.2, 1),
			width 0.14s cubic-bezier(0.2, 0.8, 0.2, 1),
			height 0.14s cubic-bezier(0.2, 0.8, 0.2, 1);
		animation: ghost-in 0.12s ease-out;
	}
	@keyframes ghost-in {
		from {
			opacity: 0;
		}
	}
	.dock-head {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 11px 12px 11px 11px;
	}
	.tools {
		display: flex;
		align-items: center;
		gap: 2px;
		margin-left: auto;
	}

	.dock.vertical {
		top: 62px;
		bottom: auto;
		width: 348px;
		max-width: none;
		margin: 0;
		display: flex;
		flex-direction: column;
	}
	.dock.glide,
	.layer-panel.glide {
		transition:
			top 0.16s cubic-bezier(0.2, 0.8, 0.2, 1),
			height 0.16s cubic-bezier(0.2, 0.8, 0.2, 1),
			opacity 0.16s ease-out,
			visibility 0s;
	}
	.dock.vertical.pinned,
	.layer-panel.pinned {
		border-radius: 0;
		box-shadow: none;
		border-color: transparent;
	}
	.dock.vertical.pinned.side-left,
	.layer-panel.pinned.side-left {
		left: 0;
		border-right-color: var(--rule);
	}
	.dock.vertical.pinned.side-right,
	.layer-panel.pinned.side-right {
		right: 0;
		border-left-color: var(--rule);
	}
	.dock.vertical.pinned.follow,
	.layer-panel.pinned.follow {
		border-top-color: var(--rule);
	}
	.dock.fill .dock-body {
		flex: 1 1 auto;
		height: auto !important;
	}
	.layer-panel.fill {
		display: flex;
		flex-direction: column;
	}
	.layer-panel.fill > :global(.layers) {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.layer-panel.fill > :global(.layers > .body) {
		flex: 1;
		min-height: 0;
		grid-template-rows: auto minmax(0, 1fr);
	}
	.layer-panel.fill :global(.list) {
		max-height: none;
		align-content: start;
	}
	.layer-panel {
		position: fixed;
		z-index: 2;
		top: 62px;
		--hx: 0px;
		--hy: 0px;
		--hw: 0px;
		--hh: 0px;
		--hole: linear-gradient(#000, #000);
		mask-image: linear-gradient(#000, #000), var(--hole);
		mask-size: 100000px 100000px, var(--hw) var(--hh);
		mask-position: -50000px -50000px, var(--hx) var(--hy);
		mask-repeat: no-repeat;
		mask-composite: exclude;
		mask-clip: no-clip;
		width: 348px;
		border-radius: 20px;
		background: var(--glass);
		border: var(--stroke) solid var(--line);
		box-shadow: 0 24px 60px rgb(0 0 0 / 0.4);
		transition: opacity 0.16s ease-out, visibility 0s;
	}
	.layer-panel.idle {
		opacity: 0;
		visibility: hidden;
	}
	.layer-panel.side-left {
		left: 20px;
	}
	.layer-panel.side-right {
		right: 20px;
	}
	.layer-panel :global(:not([data-drag])) {
		cursor: default;
	}
	.dock .grip,
	.layer-panel :global(.chev) {
		cursor: grab;
		touch-action: none;
	}
	:global(html.grabbing),
	:global(html.grabbing *) {
		cursor: grabbing !important;
		user-select: none;
	}
	.dock-foot .push {
		margin-left: auto;
	}
	.dock-foot .ghost {
		padding: 0 11px;
	}
	.dock-foot {
		flex: none;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		min-height: 62px;
		padding: 13px 18px 14px;
		border-top: var(--stroke) solid var(--line);
	}
	.dock.side-left {
		right: auto;
	}
	.dock.side-right {
		left: auto;
	}
	.vertical .dock-head {
		display: grid;
		grid-template-columns: 1fr auto auto;
		grid-template-areas: 'tabs tools chev';
		gap: 8px 4px;
		padding: 9px 9px 8px;
	}
	.vertical .dock-head > :global(.presets) {
		grid-area: presets;
		min-width: 0;
	}
	.vertical .tools {
		grid-area: tools;
		margin: 0;
	}
	.vertical .chev-btn {
		grid-area: chev;
	}
	.vertical .tabs {
		grid-area: tabs;
		justify-content: space-between;
		gap: 2px;
		margin-right: 10px;
		padding: 3px;
		border-radius: 13px;
		background: rgb(255 255 255 / 0.04);
	}
	.vertical .tabs button {
		height: 34px;
	}
	.vertical .tools {
		gap: 0;
	}
	.vertical .tools .icon {
		color: var(--ink-3);
	}
	.vertical .tools .icon:not(:disabled):hover {
		color: var(--ink);
	}
	.vertical .tabs button span {
		display: none;
	}
	.vertical .tabs button {
		flex: 1;
		padding: 0;
	}
	.vertical .dock-body {
		flex: 0 1 auto;
		min-height: 0;
		overflow-y: auto;
		scrollbar-width: none;
		overscroll-behavior: contain;
		--ft: 0px;
		--fb: 0px;
		mask-image: linear-gradient(transparent, #000 var(--ft), #000 calc(100% - var(--fb)), transparent);
	}
	.vertical .dock-body::-webkit-scrollbar {
		display: none;
	}
	.vertical .dock-body.fade-top {
		--ft: 40px;
	}
	.vertical .dock-body.fade-bottom {
		--fb: 40px;
	}
	.dock.vertical:not(.collapsed) .dock-head {
		border-bottom: var(--stroke) solid var(--line);
	}
	.vertical .panel {
		grid-template-columns: 1fr;
		padding: 22px 22px 22px;
		gap: 22px;
	}
	.sep {
		flex: none;
		width: 2px;
		height: 20px;
		margin: 0 2px;
		background: var(--rule);
	}
	.tabs {
		display: flex;
		gap: 4px;
	}
	.tabs button {
		position: relative;
		display: flex;
		align-items: center;
		gap: 8px;
		height: 38px;
		min-width: 40px;
		justify-content: center;
		border: 0;
		background: none;
		color: var(--ink-2);
		padding: 0 11px 0 9px;
		border-radius: 10px;
		white-space: nowrap;
		font-weight: 520;
		font-variation-settings: 'wght' 520;
	}
	.tabs button:hover {
		color: var(--ink);
		background: rgb(255 255 255 / 0.04);
	}
	.tabs button[aria-selected='true'] {
		color: var(--ink);
		background: rgb(255 255 255 / 0.1);
	}
	.collapsed .tabs button[aria-selected='true'] {
		background: none;
	}
	.tabs button.changed::after {
		content: '';
		position: absolute;
		top: 6px;
		right: 6px;
		width: 5px;
		height: 5px;
		border-radius: 50%;
		corner-shape: round;
		background: var(--ink-2);
	}
	.tabs button[aria-selected='true'].changed::after {
		background: var(--ink);
	}
	.seg {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		padding: 3px;
		border-radius: 9px;
		background: rgb(255 255 255 / 0.06);
	}
	.seg button {
		border: 0;
		background: none;
		height: 24px;
		min-width: 46px;
		padding: 0 9px;
		border-radius: 6px;
		font-variant-numeric: tabular-nums;
		color: var(--ink-2);
		font-size: 12px;
		font-weight: 500;
		font-variation-settings: 'wght' 500;
		letter-spacing: 0.02em;
	}
	.seg button:hover {
		color: var(--ink);
	}
	.seg button[aria-pressed='true'] {
		color: var(--ink);
		background: rgb(255 255 255 / 0.1);
	}
	.labelled {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		height: 34px;
		padding: 0 12px 0 10px;
		border: 0;
		border-radius: 10px;
		background: none;
		color: var(--ink-2);
		font-weight: 520;
		font-variation-settings: 'wght' 520;
		white-space: nowrap;
	}
	:global(.titlebar) .labelled {
		height: 30px;
		border-radius: 8px;
		padding: 0 10px 0 8px;
	}
	.labelled:hover {
		color: var(--ink);
		background: rgb(255 255 255 / 0.06);
	}
	.labelled[aria-pressed='true'] {
		color: var(--ink);
		background: rgb(255 255 255 / 0.1);
	}
	.labelled:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 0;
	}
	.icon {
		display: grid;
		place-items: center;
		flex: none;
		width: 34px;
		height: 34px;
		padding: 0;
		border: 0;
		border-radius: 10px;
		background: none;
		color: var(--ink-2);
	}
	:global(.titlebar) .icon {
		width: 32px;
		height: 30px;
		border-radius: 8px;
	}
	.icon:disabled {
		opacity: 0.35;
	}
	.icon:hover:not(:disabled) {
		color: var(--ink);
		background: rgb(255 255 255 / 0.06);
	}
	.fx-seg {
		display: flex;
		grid-column: 1 / -1;
		width: min(100%, 420px);
	}
	.fx-seg button {
		position: relative;
		flex: 1 1 0;
		min-width: 0;
		padding: 0 12px;
		height: 30px;
		font-size: 14px;
	}
	.fx-dot {
		display: none;
		position: absolute;
		top: 6px;
		right: 7px;
		width: 5px;
		height: 5px;
		border-radius: 50%;
		corner-shape: round;
		background: var(--ink-2);
	}
	.fx-dot.on {
		display: block;
	}
	.icon:focus-visible,
	.tabs button:focus-visible,
	.seg button:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 0;
	}
	.split {
		position: fixed;
		z-index: 1;
		width: 28px;
		margin-left: -14px;
		cursor: ew-resize;
		touch-action: none;
		outline: none;
	}
	.split-line {
		position: absolute;
		left: 13px;
		top: 0;
		bottom: 0;
		width: 2px;
		background: rgb(255 255 255 / 0.85);
	}
	.split-grip {
		position: absolute;
		left: 50%;
		top: 50%;
		display: flex;
		align-items: center;
		width: 28px;
		height: 36px;
		margin: -18px 0 0 -14px;
		justify-content: center;
		border-radius: 10px;
		background: #dcdcdc;
		color: #161616;
	}
	.split-grip :global(svg) {
		margin: 0 -3px;
	}
	.split:focus-visible .split-grip {
		outline: 2px solid var(--focus);
		outline-offset: 0;
	}
	.cropbar {
		position: fixed;
		top: 54px;
		left: 0;
		right: 0;
		width: fit-content;
		margin: 0 auto;
		z-index: 6;
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 6px;
		border-radius: 15px;
		background: var(--glass);
		backdrop-filter: blur(20px) saturate(1.35);
		-webkit-backdrop-filter: blur(20px) saturate(1.35);
		border: var(--stroke) solid var(--line);
		box-shadow: 0 20px 50px rgb(0 0 0 / 0.4);
		white-space: nowrap;
	}
	.cropbar .labelled {
		height: 30px;
		border-radius: 9px;
		padding: 0 11px;
	}
	.cropbar .labelled:disabled,
	.cropbar .icon:disabled {
		opacity: 0.35;
	}
	.cropbar .icon {
		width: 32px;
		height: 30px;
		border-radius: 9px;
	}
	.ratio {
		display: flex;
		align-items: center;
		gap: 0;
		height: 30px;
		padding: 0 3px;
		border-radius: 9px;
		background: rgb(255 255 255 / 0.055);
		color: var(--ink-3);
	}
	.ratio input {
		flex: none;
		width: 38px;
		height: 24px;
		padding: 0;
		border: 0;
		border-radius: 6px;
		background: none;
		text-align: center;
		color: var(--ink-2);
		font: inherit;
		font-variant-numeric: tabular-nums;
		outline: none;
	}
	.ratio input::placeholder {
		color: var(--ink-3);
	}
	.ratio .colon {
		flex: none;
		width: 8px;
		text-align: center;
	}
	.ratio input:hover {
		background: rgb(255 255 255 / 0.06);
	}
	.ratio input:focus {
		background: rgb(255 255 255 / 0.1);
		color: var(--ink);
	}
	.ratio.on input {
		color: var(--ink);
	}
	.ratio .flip {
		flex: none;
		display: grid;
		place-items: center;
		width: 26px;
		height: 24px;
		margin-left: 3px;
		padding: 0;
		border: 0;
		border-radius: 6px;
		background: none;
		color: var(--ink-2);
	}
	.ratio .flip:hover:not(:disabled) {
		color: var(--ink);
		background: rgb(255 255 255 / 0.08);
	}
	.ratio .flip:disabled {
		opacity: 0.35;
	}
	.done {
		height: 30px;
		padding: 0 14px;
		border: 0;
		border-radius: 9px;
		background: var(--ink);
		color: #161616;
		font-weight: 600;
		font-variation-settings: 'wght' 600;
	}
	.done:hover {
		background: #fff;
	}
	.ghost {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		white-space: nowrap;
		height: 36px;
		border: 0;
		background: rgb(255 255 255 / 0.06);
		border-radius: 10px;
		padding: 0 14px 0 11px;
		color: var(--ink-2);
		font-weight: 500;
		font-variation-settings: 'wght' 500;
	}
	.ghost:hover:not(:disabled) {
		color: var(--ink);
		background: rgb(255 255 255 / 0.1);
	}
	.ghost:disabled {
		opacity: 0.4;
	}

	.dock-body {
		overflow: hidden;
		transition: height 0.1s cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.panels {
		position: relative;
		overflow: clip;
	}
	.panel {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
		gap: 28px 40px;
		align-content: start;
		padding: 22px 26px 24px;
		visibility: hidden;
	}
	.panel.on {
		position: relative;
		visibility: visible;
	}

	@container dock (max-width: 1110px) {
		.tabs button span {
			display: none;
		}
		.tabs button {
			padding: 0 9px;
		}
	}
	@media (max-width: 980px) {
		:global(.titlebar) .labelled:not([title^='Hold']) span {
			display: none;
		}
	}
	@media (max-width: 900px) {
		.dock-head {
			flex-wrap: wrap;
			row-gap: 6px;
		}
	}
</style>
