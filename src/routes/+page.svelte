<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { GrainRenderer, type View, type Glass } from '#lib/grain/renderer.ts';
	import {
		Sun, Blend as BlendIcon, PaintBucket, Orbit, CircleDotDashed, Lock, LockOpen,
		RectangleHorizontal, RectangleVertical, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, Undo2, Redo2, RotateCcw
	} from '@lucide/svelte';
	import ViewMenu, { GUIDES, type Guides } from '#lib/ui/ViewMenu.svelte';
	import Confirm, { type Action } from '#lib/ui/Confirm.svelte';
	import Toasts from '#lib/ui/Toasts.svelte';
	import { toast, motion } from '#lib/toast.svelte.ts';
	import { slide, fade, fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import {
		DEFAULTS, BUILT_IN, STOCK_KEYS, BANDS, fresh, applyLook, toLook, sameLook, loadUserPresets, storeUserPresets,
		type GrainParams, type Look, type UserPreset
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
	import NewCanvas from '#lib/ui/NewCanvas.svelte';
	import Blend, { BLEND_MODES } from '#lib/ui/Blend.svelte';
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
		params: GrainParams;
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
	let loupeEl = $state<HTMLDivElement>();
	let fileInput: HTMLInputElement;

	let renderer = $state.raw<GrainRenderer | null>(null);

	let docs = $state.raw<Doc[]>([]);
	let activeId = $state<number | null>(null);
	let nextId = 1;
	const doc = $derived(docs.find((d) => d.id === activeId) ?? null);

	let params = $state<GrainParams>(fresh());
	let userPresets = $state<UserPreset[]>([]);
	let recent = $state<Recent[]>([]);

	let error = $state('');
	let loading = $state(0);

	type Tab = 'light' | 'colour' | 'mixer' | 'glow' | 'grain';
	let tab = $state<Tab>('light');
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
	let exportScale = $state(1);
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
	let histCanvas = $state<HTMLCanvasElement>();
	let guidesEl = $state<HTMLDivElement>();
	let needHist = false;
	let histVersion = $state(0);
	const PREFS_KEY = 'hrain.prefs.v1';

	let needProcess = false;
	let frame = 0;

	const TITLE_H = 42;
	const dpr = () => window.devicePixelRatio || 1;

	type Side = 'bottom' | 'top' | 'left' | 'right';
	type Corner = 'tl' | 'tr' | 'bl' | 'br';
	const LAYOUT_KEY = 'hrain.layout.v1';
	const EDGE = 20;
	let dockSide = $state<Side>('left');
	type Align = 'start' | 'center' | 'end';
	let dockAlign = $state<Align>('start');
	const parseDock = (t: string) => {
		const [side, align = 'start'] = t.split('-') as [Side, Align?];
		return { side, align: align as Align };
	};
	let loupeCorner = $state<Corner>('br');
	let dockSize = $state({ w: 0, h: 0 });
	const vertical = $derived(dockSide === 'left' || dockSide === 'right');
	let headH = $state(0);
	let viewH = $state(900);
	let viewW = $state(1440);
	let panelH = $state<Record<string, number>>({});
	const maxPanel = $derived(Math.max(0, ...Object.values(panelH)));
	const bodyH = $derived(panelH[tab] ?? 0);
	const reserve = $derived.by(() => {
		if (vertical || collapsed) return dockSize;
		return { w: dockSize.w, h: headH + maxPanel + 2 };
	});
	let snap = $state<{ kind: 'dock' | 'loupe'; target: string; w: number; h: number } | null>(null);
	let loupeFig = $state<HTMLElement>();

	function safeRect() {
		const W = window.innerWidth;
		const H = window.innerHeight;
		const gap = 24;
		const { w, h } = reserve;
		const r = { l: gap, t: TITLE_H + gap, r: W - gap, b: H - gap };
		if (dockSide === 'bottom') r.b = H - EDGE - h - gap;
		if (dockSide === 'top') r.t = TITLE_H + EDGE + h + gap;
		if (dockSide === 'left') r.l = EDGE + w + gap;
		if (dockSide === 'right') r.r = W - EDGE - w - gap;
		r.b = Math.max(r.t + 60, r.b);
		r.r = Math.max(r.l + 60, r.r);
		return r;
	}

	let loupeSize = $state({ w: 220, h: 220 });
	function dockRect() {
		const { w, h } = reserve;
		if (dockSide === 'bottom') return { l: (viewW - w) / 2, t: viewH - EDGE - h, r: (viewW + w) / 2, b: viewH - EDGE };
		if (dockSide === 'top') return { l: (viewW - w) / 2, t: TITLE_H + EDGE, r: (viewW + w) / 2, b: TITLE_H + EDGE + h };
		const t = dockAlign === 'end' ? viewH - EDGE - h : dockAlign === 'center' ? (viewH + TITLE_H - h) / 2 : TITLE_H + EDGE;
		if (dockSide === 'left') return { l: EDGE, t, r: EDGE + w, b: t + h };
		return { l: viewW - EDGE - w, t, r: viewW - EDGE, b: t + h };
	}
	function loupeAt(corner: Corner) {
		const M = 16;
		const G = 12;
		const { w, h } = loupeSize;
		const minT = TITLE_H + M;
		const maxT = viewH - M - h;
		const minL = M;
		const maxL = viewW - M - w;
		let left = corner[1] === 'l' ? minL : maxL;
		let top = corner[0] === 't' ? minT : maxT;
		const d = dockRect();
		const hit = left < d.r + G && left + w > d.l - G && top < d.b + G && top + h > d.t - G;
		if (hit) {
			const moves = [
				{ top: d.t - G - h, left },
				{ top: d.b + G, left },
				{ top, left: d.l - G - w },
				{ top, left: d.r + G }
			].filter((m) => m.top >= minT && m.top <= maxT && m.left >= minL && m.left <= maxL);
			moves.sort((a, b) => Math.hypot(a.top - top, a.left - left) - Math.hypot(b.top - top, b.left - left));
			if (moves[0]) ({ top, left } = moves[0]);
		}
		return { top: Math.round(top), left: Math.round(left) };
	}
	const css = (r: Record<string, number | null>) =>
		Object.entries(r)
			.filter(([, v]) => v !== null)
			.map(([k, v]) => `${k}: ${v}px`)
			.join('; ');
	const loupeStyle = $derived(css(loupeAt(loupeCorner)));

	const VERTICAL_W = 348;
	let horizontalH = 0;
	function ghostAt(kind: 'dock' | 'loupe', target: string, w: number, h: number) {
		if (kind === 'loupe') return css({ ...loupeAt(target as Corner), width: w, height: h });
		const { side, align } = parseDock(target);
		if (side === 'left' || side === 'right') {
			const height = Math.min(vertical ? h : 560, viewH - TITLE_H - EDGE * 2);
			const top = align === 'end' ? viewH - EDGE - height : align === 'center' ? Math.round((viewH + TITLE_H - height) / 2) : TITLE_H + EDGE;
			return css({ top, [side]: EDGE, width: VERTICAL_W, height });
		}
		const width = Math.min(viewW - EDGE * 2, 1140);
		const height = vertical ? horizontalH || 260 : h;
		return css({ [target]: target === 'top' ? TITLE_H + EDGE : EDGE, left: (viewW - width) / 2, width, height });
	}

	function storeLayout() {
		try {
			localStorage.setItem(LAYOUT_KEY, JSON.stringify({ dock: dockSide, align: dockAlign, loupe: loupeCorner }));
		} catch {
			return;
		}
	}
	function loadLayout() {
		try {
			const l = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? '{}');
			if (['bottom', 'top', 'left', 'right'].includes(l.dock)) dockSide = l.dock;
			if (['start', 'center', 'end'].includes(l.align)) dockAlign = l.align;
			if (['tl', 'tr', 'bl', 'br'].includes(l.loupe)) loupeCorner = l.loupe;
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

	function dragPanel(e: PointerEvent, el: HTMLElement | undefined, kind: 'dock' | 'loupe') {
		if (!el || e.button !== 0) return;
		e.preventDefault();
		const sx = e.clientX;
		const sy = e.clientY;
		const pick = kind === 'dock' ? pickSide : pickCorner;
		const size = { w: el.offsetWidth, h: el.offsetHeight };
		let moved = false;
		const move = (ev: PointerEvent) => {
			const dx = ev.clientX - sx;
			const dy = ev.clientY - sy;
			if (!moved && Math.hypot(dx, dy) < 4) return;
			moved = true;
			el.style.transition = 'none';
			el.style.transform = `translate(${dx}px, ${dy}px)`;
			el.classList.add('moving');
			snap = { kind, target: pick(ev.clientX, ev.clientY), ...size };
			schedule();
		};
		const up = async (ev: PointerEvent) => {
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
			snap = null;
			if (!moved) return;
			const first = el.getBoundingClientRect();
			if (kind === 'dock') {
				if (!vertical) horizontalH = el.offsetHeight;
				({ side: dockSide, align: dockAlign } = parseDock(pickSide(ev.clientX, ev.clientY)));
			} else loupeCorner = pickCorner(ev.clientX, ev.clientY);
			el.style.transform = '';
			await tick();
			const last = el.getBoundingClientRect();
			el.style.transform = `translate(${first.left - last.left}px, ${first.top - last.top}px)`;
			el.getBoundingClientRect();
			const ms = motion(220);
			el.style.transition = `transform ${ms}ms cubic-bezier(0.2, 0.8, 0.2, 1)`;
			el.style.transform = '';
			el.classList.remove('moving');
			storeLayout();
			animateFrames(ms + 40);
			setTimeout(() => (el.style.transition = ''), ms + 20);
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
	}

	function pickSide(x: number, y: number): string {
		const W = window.innerWidth;
		const H = window.innerHeight;
		const d: [Side, number][] = [['left', x / W], ['right', 1 - x / W], ['top', (y - TITLE_H) / (H - TITLE_H)], ['bottom', 1 - y / H]];
		const side = d.sort((a, b) => a[1] - b[1])[0][0];
		if (side === 'top' || side === 'bottom') return side;
		const f = (y - TITLE_H) / (H - TITLE_H);
		return `${side}-${f < 1 / 3 ? 'start' : f > 2 / 3 ? 'end' : 'center'}`;
	}
	function pickCorner(x: number, y: number): Corner {
		return `${y < window.innerHeight / 2 ? 't' : 'b'}${x < window.innerWidth / 2 ? 'l' : 'r'}` as Corner;
	}
	const GRAB_CLEAR = 12;
	let dockGrab = $state(false);
	function canGrab(e: PointerEvent) {
		if (!dockEl || !(e.target as HTMLElement).hasAttribute?.('data-drag')) return false;
		const hits = dockEl.querySelectorAll('button, input, select, textarea, a, label, [role="slider"], [tabindex]:not([tabindex="-1"])');
		for (const n of hits) {
			if (n.closest('[inert]')) continue;
			const r = n.getBoundingClientRect();
			if (!r.width || !r.height) continue;
			if (e.clientX > r.left - GRAB_CLEAR && e.clientX < r.right + GRAB_CLEAR && e.clientY > r.top - GRAB_CLEAR && e.clientY < r.bottom + GRAB_CLEAR) return false;
		}
		return true;
	}
	function startDockDrag(e: PointerEvent) {
		if (canGrab(e)) dragPanel(e, dockEl, 'dock');
	}
	function hoverDock(e: PointerEvent) {
		if (e.buttons) return;
		const ok = canGrab(e);
		if (ok !== dockGrab) dockGrab = ok;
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
		cropDraft = [...params.crop];
		cropArmed = !isFull(params.crop);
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
		if (JSON.stringify(c) !== JSON.stringify(params.crop)) params.crop = c;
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
		const c = cropping ? [0, 0, 1, 1] : params.crop;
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

	let lookPreview = $state<{ look: Look | null; full: boolean } | null>(null);
	function effectiveParams() {
		const p = $state.snapshot(params);
		if (lookPreview) {
			if (lookPreview.look) applyLook(p, lookPreview.look, lookPreview.full);
			else Object.assign(p, { ...fresh(), crop: p.crop });
		}
		if (blendPreview) (p as unknown as Record<string, unknown>)[blendPreview.key] = blendPreview.v;
		return p;
	}
	let blendPreview = $state<{ key: 'grainMode' | 'leakMode' | 'glowMode'; v: number } | null>(null);
	$effect(() => {
		void blendPreview, lookPreview;
		schedule(true);
	});

	function schedule(process = false) {
		needProcess ||= process;
		if (!frame) frame = requestAnimationFrame(render);
	}

	function renderNow() {
		if (frame) cancelAnimationFrame(frame);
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
		}
		if (!doc) {
			renderer.draw([]);
			return;
		}
		renderer.crop = cropping ? null : [...params.crop];
		if (needProcess) {
			renderer.process(effectiveParams());
			needProcess = false;
			needHist = true;
		}
		if (needHist && showHisto && histCanvas) {
			needHist = false;
			const bins = renderer.histogram();
			if (bins) drawHistogram(histCanvas, bins);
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
		if (showLoupe && loupeEl) {
			const l = loupeEl.getBoundingClientRect();
			if (l.width > 0) views.push({ x: l.left * d, y: l.top * d, w: l.width * d, h: l.height * d, zoom: loupeZoom, cx: loupe.x, cy: loupe.y });
		}
		renderer.draw(views, comparing, glass, { clip: clipWarn && !comparing, mono: monoView, split: splitView && !cropping && !comparing ? splitAt : null, band: comparing ? null : mixPicking ? mixUnder : (mixHover ?? null) });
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
		return JSON.stringify($state.snapshot(params));
	}
	let historyTimer = 0;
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
		params = JSON.parse(prev);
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
		params = JSON.parse(next);
		histVersion++;
	}
	const canUndo = $derived.by(() => {
		void histVersion;
		JSON.stringify(params);
		return !!doc && (doc.past.length > 0 || snapshotJSON() !== doc.committed);
	});
	const canRedo = $derived.by(() => {
		void histVersion;
		return !!doc && doc.future.length > 0;
	});

	$effect(() => {
		JSON.stringify(params);
		clearTimeout(historyTimer);
		historyTimer = window.setTimeout(commitHistory, 400);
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
		const prefs = { format, exportScale, collapsed, showLoupe, showHisto, clipWarn, guides };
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
			if ([1, 0.75, 0.5, 0.25].includes(p.exportScale)) exportScale = p.exportScale;
			if (typeof p.collapsed === 'boolean') collapsed = p.collapsed;
			if (typeof p.showLoupe === 'boolean') showLoupe = p.showLoupe;
			if (typeof p.showHisto === 'boolean') showHisto = p.showHisto;
			if (typeof p.clipWarn === 'boolean') clipWarn = p.clipWarn;
			if (GUIDES.some((g) => g.id === p.guides)) guides = p.guides;
		} catch {
			return;
		}
	}

	$effect(() => {
		JSON.stringify(params);
		schedule(true);
	});
	$effect(() => {
		void bodyH, collapsed;
		animateFrames(motion(180) + 40);
	});
	$effect(() => {
		void zoom, loupeZoom, comparing, showLoupe, tab, collapsed, loupeEl, dockSide, loupeCorner, reserve.w, reserve.h, bodyH, cropping;
		schedule();
	});

	function stash() {
		const d = doc;
		if (!d) return;
		d.params = $state.snapshot(params) as GrainParams;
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
		params = structuredClone(d.params);
		zoom = d.zoom;
		center = { ...d.center };
		loupe = { ...d.loupe };
		schedule(true);
	}

	const isDirty = (d: Doc) => (d.id === activeId ? JSON.stringify(params) : JSON.stringify(d.params)) !== d.baseline;
	const dirtyIds = $derived.by(() => {
		JSON.stringify(params);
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
				params = fresh();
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
				const d: Doc = {
					id: nextId++,
					name: file.name,
					path: src.path,
					bitmap: dec.bitmap,
					width: dec.width,
					height: dec.height,
					scaledFrom: dec.width !== dec.originalWidth ? [dec.originalWidth, dec.originalHeight] : undefined,
					params: fresh(),
					baseline: JSON.stringify(fresh()),
					past: [],
					future: [],
					committed: JSON.stringify(fresh()),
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
		const start = { ...fresh(), amount: 16 };
		const d: Doc = {
			id: nextId++,
			name: `canvas ${++canvasCount}.png`,
			bitmap,
			blank: true,
			width: w,
			height: h,
			params: start,
			baseline: JSON.stringify(fresh()),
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
		if (!doc || cropping || e.button !== 0) return;
		if (mixPicking) {
			const p = toImage(e.clientX, e.clientY);
			const b = bandAt(p.x, p.y);
			if (b !== null) mixBand = b;
			mixPicking = false;
			mixUnder = null;
			schedule();
			return;
		}
		if (lockMode === 'placing') {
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

	const exportDims = $derived.by(() => {
		if (!doc) return '';
		const c = params.crop;
		const w = Math.max(1, Math.round(Math.round(doc.width * exportScale) * c[2]));
		const h = Math.max(1, Math.round(Math.round(doc.height * exportScale) * c[3]));
		return `${w} × ${h}`;
	});

	async function grabPixels(d: Doc, snap: GrainParams) {
		const r = renderer!;
		let W = d.width;
		let H = d.height;
		const resize = exportScale < 1;
		try {
			if (resize) {
				const k = exportScale;
				W = Math.max(1, Math.round(d.width * k));
				H = Math.max(1, Math.round(d.height * k));
				const bm = await createImageBitmap(d.bitmap, { resizeWidth: W, resizeHeight: H, resizeQuality: 'high' });
				r.load(bm, W, H, !!d.blank);
				bm.close();
				r.sizeScale = k;
			}
			r.process(snap);
			const full = r.readPixels();
			const c = snap.crop;
			const x0 = Math.round(c[0] * W);
			const y0 = Math.round(c[1] * H);
			const w = Math.max(1, Math.min(W - x0, Math.round(c[2] * W)));
			const h = Math.max(1, Math.min(H - y0, Math.round(c[3] * H)));
			let px = full;
			if (w !== W || h !== H) {
				px = new Uint8Array(w * h * 4);
				for (let y = 0; y < h; y++) px.set(full.subarray(((y0 + y) * W + x0) * 4, ((y0 + y) * W + x0 + w) * 4), y * w * 4);
			}
			return { px, w, h };
		} finally {
			r.sizeScale = 1;
			if (resize) r.load(d.bitmap, d.width, d.height, !!d.blank);
		}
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
				const snap = structuredClone($state.snapshot(d.params)) as GrainParams;
				const { px, w, h } = await grabPixels(d, snap);
				let name = exportName(d.name, f);
				for (let n = 2; used.has(name.toLowerCase()); n++) name = exportName(d.name, f).replace(/(\.[^.]+)$/, `-${n}$1`);
				used.add(name.toLowerCase());
				await saveInto(dir, px, w, h, name, f, quality);
				d.baseline = JSON.stringify(snap);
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

	let clipLook = $state.raw<Look | null>(null);
	function copySettings() {
		if (!doc) return;
		clipLook = toLook($state.snapshot(params) as GrainParams);
		toast('Settings copied');
	}
	function pasteSettings(all = false) {
		if (!doc || !clipLook) return;
		const look = clipLook;
		if (all) {
			const n = docs.length;
			confirm = {
				title: `Paste settings to ${n} photos?`,
				body: `Every open photo gets the copied settings and loses its own. Each keeps its crop. Only the photo you're on can be undone.`,
				actions: [
					{
						label: `Paste to ${n} photos`,
						kind: 'danger',
						run: () => {
							confirm = null;
							for (const d of docs) if (d.id !== activeId) applyLook(d.params, look, true);
							docs = [...docs];
							applyLook(params, look, true);
							toast(`Settings pasted to ${n} photos`);
						}
					}
				]
			};
			return;
		}
		applyLook(params, look, true);
		toast('Settings pasted');
	}

	async function exportImage(): Promise<boolean> {
		const d = doc;
		if (!renderer || !d || exporting) return false;
		exporting = true;
		try {
			const snap = $state.snapshot(params) as GrainParams;
			const { px, w, h } = await grabPixels(d, snap);
			const ok = await save(px, w, h, d.name, format, quality, d.path);
			if (ok) {
				d.baseline = JSON.stringify(snap);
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
	function applyPreset(look: Look, full: boolean) {
		applyLook(params, look, full);
	}
	function resetAll() {
		params = fresh();
	}
	function askResetAll() {
		const n = changedTabs.size;
		confirm = {
			title: 'Reset all settings?',
			body: `${n} of ${tabs.length} tabs have changes on ${doc?.name ?? 'this photo'}. They all go back to the original. You can undo this.`,
			actions: [{ label: 'Reset all', kind: 'danger', run: () => { confirm = null; resetAll(); } }]
		};
	}

	const TAB_KEYS: Record<Tab, (keyof GrainParams)[]> = {
		light: ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'clarity', 'sharpen', 'fade'],
		colour: ['temperature', 'tint', 'vibrance', 'saturation', 'shadowTint', 'shadowTintAmount', 'highlightTint', 'highlightTintAmount'],
		mixer: ['mixer'],
		glow: ['bloom', 'halation', 'glowSize', 'glowThreshold', 'aberration', 'edgeSoftness', 'vignette', 'leak', 'leakPosition', 'fisheye', 'glowMode', 'leakMode'],
		grain: ['amount', 'size', 'roughness', 'softness', 'color', 'grainTint', 'grainTintAmount', 'grainShadows', 'grainMidtones', 'grainHighlights', 'grainMode']
	};
	function resetTab(id: Tab = tab) {
		const f = fresh() as unknown as Record<string, unknown>;
		const p = params as unknown as Record<string, unknown>;
		for (const k of TAB_KEYS[id]) p[k] = f[k];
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
			if (mine) return applyPreset(mine.params, true), true;
			const built = BUILT_IN.find((p) => p.name.toLowerCase() === lower);
			if (built) return applyPreset(built.params, false), true;
			return false;
		},
		savePreset,
		reset: (id) => {
			if (id === null) resetAll();
			else resetTab(id === 'effects' ? 'glow' : (id as Tab));
		},
		blendModes: BLEND_MODES,
		preview: async (max) => {
			const d = doc;
			if (!renderer || !d) throw new Error('No photo is open in hrain. Open one first.');
			const snap = $state.snapshot(params) as GrainParams;
			renderer.process(snap);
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

	const ALL_KEYS = Object.values(TAB_KEYS).flat();
	const LOOK_KEYS: (keyof GrainParams)[] = [...TAB_KEYS.grain, 'shadowTint', 'shadowTintAmount', 'highlightTint', 'highlightTintAmount'];
	const SUBS: Partial<Record<Tab, { id: string; label: string; keys: (keyof GrainParams)[] }[]>> = {
		light: [
			{ id: 'tone', label: 'Tone', keys: ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks'] },
			{ id: 'finish', label: 'Finish', keys: ['clarity', 'sharpen', 'fade'] }
		],
		glow: [
			{ id: 'glow', label: 'Glow', keys: ['bloom', 'halation', 'glowSize', 'glowThreshold', 'glowMode'] },
			{ id: 'leak', label: 'Light leak', keys: ['leak', 'leakPosition', 'leakMode'] },
			{ id: 'lens', label: 'Lens', keys: ['aberration', 'edgeSoftness', 'fisheye', 'vignette'] }
		],
		grain: [
			{ id: 'texture', label: 'Texture', keys: ['amount', 'size', 'roughness', 'softness', 'color', 'grainTint', 'grainTintAmount'] },
			{ id: 'response', label: 'Where it shows', keys: ['grainShadows', 'grainMidtones', 'grainHighlights', 'grainMode'] }
		]
	};
	let sub = $state<Record<string, string>>({ light: 'tone', glow: 'glow', grain: 'texture' });
	const changedTabs = $derived(
		new Set((Object.keys(TAB_KEYS) as Tab[]).filter((t) => !sameLook(params, {}, TAB_KEYS[t])))
	);
	const currentPreset = $derived.by(() => {
		const mine = userPresets.find((u) => sameLook(params, u.params, ALL_KEYS));
		if (mine) return mine.name;
		if (!changedTabs.size) return 'Original';
		return BUILT_IN.find((b) => b.params.amount && sameLook(params, b.params, b.stock ? [...LOOK_KEYS, ...STOCK_KEYS] : LOOK_KEYS))?.name ?? null;
	});

	function onKey(e: KeyboardEvent, down: boolean) {
		const target = e.target as HTMLElement;
		const typing = target.tagName === 'INPUT' && ['text', 'number', ''].includes((target as HTMLInputElement).type);
		if (down && e.altKey && e.code === 'Space') {
			e.preventDefault();
			systemMenu(10, 40);
			return;
		}
		if (making || confirm) return;
		if (down && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n' && !e.shiftKey) {
			e.preventDefault();
			making = true;
			return;
		}
		if (down && isBrowserKey(e)) {
			e.preventDefault();
			return;
		}
		if (e.key === '\\' && !typing) {
			comparing = down;
			e.preventDefault();
			return;
		}
		if (!down) return;
		const mod = e.metaKey || e.ctrlKey;
		const key = e.key.toLowerCase();
		const zoomBy = (f: number) => doc && setZoomAt(currentZoom() * f, window.innerWidth / 2, window.innerHeight / 2);
		if (mod && key === 'o') {
			e.preventDefault();
			openDialog();
		} else if (mod && (key === 'e' || key === 's')) {
			e.preventDefault();
			exportImage();
		} else if (mod && key === 'w') {
			e.preventDefault();
			if (activeId !== null) requestClose(activeId);
		} else if (mod && e.shiftKey && !typing && (key === 'c' || key === 'v')) {
			e.preventDefault();
			if (key === 'c') copySettings();
			else pasteSettings();
		} else if (mod && (e.key === 'Tab' || e.key === 'PageDown' || e.key === 'PageUp')) {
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
		} else if (mod && e.code === 'Digit0') {
			e.preventDefault();
			if (doc) zoomTo('fit');
		} else if (mod && (e.code === 'Equal' || e.code === 'NumpadAdd')) {
			e.preventDefault();
			zoomBy(1.25);
		} else if (mod && (e.code === 'Minus' || e.code === 'NumpadSubtract')) {
			e.preventDefault();
			zoomBy(0.8);
		} else if (mod && !typing && key === 'z') {
			e.preventDefault();
			if (e.shiftKey) redo();
			else undo();
		} else if (mod && !typing && key === 'y') {
			e.preventDefault();
			redo();
		} else if (mod && ['r', 'p', 'f', 'g', 'u', 'j'].includes(key)) {
			e.preventDefault();
		} else if (['f5', 'f7', 'f3'].includes(key) || (e.key === 'F12' && !import.meta.env.DEV)) {
			e.preventDefault();
		} else if (cropping && !typing && (e.key === 'Enter' || e.key === 'Escape')) {
			e.preventDefault();
			if (e.key === 'Enter') applyCrop();
			else cancelCrop();
		} else if (!typing && !mod && !e.altKey && doc) {
			if (key === 'c') {
				if (cropping) applyCrop();
				else startCrop();
			}
			if (cropping) return;
			if (key === 'z') {
				if (zoom === 'fit') zoomTo(1);
				else zoomTo('fit');
			}
			if (key === 'l') showLoupe = !showLoupe;
			if (key === 'k' && showLoupe) toggleLock();
			if (key === 'escape' && lockMode === 'placing') lockMode = 'follow';
			if (key === 'escape' && mixPicking) mixPicking = false;
			if (key === 'i') showHisto = !showHisto;
			if (key === 'j') clipWarn = !clipWarn;
			if (key === 'm') monoView = !monoView;
			if (key === 's' && !mod) toggleSplit();
			if (key === 'g') {
				const i = GUIDES.findIndex((g) => g.id === guides);
				guides = GUIDES[(i + 1) % GUIDES.length].id;
			}
			if (key === 'h') collapsed = !collapsed;
		}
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
			renderer = new GrainRenderer(canvas);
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
		const onResize = () => tick().then(renderNow);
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
		{ id: 'light', label: 'Light', hint: 'Exposure, contrast, clarity, sharpening and fade', icon: Sun },
		{ id: 'colour', label: 'Colour', hint: 'White balance, vibrance, saturation and tints', icon: PaintBucket },
		{ id: 'mixer', label: 'Mixer', hint: 'Adjust each colour on its own', icon: BlendIcon },
		{ id: 'glow', label: 'Effects', hint: 'Bloom, halation, light leaks and lens effects', icon: Orbit },
		{ id: 'grain', label: 'Grain', hint: 'Film grain', icon: CircleDotDashed }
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
	bind:exportScale
	{exportDims}
	onbeforeupdate={requestUpdate}
	onexport={doc ? (f: Format) => { format = f; exportImage(); } : undefined}
>
	{#if doc}
		<ViewMenu bind:loupe={showLoupe} bind:histogram={showHisto} bind:clip={clipWarn} bind:mono={monoView} bind:split={splitView} bind:guides />
		<div class="seg" role="group" aria-label="Zoom">
			<button aria-pressed={zoom === 'fit'} title="Fit to window (Ctrl+0)" onclick={() => zoomTo('fit')}>Fit</button>
			<button aria-pressed={zoom !== 'fit'} title="Actual size (Z)" onclick={() => zoomTo(1)}>{zoom === 'fit' ? '100%' : zoomLabel}</button>
		</div>
		<button class="labelled" aria-pressed={cropping} title="Crop (C)" onclick={() => (cropping ? applyCrop() : startCrop())}>
			<span>Crop</span>
		</button>
		<button
			class="labelled"
			aria-pressed={comparing}
			title="Hold to see the original (\)"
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
		<button class="labelled" title="Cancel (Esc)" onclick={cancelCrop}>Cancel</button>
		<button class="done" title="Apply (Enter)" onclick={applyCrop}>Done</button>
	</div>
{/if}

{#if doc && (showLoupe || showHisto)}
	<div
		class="inspector corner-{loupeCorner}"
		bind:this={loupeFig}
		bind:offsetWidth={loupeSize.w}
		bind:offsetHeight={loupeSize.h}
		style={loupeStyle}
		role="presentation"
		onpointerdown={(e) => !(e.target as HTMLElement).closest('button') && dragPanel(e, loupeFig, 'loupe')}
	>
		{#if showHisto}
			<div class="histo" data-glass>
				<canvas bind:this={histCanvas}></canvas>
			</div>
		{/if}
		{#if showLoupe}
			<figure class="loupe">
				<div class="lens" bind:this={loupeEl}></div>
				<figcaption>
					{#each [1, 2, 4] as z}
						<button aria-pressed={loupeZoom === z} onclick={() => (loupeZoom = z)}>{z * 100}%</button>
					{/each}
					<button class="lock" aria-pressed={lockMode !== 'follow'} aria-label={lockMode === 'follow' ? 'Pin the loupe' : 'Unpin the loupe'} title="{lockMode === 'follow' ? 'Pin to a spot, then click the photo' : 'Follow the pointer again'} (K)" onclick={toggleLock}>
						{#if lockMode !== 'follow'}<Lock size={14} strokeWidth={2} />{:else}<LockOpen size={14} strokeWidth={2} />{/if}
					</button>
				</figcaption>
			</figure>
		{/if}
	</div>
{/if}

<Toasts />
<Tooltip />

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

{#if snap}
	<div class="snap-ghost" class:loupe-ghost={snap.kind === 'loupe'} style={ghostAt(snap.kind, snap.target, snap.w, snap.h)} aria-hidden="true"></div>
{/if}

<section
	class="dock side-{dockSide} align-{dockAlign}"
	style:top={vertical && dockAlign === 'center' ? `${Math.max(TITLE_H + EDGE, Math.round((viewH + TITLE_H - dockSize.h) / 2))}px` : null}
	class:vertical
	class:collapsed
	class:idle={!doc}
	inert={!doc}
	bind:this={dockEl}
	aria-label="Adjustments"
	data-glass
	data-drag
	class:grab={dockGrab}
	onpointerdown={startDockDrag}
	onpointermove={hoverDock}
	onpointerleave={() => (dockGrab = false)}
>
	<div class="dock-head" data-drag bind:offsetHeight={headH}>
		<Presets
			user={userPresets}
			current={currentPreset}
			onapply={applyPreset}
			onsave={savePreset}
			onimport={importPreset}
			ondelete={deletePreset}
			onreset={resetAll}
			onpreview={(p) => (lookPreview = p)}
		/>
		<span class="sep" aria-hidden="true"></span>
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
						collapsed = false;
					}}
				>
					<t.icon size={20} strokeWidth={1.8} />
					<span>{t.label}</span>
				</button>
			{/each}
		</div>
		<div class="tools" data-drag>
			<button class="icon" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!canUndo} onclick={undo}>
				<Undo2 size={18} strokeWidth={1.9} />
			</button>
			<button class="icon" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onclick={redo}>
				<Redo2 size={18} strokeWidth={1.9} />
			</button>
			<button class="icon" aria-label="Reset all" title="Reset all settings" disabled={!changedTabs.size} onclick={askResetAll}>
				<RotateCcw size={17} strokeWidth={1.9} />
			</button>
		</div>
		<button class="icon chev-btn" aria-label={collapsed ? 'Show adjustments' : 'Hide adjustments'} title="{collapsed ? 'Show' : 'Hide'} adjustments (H)" onclick={() => (collapsed = !collapsed)}>
			{#if collapsed === (dockSide !== 'bottom')}<ChevronDown size={18} strokeWidth={1.9} />{:else}<ChevronUp size={18} strokeWidth={1.9} />{/if}
		</button>
	</div>

	{#if !collapsed}
		<div class="dock-body" data-drag style:height="{bodyH}px" transition:slide={{ duration: motion(160), easing: cubicOut }}>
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
					<div class="cell-action" data-drag>{@render resetButton('light')}</div>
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
					<div class="cell-action" data-drag>{@render resetButton('colour')}</div>
				</div>
				<div class="panel" data-drag class:on={tab === 'mixer'} bind:offsetHeight={panelH.mixer} role="tabpanel" aria-label={tabs.find((t) => t.id === 'mixer')?.label} inert={tab !== 'mixer'}>
					<Mixer bind:mixer={params.mixer} bind:band={mixBand} bind:hover={mixHover} bind:picking={mixPicking} />
					<div class="cell-action" data-drag>{@render resetButton('mixer')}</div>
				</div>
				<div class="panel" data-drag class:on={tab === 'glow'} bind:offsetHeight={panelH.glow} role="tabpanel" aria-label={tabs.find((t) => t.id === 'glow')?.label} inert={tab !== 'glow'}>
					{@render subSeg('glow')}
					{#if sub.glow === 'glow'}
						<Slider label="Bloom" bind:value={params.bloom} min={0} max={100} reset={0} hint="Soft light spilling from bright areas" />
						<Slider label="Halation" bind:value={params.halation} min={0} max={100} reset={0} hint="Red-orange glow around highlights, like film" />
						<Slider label="Size" bind:value={params.glowSize} min={0} max={100} reset={50} hint="How far bloom and halation spread" />
						<Slider label="Threshold" bind:value={params.glowThreshold} min={0} max={100} reset={55} hint="How bright light must be to glow" />
						<Blend bind:value={params.glowMode} onpreview={(v) => (blendPreview = v === null ? null : { key: 'glowMode', v })} />
					{:else if sub.glow === 'leak'}
						<Slider label="Amount" bind:value={params.leak} min={0} max={100} reset={0} hint="Warm light bleeding in from the edge" />
						<Slider label="Position" bind:value={params.leakPosition} min={0} max={100} reset={12} hint="Where around the frame the leak comes from" />
						<Blend bind:value={params.leakMode} onpreview={(v) => (blendPreview = v === null ? null : { key: 'leakMode', v })} />
					{:else}
						<Slider label="Chromatic aberration" bind:value={params.aberration} min={0} max={100} reset={0} hint="Red and blue fringes toward the edges" />
						<Slider label="Edge softness" bind:value={params.edgeSoftness} min={0} max={100} reset={0} hint="Lens blur toward the corners" />
						<Slider label="Fisheye" bind:value={params.fisheye} min={0} max={100} reset={0} hint="Bulges the middle like a wide lens" />
						<Slider label="Vignette" bind:value={params.vignette} min={-100} max={100} reset={0} hint="Darkens or lightens the corners" />
					{/if}
					<div class="cell-action" data-drag>{@render resetButton('glow')}</div>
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
					<Blend bind:value={params.grainMode} onpreview={(v) => (blendPreview = v === null ? null : { key: 'grainMode', v })} />
					{/if}
					<div class="cell-action" data-drag>
						{@render resetButton('grain')}
						<button class="ghost" disabled={!params.amount} onclick={() => (params.seed = (Math.random() * 2 ** 31) | 0)}>
							New pattern
						</button>
					</div>
				</div>
			</div>
		</div>
	{/if}
</section>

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
		position: fixed;
		display: flex;
		flex-direction: column;
		gap: 10px;
		cursor: grab;
		z-index: 5;
	}
	.inspector.corner-bl,
	.inspector.corner-br {
		flex-direction: column-reverse;
	}
	.histo {
		position: relative;
		width: 220px;
		height: 96px;
		padding: 8px;
		border-radius: 16px;
		background: var(--glass);
		border: var(--stroke) solid var(--line);
		box-shadow: 0 18px 50px rgb(0 0 0 / 0.3);
	}
	.histo canvas {
		display: block;
		width: 100%;
		height: 100%;
		border-radius: 8px;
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
		stroke: rgb(255 255 255 / 0.55);
		stroke-width: 1;
		vector-effect: non-scaling-stroke;
		filter: drop-shadow(0 0 1px rgb(0 0 0 / 0.6));
	}
	.loupe {
		position: relative;
		margin: 0;
		border-radius: 16px;
		overflow: hidden;
		box-shadow: 0 0 0 var(--stroke) var(--line), 0 18px 50px rgb(0 0 0 / 0.35);
	}
	.lens {
		width: 220px;
		height: 220px;
	}
	.loupe figcaption {
		position: absolute;
		left: 8px;
		bottom: 8px;
		display: flex;
		gap: 2px;
		padding: 3px;
		border-radius: 8px;
		background: rgb(20 20 20 / 0.6);
		backdrop-filter: blur(12px);
		-webkit-backdrop-filter: blur(12px);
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
	.dock.side-top {
		top: 62px;
		bottom: auto;
	}
	.dock :global(:not([data-drag])) {
		cursor: default;
	}
	.dock.grab[data-drag],
	.dock.grab :global([data-drag]) {
		cursor: grab;
	}
	:global(.moving) {
		cursor: grabbing;
		opacity: 0.88;
		box-shadow: 0 30px 80px rgb(0 0 0 / 0.55);
		z-index: 40;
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
	.snap-ghost.loupe-ghost {
		border-radius: 16px;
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
		max-height: calc(100vh - 82px);
		margin: 0;
		display: flex;
		flex-direction: column;
	}
	.dock.vertical.align-end {
		top: auto;
		bottom: 20px;
	}
	.dock.side-left {
		right: auto;
	}
	.dock.side-right {
		left: auto;
	}
	.vertical .dock-head {
		display: grid;
		grid-template-columns: minmax(0, auto) 1fr auto auto;
		grid-template-areas: 'presets . tools chev' 'tabs tabs tabs tabs';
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
	.vertical .sep {
		display: none;
	}
	.vertical .tabs {
		grid-area: tabs;
		justify-content: space-between;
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
	}
	.dock.vertical:not(.collapsed) .dock-head {
		border-bottom: var(--stroke) solid var(--line);
	}
	.vertical .panel {
		grid-template-columns: 1fr;
		padding: 22px 22px 22px;
		gap: 22px;
	}
	.dock:not(.collapsed):not(.vertical) .dock-head {
		border-bottom: var(--stroke) solid var(--line);
	}
	.dock.side-top:not(.collapsed) .dock-head {
		border-bottom: var(--stroke) solid var(--line);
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
		z-index: 3;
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
	.cell-action {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
		min-height: 38px;
		grid-column: 1 / -1;
		margin-top: -2px;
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
		.inspector {
			display: none;
		}
	}
</style>
