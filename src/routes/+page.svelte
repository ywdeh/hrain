<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { GrainRenderer, type View, type Glass } from '#lib/grain/renderer.ts';
	import {
		Sun, Palette, Blend, Contrast, Aperture, Film, RotateCcw, Dices, Fullscreen, ZoomIn,
		PictureInPicture2, SquareSplitHorizontal, Download, ChevronDown, ChevronUp, Undo2, Redo2
	} from '@lucide/svelte';
	import ViewMenu, { GUIDES, type Guides } from '#lib/ui/ViewMenu.svelte';
	import Confirm, { type Action } from '#lib/ui/Confirm.svelte';
	import Toasts from '#lib/ui/Toasts.svelte';
	import { toast, motion } from '#lib/toast.svelte.ts';
	import { slide, fade } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import {
		DEFAULTS, BUILT_IN, fresh, applyLook, toLook, sameLook, loadUserPresets, storeUserPresets,
		type GrainParams, type Look, type UserPreset
	} from '#lib/grain/params.ts';
	import { decode, save, isTauri, pickPaths, readPath, fileName, type Format } from '#lib/io.ts';
	import { loadRecent, storeRecent, addRecent, removeRecent, thumbnail, type Recent } from '#lib/recent.ts';
	import Slider from '#lib/ui/Slider.svelte';
	import Tint from '#lib/ui/Tint.svelte';
	import Mixer from '#lib/ui/Mixer.svelte';
	import Presets from '#lib/ui/Presets.svelte';
	import TitleBar from '#lib/ui/TitleBar.svelte';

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

	type Tab = 'light' | 'colour' | 'mixer' | 'detail' | 'grain' | 'toning';
	let tab = $state<Tab>('light');
	let collapsed = $state(false);

	let zoom = $state<'fit' | number>('fit');
	let center = { x: 0, y: 0 };
	let loupe = { x: 0, y: 0 };
	let loupeZoom = $state(2);
	let showLoupe = $state(true);
	let comparing = $state(false);
	let dragging = $state(false);
	let dropping = $state(false);

	let format = $state<Format>('jpeg');
	let quality = $state(95);
	let exporting = $state(false);
	let exportNote = $state('');

	let confirm = $state<{ title: string; body: string; actions: Action[] } | null>(null);
	let quitting = false;

	let showHisto = $state(false);
	let clipWarn = $state(false);
	let monoView = $state(false);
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
	let dockSide = $state<Side>('bottom');
	let loupeCorner = $state<Corner>('tr');
	let dockSize = $state({ w: 0, h: 0 });
	const vertical = $derived(dockSide === 'left' || dockSide === 'right');
	let headH = $state(0);
	let viewH = $state(900);
	let viewW = $state(1440);
	let panelH = $state<Record<string, number>>({});
	const BODY_MAX = 0.42;
	const maxPanel = $derived(Math.max(0, ...Object.values(panelH)));
	const bodyH = $derived(vertical ? (panelH[tab] ?? 0) : Math.min(panelH[tab] ?? 0, Math.round(viewH * BODY_MAX)));
	const reserve = $derived.by(() => {
		if (vertical || collapsed) return dockSize;
		return { w: dockSize.w, h: headH + Math.min(maxPanel, Math.round(viewH * BODY_MAX)) + 2 };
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

	function loupeAt(corner: Corner) {
		const { w, h } = reserve;
		const top = dockSide === 'top' ? TITLE_H + EDGE + h + 12 : TITLE_H + 16;
		const bottom = dockSide === 'bottom' ? EDGE + h + 12 : 16;
		const left = dockSide === 'left' ? EDGE + w + 12 : 16;
		const right = dockSide === 'right' ? EDGE + w + 12 : 16;
		return { top: corner[0] === 't' ? top : null, bottom: corner[0] === 'b' ? bottom : null, left: corner[1] === 'l' ? left : null, right: corner[1] === 'r' ? right : null };
	}
	const css = (r: Record<string, number | null>) =>
		Object.entries(r)
			.filter(([, v]) => v !== null)
			.map(([k, v]) => `${k}: ${v}px`)
			.join('; ');
	const loupeStyle = $derived(css(loupeAt(loupeCorner)));

	const VERTICAL_W = 320;
	let horizontalH = 0;
	function ghostAt(kind: 'dock' | 'loupe', target: string, w: number, h: number) {
		if (kind === 'loupe') return css({ ...loupeAt(target as Corner), width: w, height: h });
		if (target === 'left' || target === 'right') {
			const height = Math.min(vertical ? h : 560, viewH - TITLE_H - EDGE * 2);
			return css({ top: TITLE_H + EDGE, [target]: EDGE, width: VERTICAL_W, height });
		}
		const width = Math.min(viewW - EDGE * 2, 1140);
		const height = vertical ? horizontalH || 260 : h;
		return css({ [target]: target === 'top' ? TITLE_H + EDGE : EDGE, left: (viewW - width) / 2, width, height });
	}

	function storeLayout() {
		try {
			localStorage.setItem(LAYOUT_KEY, JSON.stringify({ dock: dockSide, loupe: loupeCorner }));
		} catch {
			return;
		}
	}
	function loadLayout() {
		try {
			const l = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? '{}');
			if (['bottom', 'top', 'left', 'right'].includes(l.dock)) dockSide = l.dock;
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
				dockSide = pickSide(ev.clientX, ev.clientY);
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

	function pickSide(x: number, y: number): Side {
		const W = window.innerWidth;
		const H = window.innerHeight;
		const d: [Side, number][] = [['left', x / W], ['right', 1 - x / W], ['top', (y - TITLE_H) / (H - TITLE_H)], ['bottom', 1 - y / H]];
		return d.sort((a, b) => a[1] - b[1])[0][0];
	}
	function pickCorner(x: number, y: number): Corner {
		return `${y < window.innerHeight / 2 ? 't' : 'b'}${x < window.innerWidth / 2 ? 'l' : 'r'}` as Corner;
	}
	function startDockDrag(e: PointerEvent) {
		if ((e.target as HTMLElement).hasAttribute('data-drag')) dragPanel(e, dockEl, 'dock');
	}

	function fitZoom() {
		if (!doc) return 1;
		const s = safeRect();
		return Math.min((s.r - s.l) / doc.width, (s.b - s.t) / doc.height) * dpr();
	}
	const currentZoom = () => (zoom === 'fit' ? fitZoom() : zoom);

	function syncFit() {
		if (!doc || zoom !== 'fit') return;
		const s = safeRect();
		const z = fitZoom();
		const dx = ((s.l + s.r) / 2 - window.innerWidth / 2) * dpr();
		const dy = ((s.t + s.b) / 2 - window.innerHeight / 2) * dpr();
		center = { x: doc.width / 2 - dx / z, y: doc.height / 2 - dy / z };
	}

	function schedule(process = false) {
		needProcess ||= process;
		if (!frame) frame = requestAnimationFrame(render);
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
		if (needProcess) {
			renderer.process($state.snapshot(params));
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
		renderer.draw(views, comparing, glass, { clip: clipWarn && !comparing, mono: monoView });
	}

	function placeGuides() {
		if (!guidesEl || !doc) return;
		const z = currentZoom() / dpr();
		const left = window.innerWidth / 2 - center.x * z;
		const top = window.innerHeight / 2 - center.y * z;
		guidesEl.style.transform = `translate(${left}px, ${top}px)`;
		guidesEl.style.width = `${doc.width * z}px`;
		guidesEl.style.height = `${doc.height * z}px`;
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
		void showHisto, histCanvas;
		needHist = true;
		schedule();
	});
	$effect(() => {
		void clipWarn, monoView, guides, guidesEl;
		schedule();
	});
	$effect(() => {
		const prefs = { format, collapsed, showLoupe, showHisto, clipWarn, guides };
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
		void zoom, loupeZoom, comparing, showLoupe, tab, collapsed, loupeEl, dockSide, loupeCorner, reserve.w, reserve.h, bodyH;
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
		commitHistory();
		stash();
		const d = docs.find((x) => x.id === id);
		if (!d || !renderer) return;
		renderer.load(d.bitmap, d.width, d.height);
		activeId = id;
		params = structuredClone(d.params);
		zoom = d.zoom;
		center = { ...d.center };
		loupe = { ...d.loupe };
		exportNote = '';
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

	function requestQuit(quit: () => void) {
		const n = dirtyIds.size;
		if (!n || quitting) return quit();
		confirm = {
			title: 'Quit Hrain?',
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
		center.x = Math.min(doc.width, Math.max(0, center.x));
		center.y = Math.min(doc.height, Math.max(0, center.y));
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
		if (!doc || e.button !== 0 || zoom === 'fit') return;
		dragging = true;
		last = { x: e.clientX, y: e.clientY };
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}
	function onPointerMove(e: PointerEvent) {
		if (!doc) return;
		if (dragging) {
			const z = currentZoom();
			center.x -= ((e.clientX - last.x) * dpr()) / z;
			center.y -= ((e.clientY - last.y) * dpr()) / z;
			last = { x: e.clientX, y: e.clientY };
			clampCenter();
		} else {
			const p = toImage(e.clientX, e.clientY);
			if (p.x >= 0 && p.y >= 0 && p.x <= doc.width && p.y <= doc.height) loupe = p;
		}
		schedule();
	}
	function onWheel(e: WheelEvent) {
		if (!doc) return;
		e.preventDefault();
		const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
		setZoomAt(currentZoom() * Math.pow(1.0018, -delta), e.clientX, e.clientY);
	}
	function onDoubleClick(e: MouseEvent) {
		if (!doc) return;
		if (zoom === 'fit') setZoomAt(1, e.clientX, e.clientY);
		else zoomTo('fit');
	}

	async function exportImage(): Promise<boolean> {
		const d = doc;
		if (!renderer || !d || exporting) return false;
		exporting = true;
		exportNote = '';
		try {
			const snap = $state.snapshot(params) as GrainParams;
			renderer.process(snap);
			const px = renderer.readPixels();
			const ok = await save(px, d.width, d.height, d.name, format, quality, d.path);
			if (ok) {
				d.baseline = JSON.stringify(snap);
				docs = [...docs];
				exportNote = 'Exported';
				setTimeout(() => exportNote === 'Exported' && (exportNote = ''), 2500);
			}
			return ok;
		} catch (err) {
			exportNote = '';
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

	const TAB_KEYS: Record<Tab, (keyof GrainParams)[]> = {
		light: ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks'],
		colour: ['temperature', 'tint', 'vibrance', 'saturation'],
		mixer: ['mixer'],
		detail: ['clarity', 'sharpen', 'vignette', 'fade'],
		grain: ['amount', 'size', 'roughness', 'softness', 'color', 'grainShadows', 'grainMidtones', 'grainHighlights'],
		toning: ['grainTint', 'grainTintAmount', 'shadowTint', 'shadowTintAmount', 'highlightTint', 'highlightTintAmount']
	};
	function resetTab(id: Tab = tab) {
		const f = fresh() as unknown as Record<string, unknown>;
		const p = params as unknown as Record<string, unknown>;
		for (const k of TAB_KEYS[id]) p[k] = f[k];
	}
	const ALL_KEYS = Object.values(TAB_KEYS).flat();
	const LOOK_KEYS = [...TAB_KEYS.grain, ...TAB_KEYS.toning];
	const changedTabs = $derived(
		new Set((Object.keys(TAB_KEYS) as Tab[]).filter((t) => !sameLook(params, {}, TAB_KEYS[t])))
	);
	const currentPreset = $derived.by(() => {
		const mine = userPresets.find((u) => sameLook(params, u.params, ALL_KEYS));
		if (mine) return mine.name;
		if (!changedTabs.size) return 'Original';
		return BUILT_IN.find((b) => b.params.amount && sameLook(params, b.params, LOOK_KEYS))?.name ?? null;
	});

	function onKey(e: KeyboardEvent, down: boolean) {
		const target = e.target as HTMLElement;
		const typing = target.tagName === 'INPUT' && ['text', 'number', ''].includes((target as HTMLInputElement).type);
		if (e.key === '\\' && !typing) {
			comparing = down;
			e.preventDefault();
			return;
		}
		if (!down) return;
		const mod = e.metaKey || e.ctrlKey;
		const key = e.key.toLowerCase();
		if (mod && key === 'o') {
			e.preventDefault();
			openDialog();
		} else if (mod && key === 'e') {
			e.preventDefault();
			exportImage();
		} else if (mod && key === 'w') {
			e.preventDefault();
			if (activeId !== null) requestClose(activeId);
		} else if (mod && e.key === 'Tab' && docs.length > 1) {
			e.preventDefault();
			const i = docs.findIndex((d) => d.id === activeId);
			activate(docs[(i + (e.shiftKey ? docs.length - 1 : 1)) % docs.length].id);
		} else if (mod && !typing && key === 'z') {
			e.preventDefault();
			if (e.shiftKey) redo();
			else undo();
		} else if (mod && !typing && key === 'y') {
			e.preventDefault();
			redo();
		} else if (mod && ['r', 'p', 'f', 'g', 'u', 'j', 's', '+', '=', '-', '0'].includes(key)) {
			e.preventDefault();
		} else if (['f5', 'f7', 'f3'].includes(key) || (e.key === 'F12' && !import.meta.env.DEV)) {
			e.preventDefault();
		} else if (!typing && !mod && doc) {
			if (key === 'i') showHisto = !showHisto;
			if (key === 'j') clipWarn = !clipWarn;
			if (key === 'm') monoView = !monoView;
			if (key === 'g') {
				const i = GUIDES.findIndex((g) => g.id === guides);
				guides = GUIDES[(i + 1) % GUIDES.length].id;
			}
			if (e.key === '0') zoomTo('fit');
			if (e.key === '1') zoomTo(1);
			if (e.key === '2') zoomTo(2);
			if (key === 'd') showLoupe = !showLoupe;
			if (key === 'h') collapsed = !collapsed;
		}
	}

	onMount(() => {
		userPresets = loadUserPresets();
		loadPrefs();
		const noZoom = (e: WheelEvent) => {
			if (e.ctrlKey) e.preventDefault();
		};
		window.addEventListener('wheel', noZoom, { passive: false });
		let unopen: (() => void) | undefined;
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
			schedule();
		});
		ro.observe(document.body);
		ro.observe(dockEl);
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
		const onResize = () => schedule();
		window.addEventListener('resize', onResize);
		return () => {
			undrop?.();
			unclose?.();
			unopen?.();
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
		{ id: 'light', label: 'Light', hint: 'Exposure, contrast, highlights and shadows', icon: Sun },
		{ id: 'colour', label: 'Colour', hint: 'White balance, vibrance and saturation', icon: Palette },
		{ id: 'mixer', label: 'Mixer', hint: 'Adjust each colour on its own', icon: Blend },
		{ id: 'toning', label: 'Toning', hint: 'Tint the shadows, highlights and grain', icon: Contrast },
		{ id: 'detail', label: 'Detail', hint: 'Clarity, sharpening, vignette and fade', icon: Aperture },
		{ id: 'grain', label: 'Grain', hint: 'Film grain', icon: Film }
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
	class:dragging
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={() => (dragging = false)}
	onpointercancel={() => (dragging = false)}
	onwheel={onWheel}
	ondblclick={onDoubleClick}
>
	{#if !doc}
		<div class="empty side-{dockSide}">
			{#if loading}
				<p>Opening…</p>
			{:else}
				<button class="open" onclick={openDialog}>Open photos</button>
				<p>or drop them anywhere in the window</p>
				{#if recent.length}
					<section class="recent" aria-label="Recent photos">
						<div class="recent-head">
							<h2>Recent</h2>
							<button class="text" onclick={() => { recent = []; storeRecent([]); }}>Clear</button>
						</div>
						<ul>
							{#each recent as r (r.path)}
								<li>
									<button class="thumb" title={r.path} onclick={() => openPaths([r.path])}>
										{#if r.thumb}<img src={r.thumb} alt="" draggable="false" />{:else}<span class="ph"></span>{/if}
										<span class="rname">{r.name}</span>
									</button>
									<button class="rx" aria-label="Remove {r.name} from recent" title="Remove from recent" onclick={() => forget(r.path)}>
										<svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><path d="M1 1l6 6M7 1L1 7" stroke="currentColor" stroke-width="1.2" /></svg>
									</button>
								</li>
							{/each}
						</ul>
					</section>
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
>
	{#if doc}
		<ViewMenu bind:histogram={showHisto} bind:clip={clipWarn} bind:mono={monoView} bind:guides />
		<span class="sep" aria-hidden="true"></span>
		{#if zoom !== 'fit' && zoom !== 1}<span class="dim">{zoomLabel}</span>{/if}
		<button class="labelled" aria-pressed={zoom === 'fit'} title="Fit to window (0)" onclick={() => zoomTo('fit')}>
			<Fullscreen size={17} strokeWidth={1.9} />
			<span>Fit</span>
		</button>
		<button class="labelled" aria-pressed={zoom === 1} title="Actual pixels (1)" onclick={() => zoomTo(1)}>
			<ZoomIn size={17} strokeWidth={1.9} />
			<span>100%</span>
		</button>
		<span class="sep" aria-hidden="true"></span>
		<button class="labelled" aria-pressed={showLoupe} title="Grain detail under the cursor (D)" onclick={() => (showLoupe = !showLoupe)}>
			<PictureInPicture2 size={17} strokeWidth={1.9} />
			<span>Loupe</span>
		</button>
		<button
			class="labelled"
			aria-pressed={comparing}
			title="Hold to see the original (or hold \)"
			onpointerdown={() => (comparing = true)}
			onpointerup={() => (comparing = false)}
			onpointerleave={() => (comparing = false)}
		>
			<SquareSplitHorizontal size={17} strokeWidth={1.9} />
			<span>Compare</span>
		</button>
	{/if}
</TitleBar>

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

{#if doc && (showLoupe || showHisto)}
	<div
		class="inspector corner-{loupeCorner}"
		bind:this={loupeFig}
		style={loupeStyle}
		role="presentation"
		title="Drag to move to another corner"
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
				</figcaption>
			</figure>
		{/if}
	</div>
{/if}

<Toasts />

{#snippet resetButton(id: Tab)}
	<button class="ghost" disabled={!changedTabs.has(id)} onclick={() => resetTab(id)} title="Set every {tabs.find((t) => t.id === id)?.label.toLowerCase()} setting back to its default">
		<RotateCcw size={16} strokeWidth={1.9} />
		Reset {tabs.find((t) => t.id === id)?.label.toLowerCase()}
	</button>
{/snippet}

{#snippet output()}
	<div class="out" data-drag>
		<div class="seg" role="group" aria-label="Format">
			<button aria-pressed={format === 'jpeg'} onclick={() => (format = 'jpeg')} title="Export as JPEG, quality {quality}">JPG</button>
			<button aria-pressed={format === 'png'} onclick={() => (format = 'png')} title="Export as PNG, lossless">PNG</button>
		</div>
		<button class="primary" disabled={!doc || exporting} onclick={exportImage} title="Export (Ctrl+E)">
			<Download size={17} strokeWidth={2} />
			{exporting ? 'Exporting…' : exportNote === 'Exported' ? 'Exported' : 'Export'}
		</button>
	</div>
{/snippet}

{#if snap}
	<div class="snap-ghost" class:loupe-ghost={snap.kind === 'loupe'} style={ghostAt(snap.kind, snap.target, snap.w, snap.h)} aria-hidden="true"></div>
{/if}

<section
	class="dock side-{dockSide}"
	class:vertical
	class:collapsed
	class:idle={!doc}
	inert={!doc}
	bind:this={dockEl}
	aria-label="Adjustments"
	data-glass
	data-drag
	onpointerdown={startDockDrag}
>
	<div class="dock-head" data-drag bind:offsetHeight={headH}>
		<Presets
			user={userPresets}
			current={currentPreset}
			onapply={applyPreset}
			onsave={savePreset}
			ondelete={deletePreset}
			onreset={resetAll}
		/>
		<span class="sep" aria-hidden="true"></span>
		<div class="tabs" role="tablist" aria-label="Adjustments" data-drag>
			{#each tabs as t}
				<button
					role="tab"
					aria-selected={tab === t.id}
					aria-label={t.label}
					title="{t.label}: {t.hint}"
					class:changed={changedTabs.has(t.id)}
					onclick={() => {
						tab = t.id;
						collapsed = false;
					}}
				>
					<t.icon size={18} strokeWidth={1.9} />
					<span>{t.label}</span>
				</button>
			{/each}
		</div>
		<div class="tools" data-drag>
			<button class="icon" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!canUndo} onclick={undo}>
				<Undo2 size={17} strokeWidth={1.9} />
			</button>
			<button class="icon" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onclick={redo}>
				<Redo2 size={17} strokeWidth={1.9} />
			</button>
		</div>
		{#if !vertical}
			<span class="sep" aria-hidden="true"></span>
			{@render output()}
		{/if}
		<button class="icon chev-btn" aria-label={collapsed ? 'Show adjustments' : 'Hide adjustments'} title="{collapsed ? 'Show' : 'Hide'} adjustments (H)" onclick={() => (collapsed = !collapsed)}>
			{#if collapsed === (dockSide !== 'bottom')}<ChevronDown size={17} strokeWidth={1.9} />{:else}<ChevronUp size={17} strokeWidth={1.9} />{/if}
		</button>
	</div>

	{#if !collapsed}
		<div class="dock-body" style:height="{bodyH}px" transition:slide={{ duration: motion(160), easing: cubicOut }}>
			<div class="panels">
				<div class="panel" class:on={tab === 'light'} bind:offsetHeight={panelH.light} role="tabpanel" aria-label={tabs.find((t) => t.id === 'light')?.label} inert={tab !== 'light'}>
					<Slider label="Exposure" bind:value={params.exposure} min={-3} max={3} step={0.05} digits={2} reset={0} />
					<Slider label="Contrast" bind:value={params.contrast} min={-100} max={100} reset={0} />
					<Slider label="Highlights" bind:value={params.highlights} min={-100} max={100} reset={0} />
					<Slider label="Shadows" bind:value={params.shadows} min={-100} max={100} reset={0} />
					<Slider label="Whites" bind:value={params.whites} min={-100} max={100} reset={0} />
					<Slider label="Blacks" bind:value={params.blacks} min={-100} max={100} reset={0} />
					<div class="cell-action">{@render resetButton('light')}</div>
				</div>
				<div class="panel" class:on={tab === 'colour'} bind:offsetHeight={panelH.colour} role="tabpanel" aria-label={tabs.find((t) => t.id === 'colour')?.label} inert={tab !== 'colour'}>
					<Slider label="Temperature" bind:value={params.temperature} min={-100} max={100} reset={0} hint="Cooler to warmer" />
					<Slider label="Tint" bind:value={params.tint} min={-100} max={100} reset={0} hint="Greener to more magenta" />
					<Slider label="Vibrance" bind:value={params.vibrance} min={-100} max={100} reset={0} hint="Saturation that spares already-strong colours" />
					<Slider label="Saturation" bind:value={params.saturation} min={-100} max={100} reset={0} />
					<div class="cell-action">{@render resetButton('colour')}</div>
				</div>
				<div class="panel" class:on={tab === 'mixer'} bind:offsetHeight={panelH.mixer} role="tabpanel" aria-label={tabs.find((t) => t.id === 'mixer')?.label} inert={tab !== 'mixer'}>
					<Mixer bind:mixer={params.mixer} />
					<div class="cell-action">{@render resetButton('mixer')}</div>
				</div>
				<div class="panel" class:on={tab === 'toning'} bind:offsetHeight={panelH.toning} role="tabpanel" aria-label={tabs.find((t) => t.id === 'toning')?.label} inert={tab !== 'toning'}>
					<Tint label="Grain colour" bind:color={params.grainTint} bind:amount={params.grainTintAmount}
						resetColor={DEFAULTS.grainTint} hint="Gives the grain itself a colour" />
					<Tint label="Shadows" bind:color={params.shadowTint} bind:amount={params.shadowTintAmount}
						resetColor={DEFAULTS.shadowTint} hint="Tints the dark parts of the photo" />
					<Tint label="Highlights" bind:color={params.highlightTint} bind:amount={params.highlightTintAmount}
						resetColor={DEFAULTS.highlightTint} hint="Tints the bright parts of the photo" />
					<div class="cell-action">{@render resetButton('toning')}</div>
				</div>
				<div class="panel" class:on={tab === 'detail'} bind:offsetHeight={panelH.detail} role="tabpanel" aria-label={tabs.find((t) => t.id === 'detail')?.label} inert={tab !== 'detail'}>
					<Slider label="Clarity" bind:value={params.clarity} min={-100} max={100} reset={0} hint="Local contrast in midtones" />
					<Slider label="Sharpen" bind:value={params.sharpen} min={0} max={100} reset={0} />
					<Slider label="Vignette" bind:value={params.vignette} min={-100} max={100} reset={0} hint="Darkens or lightens the corners" />
					<Slider label="Fade" bind:value={params.fade} min={0} max={100} reset={0} hint="Lifts the blacks, like a faded print" />
					<div class="cell-action">{@render resetButton('detail')}</div>
				</div>
				<div class="panel" class:on={tab === 'grain'} bind:offsetHeight={panelH.grain} role="tabpanel" aria-label={tabs.find((t) => t.id === 'grain')?.label} inert={tab !== 'grain'}>
					<Slider label="Amount" bind:value={params.amount} min={0} max={100} reset={DEFAULTS.amount} />
					<Slider label="Size" bind:value={params.size} min={0.5} max={12} step={0.1} digits={1} unit=" px" reset={DEFAULTS.size}
						hint="Approximate size of one grain clump, in image pixels" />
					<Slider label="Roughness" bind:value={params.roughness} min={0} max={100} reset={DEFAULTS.roughness}
						hint="Low is even and fine; high is clumpy and irregular" />
					<Slider label="Softness" bind:value={params.softness} min={0} max={100} reset={DEFAULTS.softness}
						hint="Larger, blurrier clumps, closer to motion-picture film" />
					<Slider label="Colour" bind:value={params.color} min={0} max={100} reset={DEFAULTS.color}
						hint="0 is monochrome grain; 100 gives each channel its own grain" />
					<Slider label="In shadows" bind:value={params.grainShadows} min={0} max={200} unit="%" reset={DEFAULTS.grainShadows} />
					<Slider label="In midtones" bind:value={params.grainMidtones} min={0} max={200} unit="%" reset={DEFAULTS.grainMidtones} />
					<Slider label="In highlights" bind:value={params.grainHighlights} min={0} max={200} unit="%" reset={DEFAULTS.grainHighlights} />
					<div class="cell-action">
						{@render resetButton('grain')}
						<button class="ghost" disabled={!params.amount} onclick={() => (params.seed = (Math.random() * 2 ** 31) | 0)} title="Same settings, a different random grain">
							<Dices size={17} strokeWidth={1.9} />
							New pattern
						</button>
					</div>
				</div>
			</div>
		</div>
	{/if}
	{#if vertical}
		<div class="dock-foot" data-drag>{@render output()}</div>
	{/if}
</section>

{#if confirm}
	<Confirm title={confirm.title} body={confirm.body} actions={confirm.actions} oncancel={() => (confirm = null)} />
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
		inset: 42px 0 200px 0;
		display: grid;
		transition: inset 0.2s ease-out;
		place-content: center;
		justify-items: center;
		gap: 14px;
		text-align: center;
	}
	.empty.side-top {
		inset: 260px 0 0 0;
	}
	.empty.side-left {
		inset: 42px 0 0 376px;
	}
	.empty.side-right {
		inset: 42px 376px 0 0;
	}
	.empty p {
		margin: 0;
		color: var(--ink-2);
	}
	.recent {
		width: min(640px, 90vw);
		margin-top: 26px;
		text-align: left;
	}
	.recent-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		margin-bottom: 10px;
	}
	.recent h2 {
		margin: 0;
		font-size: 13px;
		font-weight: 500;
		color: var(--ink-2);
	}
	.recent ul {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 12px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.recent li {
		position: relative;
		min-width: 0;
	}
	.thumb {
		display: grid;
		gap: 6px;
		width: 100%;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink-2);
		text-align: left;
	}
	.thumb img,
	.ph {
		display: block;
		width: 100%;
		aspect-ratio: 4 / 3;
		object-fit: cover;
		border-radius: 8px;
		background: rgb(255 255 255 / 0.04);
		box-shadow: inset 0 0 0 1px var(--line);
		opacity: 0.85;
	}
	.thumb:hover img {
		opacity: 1;
	}
	.thumb:hover,
	.thumb:focus-visible {
		color: var(--ink);
	}
	.thumb:focus-visible {
		outline: none;
	}
	.thumb:focus-visible img {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.rname {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 13.5px;
	}
	.rx {
		position: absolute;
		top: 6px;
		right: 6px;
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border: 0;
		border-radius: 6px;
		background: rgb(20 20 20 / 0.7);
		color: var(--ink-2);
		opacity: 0;
	}
	.recent li:hover .rx,
	.rx:focus-visible {
		opacity: 1;
	}
	.rx:hover {
		color: var(--ink);
	}
	.open {
		border: 1px solid var(--line);
		background: rgb(255 255 255 / 0.05);
		color: var(--ink);
		padding: 13px 28px;
		border-radius: 999px;
		font-size: 15px;
	}
	.open:hover {
		background: rgb(255 255 255 / 0.09);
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
		box-shadow: inset 0 0 0 2px rgb(255 255 255 / 0.25);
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
		border: 1px solid var(--line);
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
		box-shadow: 0 0 0 1px var(--line), 0 18px 50px rgb(0 0 0 / 0.35);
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
		border: 1px solid var(--line);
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
	[data-drag] {
		cursor: grab;
	}
	.dock :global(button),
	.dock :global(input),
	.dock :global(label),
	.dock :global([role='menu']) {
		cursor: default;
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
		box-shadow: inset 0 0 0 4px rgb(255 255 255 / 0.03);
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
		gap: 10px;
		padding: 9px 10px 9px 9px;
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
		width: 320px;
		max-width: none;
		max-height: calc(100vh - 82px);
		margin: 0;
		display: flex;
		flex-direction: column;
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
		max-height: none;
		border-top: 1px solid var(--line);
	}
	.vertical .panel {
		grid-template-columns: 1fr;
		padding: 18px 20px 20px;
		gap: 16px;
	}
	.dock-foot {
		display: flex;
		padding: 9px;
		border-top: 1px solid var(--line);
	}
	.dock-foot .out {
		flex: 1;
		justify-content: space-between;
	}
	.vertical.collapsed .dock-foot {
		border-top-color: transparent;
	}
	.dock:not(.collapsed):not(.vertical) .dock-head {
		border-bottom: 1px solid var(--line);
	}
	.dock.side-top:not(.collapsed) .dock-head {
		border-bottom: 1px solid var(--line);
	}
	.sep {
		flex: none;
		width: 1px;
		height: 20px;
		margin: 0 2px;
		background: var(--rule);
	}
	.tabs {
		display: flex;
		gap: 2px;
	}
	.tabs button {
		position: relative;
		display: flex;
		align-items: center;
		gap: 8px;
		height: 36px;
		min-width: 36px;
		justify-content: center;
		border: 0;
		background: none;
		color: var(--ink-2);
		padding: 0 11px 0 9px;
		border-radius: 10px;
		white-space: nowrap;
		font-weight: 520;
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
		background: var(--ink-2);
	}
	.tabs button[aria-selected='true'].changed::after {
		background: var(--ink);
	}
	.out {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.seg {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		padding: 2px;
		border-radius: 10px;
		background: rgb(255 255 255 / 0.04);
	}
	.seg button {
		border: 0;
		background: none;
		height: 30px;
		padding: 0 10px;
		border-radius: 8px;
		color: var(--ink-2);
		font-size: 13.5px;
		font-weight: 500;
		letter-spacing: 0.02em;
	}
	.seg button:hover {
		color: var(--ink);
	}
	.seg button[aria-pressed='true'] {
		color: var(--ink);
		background: rgb(255 255 255 / 0.1);
	}
	.dim {
		color: var(--ink-2);
		padding: 0 8px;
		font-variant-numeric: tabular-nums;
		font-size: 13.5px;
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
		outline-offset: 1px;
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
	.icon:focus-visible,
	.tabs button:focus-visible,
	.primary:focus-visible,
	.seg button:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 1px;
	}
	.ghost {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		white-space: nowrap;
		border: 1px solid var(--line);
		background: none;
		border-radius: 10px;
		padding: 7px 14px 7px 11px;
		color: var(--ink-2);
	}
	.ghost:hover:not(:disabled) {
		color: var(--ink);
		background: rgb(255 255 255 / 0.05);
	}
	.ghost:disabled {
		opacity: 0.4;
	}
	.primary {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		height: 34px;
		border: 0;
		border-radius: 10px;
		padding: 0 18px 0 14px;
		background: var(--ink);
		color: #161616;
		font-weight: 600;
		min-width: 112px;
	}
	.primary:hover:not(:disabled) {
		background: #fff;
	}
	.primary:disabled {
		opacity: 0.3;
	}

	.dock-body {
		max-height: 42vh;
		overflow-x: hidden;
		overflow-y: auto;
		scrollbar-width: thin;
		scrollbar-color: rgb(255 255 255 / 0.15) transparent;
		transition: height 0.18s cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.panels {
		position: relative;
	}
	.panel {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
		gap: 18px 32px;
		align-content: start;
		padding: 18px 24px 20px;
		opacity: 0;
		visibility: hidden;
		transform: translateY(3px);
		transition:
			opacity 0.12s ease-out,
			transform 0.12s ease-out,
			visibility 0s linear 0.12s;
	}
	.panel.on {
		position: relative;
		opacity: 1;
		visibility: visible;
		transform: none;
		transition:
			opacity 0.14s ease-out 0.03s,
			transform 0.14s ease-out 0.03s;
	}
	.cell-action {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 40px;
		grid-column: span 2;
	}
	.vertical .cell-action {
		grid-column: auto;
	}
	.text {
		border: 0;
		background: none;
		padding: 5px 4px;
		color: var(--ink-3);
		white-space: nowrap;
	}
	.text:hover {
		color: var(--ink);
	}

	@media (max-height: 760px) {
		.recent li:nth-child(n + 5) {
			display: none;
		}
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
