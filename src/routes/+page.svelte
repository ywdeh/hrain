<script lang="ts">
	import { onMount } from 'svelte';
	import { GrainRenderer, type View, type Glass } from '#lib/grain/renderer.ts';
	import {
		Sun, Palette, Blend, Contrast, Aperture, Film, RotateCcw, Dices, Fullscreen, ZoomIn,
		PictureInPicture2, SquareSplitHorizontal, Download, ChevronDown, ChevronUp
	} from '@lucide/svelte';
	import Confirm, { type Action } from '#lib/ui/Confirm.svelte';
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
		bitmap: ImageBitmap;
		width: number;
		height: number;
		scaledFrom?: [number, number];
		params: GrainParams;
		baseline: string;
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

	let needProcess = false;
	let frame = 0;

	const TITLE_H = 42;
	const dpr = () => window.devicePixelRatio || 1;

	function safeRect() {
		const W = window.innerWidth;
		const gap = 24;
		const d = dockEl.getBoundingClientRect();
		return { l: gap, t: TITLE_H + gap, r: W - gap, b: Math.max(TITLE_H + gap + 60, d.top - gap) };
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
		}
		syncFit();
		const views: View[] = [{ x: 0, y: 0, w: cw, h: ch, zoom: currentZoom(), cx: center.x, cy: center.y }];
		const glass: Glass[] = [];
		for (const el of document.querySelectorAll<HTMLElement>('[data-glass]')) {
			const r = el.getBoundingClientRect();
			if (r.width < 1 || r.height < 1) continue;
			const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
			glass.push({ x: r.left * d, y: r.top * d, w: r.width * d, h: r.height * d, r: radius * d });
		}
		if (showLoupe && loupeEl) {
			const l = loupeEl.getBoundingClientRect();
			if (l.width > 0) views.push({ x: l.left * d, y: l.top * d, w: l.width * d, h: l.height * d, zoom: loupeZoom, cx: loupe.x, cy: loupe.y });
		}
		renderer.draw(views, comparing, glass);
	}

	$effect(() => {
		JSON.stringify(params);
		schedule(true);
	});
	$effect(() => {
		void zoom, loupeZoom, comparing, showLoupe, tab, collapsed, loupeEl;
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
		error = '';
		const problems: string[] = [];
		const skipped: string[] = [];
		let lastId: number | null = null;
		for (const src of list) {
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
					zoom: 'fit',
					center: { x: dec.width / 2, y: dec.height / 2 },
					loupe: { x: dec.width / 2, y: dec.height / 2 }
				};
				docs = [...docs, d];
				lastId = d.id;
				if (src.path) remember(src.path, dec.bitmap);
			} catch (err) {
				problems.push(`Could not open ${src.file?.name ?? fileName(src.path!)}. ${err instanceof Error ? err.message : ''}`.trim());
			} finally {
				loading--;
			}
		}
		if (skipped.length) problems.push(`${skipped.join(', ')} ${skipped.length > 1 ? 'are not images' : 'is not an image'} this app can open.`);
		error = problems.join(' ');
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
			error = err instanceof Error ? err.message : String(err);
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
			const ok = await save(px, d.width, d.height, d.name, format, quality);
			if (ok) {
				d.baseline = JSON.stringify(snap);
				docs = [...docs];
				exportNote = 'Exported';
				setTimeout(() => exportNote === 'Exported' && (exportNote = ''), 2500);
			}
			return ok;
		} catch (err) {
			exportNote = `Export failed. ${err instanceof Error ? err.message : String(err)}`;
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
	function resetTab() {
		const f = fresh() as unknown as Record<string, unknown>;
		const p = params as unknown as Record<string, unknown>;
		for (const k of TAB_KEYS[tab]) p[k] = f[k];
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
		} else if (mod && ['r', 'p', 'f', 'g', 'u'].includes(key)) {
			e.preventDefault();
		} else if (!typing && !mod && doc) {
			if (e.key === '0') zoomTo('fit');
			if (e.key === '1') zoomTo(1);
			if (e.key === '2') zoomTo(2);
			if (key === 'd') showLoupe = !showLoupe;
			if (key === 'h') collapsed = !collapsed;
		}
	}

	onMount(() => {
		userPresets = loadUserPresets();
		recent = isTauri() ? loadRecent() : [];
		let undrop: (() => void) | undefined;
		if (isTauri()) {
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
		const ro = new ResizeObserver(() => schedule());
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
		<div class="empty">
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
		{#if zoom !== 'fit' && zoom !== 1}<span class="dim">{zoomLabel}</span>{/if}
		<button class="icon" aria-pressed={zoom === 'fit'} aria-label="Fit to window" title="Fit to window (0)" onclick={() => zoomTo('fit')}>
			<Fullscreen size={17} strokeWidth={1.6} />
		</button>
		<button class="icon" aria-pressed={zoom === 1} aria-label="Actual pixels" title="Actual pixels, 100% (1)" onclick={() => zoomTo(1)}>
			<ZoomIn size={17} strokeWidth={1.6} />
		</button>
		<span class="sep" aria-hidden="true"></span>
		<button class="icon" aria-pressed={showLoupe} aria-label="Loupe" title="Loupe: grain detail under the cursor (D)" onclick={() => (showLoupe = !showLoupe)}>
			<PictureInPicture2 size={17} strokeWidth={1.6} />
		</button>
		<button
			class="icon"
			aria-pressed={comparing}
			aria-label="Compare with original"
			title="Hold to see the original (or hold \)"
			onpointerdown={() => (comparing = true)}
			onpointerup={() => (comparing = false)}
			onpointerleave={() => (comparing = false)}
		>
			<SquareSplitHorizontal size={17} strokeWidth={1.6} />
		</button>
	{/if}
</TitleBar>

{#if showLoupe && doc}
	<figure class="loupe">
		<div class="lens" bind:this={loupeEl}></div>
		<figcaption>
			{#each [1, 2, 4] as z}
				<button aria-pressed={loupeZoom === z} onclick={() => (loupeZoom = z)}>{z * 100}%</button>
			{/each}
		</figcaption>
	</figure>
{/if}

{#if doc && (error || doc.scaledFrom)}
	<p class="toast" role="status" data-glass>
		{error || `Reduced from ${doc.scaledFrom?.[0]} × ${doc.scaledFrom?.[1]} to fit this GPU`}
	</p>
{/if}

<section class="dock" class:collapsed bind:this={dockEl} aria-label="Adjustments" data-glass>
	<div class="dock-head">
		<Presets
			user={userPresets}
			current={currentPreset}
			onapply={applyPreset}
			onsave={savePreset}
			ondelete={deletePreset}
			onreset={resetAll}
		/>
		<span class="sep" aria-hidden="true"></span>
		<div class="tabs" role="tablist" aria-label="Adjustments">
			{#each tabs as t}
				<button
					role="tab"
					aria-selected={tab === t.id}
					aria-label={t.label}
					title="{t.label}: {t.hint}"
					class:changed={changedTabs.has(t.id)}
					onclick={() => {
						if (tab === t.id && !collapsed) collapsed = true;
						else {
							tab = t.id;
							collapsed = false;
						}
					}}
				>
					<t.icon size={17} strokeWidth={1.6} />
					{#if tab === t.id && !collapsed}<span>{t.label}</span>{/if}
				</button>
			{/each}
		</div>
		{#if !collapsed && changedTabs.has(tab)}
			<button class="icon" aria-label="Reset {tabs.find((t) => t.id === tab)?.label}" title="Reset {tabs.find((t) => t.id === tab)?.label.toLowerCase()}" onclick={resetTab}>
				<RotateCcw size={16} strokeWidth={1.6} />
			</button>
		{/if}

		<div class="out">
			<div class="seg" role="group" aria-label="Format">
				<button aria-pressed={format === 'jpeg'} onclick={() => (format = 'jpeg')} title="Export as JPEG, quality {quality}">JPG</button>
				<button aria-pressed={format === 'png'} onclick={() => (format = 'png')} title="Export as PNG, lossless">PNG</button>
			</div>
			<button class="primary" disabled={!doc || exporting} onclick={exportImage} title="Export (Ctrl+E)">
				<Download size={16} strokeWidth={1.9} />
				{exporting ? 'Exporting…' : exportNote === 'Exported' ? 'Exported' : 'Export'}
			</button>
			<button class="icon" aria-label={collapsed ? 'Show adjustments' : 'Hide adjustments'} title="{collapsed ? 'Show' : 'Hide'} adjustments (H)" onclick={() => (collapsed = !collapsed)}>
				{#if collapsed}<ChevronUp size={17} strokeWidth={1.6} />{:else}<ChevronDown size={17} strokeWidth={1.6} />{/if}
			</button>
		</div>
	</div>

	{#if !collapsed}
		<div class="dock-body" role="tabpanel">
			{#if tab === 'light'}
				<Slider label="Exposure" bind:value={params.exposure} min={-3} max={3} step={0.05} digits={2} reset={0} />
				<Slider label="Contrast" bind:value={params.contrast} min={-100} max={100} reset={0} />
				<Slider label="Highlights" bind:value={params.highlights} min={-100} max={100} reset={0} />
				<Slider label="Shadows" bind:value={params.shadows} min={-100} max={100} reset={0} />
				<Slider label="Whites" bind:value={params.whites} min={-100} max={100} reset={0} />
				<Slider label="Blacks" bind:value={params.blacks} min={-100} max={100} reset={0} />
			{:else if tab === 'colour'}
				<Slider label="Temperature" bind:value={params.temperature} min={-100} max={100} reset={0} hint="Cooler to warmer" />
				<Slider label="Tint" bind:value={params.tint} min={-100} max={100} reset={0} hint="Greener to more magenta" />
				<Slider label="Vibrance" bind:value={params.vibrance} min={-100} max={100} reset={0} hint="Saturation that spares already-strong colours" />
				<Slider label="Saturation" bind:value={params.saturation} min={-100} max={100} reset={0} />
			{:else if tab === 'mixer'}
				<Mixer bind:mixer={params.mixer} />
			{:else if tab === 'detail'}
				<Slider label="Clarity" bind:value={params.clarity} min={-100} max={100} reset={0} hint="Local contrast in midtones" />
				<Slider label="Sharpen" bind:value={params.sharpen} min={0} max={100} reset={0} />
				<Slider label="Vignette" bind:value={params.vignette} min={-100} max={100} reset={0} hint="Darkens or lightens the corners" />
				<Slider label="Fade" bind:value={params.fade} min={0} max={100} reset={0} hint="Lifts the blacks, like a faded print" />
			{:else if tab === 'grain'}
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
			{:else}
				<Tint label="Grain colour" bind:color={params.grainTint} bind:amount={params.grainTintAmount}
					resetColor={DEFAULTS.grainTint} hint="Gives the grain itself a colour" />
				<Tint label="Shadows" bind:color={params.shadowTint} bind:amount={params.shadowTintAmount}
					resetColor={DEFAULTS.shadowTint} hint="Tints the dark parts of the photo" />
				<Tint label="Highlights" bind:color={params.highlightTint} bind:amount={params.highlightTintAmount}
					resetColor={DEFAULTS.highlightTint} hint="Tints the bright parts of the photo" />
			{/if}
			{#if tab === 'grain'}
				<div class="cell-action">
					<button class="ghost" disabled={!params.amount} onclick={() => (params.seed = (Math.random() * 2 ** 31) | 0)} title="Same settings, a different random grain">
						<Dices size={15} strokeWidth={1.6} />
						New pattern
					</button>
				</div>
			{/if}
		</div>
	{/if}
	{#if exportNote && exportNote !== 'Exported'}<p class="error note" role="alert">{exportNote}</p>{/if}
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
		place-content: center;
		justify-items: center;
		gap: 14px;
		text-align: center;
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
		font-size: 12.5px;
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
	.toast {
		position: fixed;
		left: 50%;
		top: 56px;
		transform: translateX(-50%);
		margin: 0;
		padding: 8px 16px;
		border-radius: 999px;
		background: var(--glass);
		backdrop-filter: blur(18px);
		-webkit-backdrop-filter: blur(18px);
		color: var(--ink-2);
		font-size: 12.5px;
	}

	.loupe {
		position: fixed;
		top: 58px;
		right: 16px;
		margin: 0;
		border-radius: 14px;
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
		border-radius: 9px;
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
		border-radius: 6px;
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
		border-radius: 18px;
		background: var(--glass);
		backdrop-filter: blur(20px) saturate(1.35);
		-webkit-backdrop-filter: blur(20px) saturate(1.35);
		border: 1px solid var(--line);
		box-shadow: 0 24px 60px rgb(0 0 0 / 0.4);
	}
	.dock-head {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px 12px;
	}
	.dock:not(.collapsed) .dock-head {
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
		gap: 4px;
	}
	.tabs button {
		position: relative;
		display: flex;
		align-items: center;
		gap: 8px;
		height: 34px;
		min-width: 34px;
		justify-content: center;
		border: 0;
		background: none;
		color: var(--ink-2);
		padding: 0 9px;
		border-radius: 10px;
		white-space: nowrap;
	}
	.tabs button:hover {
		color: var(--ink);
		background: rgb(255 255 255 / 0.04);
	}
	.tabs button[aria-selected='true'] {
		color: var(--ink);
		background: rgb(255 255 255 / 0.09);
		padding: 0 14px 0 11px;
	}
	.collapsed .tabs button[aria-selected='true'] {
		background: none;
		padding: 0 9px;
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
		margin-left: auto;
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
		font-size: 12.5px;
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
		font-size: 12.5px;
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
	.icon:hover {
		color: var(--ink);
		background: rgb(255 255 255 / 0.06);
	}
	.icon[aria-pressed='true'] {
		color: var(--ink);
		background: rgb(255 255 255 / 0.1);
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
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
		gap: 18px 40px;
		align-items: start;
		padding: 22px 28px 24px;
		min-height: 148px;
		max-height: 40vh;
		overflow-y: auto;
		scrollbar-width: thin;
		scrollbar-color: rgb(255 255 255 / 0.15) transparent;
	}
	.cell-action {
		display: flex;
		align-items: center;
		min-height: 40px;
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
	.note {
		position: absolute;
		right: 20px;
		bottom: calc(100% + 10px);
		margin: 0;
		padding: 8px 14px;
		border-radius: 10px;
		background: var(--glass);
	}

	@media (max-height: 760px) {
		.recent li:nth-child(n + 5) {
			display: none;
		}
	}
	@media (max-width: 1000px) {
		.tabs button[aria-selected='true'] span {
			display: none;
		}
		.tabs button[aria-selected='true'] {
			padding: 0 9px;
		}
	}
	@media (max-width: 900px) {
		.dock-head {
			flex-wrap: wrap;
			row-gap: 6px;
		}
		.loupe {
			display: none;
		}
	}
</style>
