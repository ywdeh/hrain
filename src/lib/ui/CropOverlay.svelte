<script lang="ts">
	interface Props {
		rect: { left: number; top: number; width: number; height: number };
		imgW: number;
		imgH: number;
		crop: number[];
		ratio: number | null;
		armed: boolean;
	}
	let { rect, imgW, imgH, crop = $bindable(), ratio, armed = $bindable() }: Props = $props();

	type Handle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
	const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

	const scale = $derived(rect.width / imgW);
	const box = $derived({
		left: rect.left + crop[0] * rect.width,
		top: rect.top + crop[1] * rect.height,
		width: crop[2] * rect.width,
		height: crop[3] * rect.height
	});

	let active = $state<Handle | null>(null);

	function start(e: PointerEvent, h: Handle) {
		if (e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();
		const el = e.currentTarget as HTMLElement;
		el.setPointerCapture(e.pointerId);
		active = h;
		const sx = e.clientX;
		const sy = e.clientY;
		const c0 = { x: crop[0] * imgW, y: crop[1] * imgH, w: crop[2] * imgW, h: crop[3] * imgH };
		const min = Math.max(16, 40 / scale);
		const move = (ev: PointerEvent) => {
			const dx = (ev.clientX - sx) / scale;
			const dy = (ev.clientY - sy) / scale;
			const c = h === 'move' ? moveBy(c0, dx, dy) : ratio ? resizeLocked(c0, h, dx, dy, ratio, min) : resizeFree(c0, h, dx, dy, min);
			crop = [c.x / imgW, c.y / imgH, c.w / imgW, c.h / imgH];
		};
		const up = () => {
			active = null;
			el.removeEventListener('pointermove', move);
			el.removeEventListener('pointerup', up);
			el.removeEventListener('pointercancel', up);
		};
		el.addEventListener('pointermove', move);
		el.addEventListener('pointerup', up);
		el.addEventListener('pointercancel', up);
	}

	function draw(e: PointerEvent) {
		if (e.button !== 0 || ratio) return;
		e.preventDefault();
		const el = e.currentTarget as HTMLElement;
		el.setPointerCapture(e.pointerId);
		const ax = clamp((e.clientX - rect.left) / scale, 0, imgW);
		const ay = clamp((e.clientY - rect.top) / scale, 0, imgH);
		const min = Math.max(16, 40 / scale);
		const move = (ev: PointerEvent) => {
			const bx = clamp((ev.clientX - rect.left) / scale, 0, imgW);
			const by = clamp((ev.clientY - rect.top) / scale, 0, imgH);
			if (!armed && Math.hypot(bx - ax, by - ay) * scale < 4) return;
			const l = Math.min(ax, bx);
			const t = Math.min(ay, by);
			const w = Math.max(min, Math.abs(bx - ax));
			const h = Math.max(min, Math.abs(by - ay));
			const x = clamp(l, 0, imgW - w);
			const y = clamp(t, 0, imgH - h);
			crop = [x / imgW, y / imgH, w / imgW, h / imgH];
			armed = true;
			drawing = true;
		};
		const up = () => {
			drawing = false;
			el.removeEventListener('pointermove', move);
			el.removeEventListener('pointerup', up);
			el.removeEventListener('pointercancel', up);
		};
		el.addEventListener('pointermove', move);
		el.addEventListener('pointerup', up);
		el.addEventListener('pointercancel', up);
	}
	let drawing = $state(false);

	type Box = { x: number; y: number; w: number; h: number };
	const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

	function moveBy(c: Box, dx: number, dy: number): Box {
		return { ...c, x: clamp(c.x + dx, 0, imgW - c.w), y: clamp(c.y + dy, 0, imgH - c.h) };
	}

	function resizeFree(c: Box, h: Handle, dx: number, dy: number, min: number): Box {
		let l = c.x;
		let t = c.y;
		let r = c.x + c.w;
		let b = c.y + c.h;
		if (h.includes('w')) l = clamp(l + dx, 0, r - min);
		if (h.includes('e')) r = clamp(r + dx, l + min, imgW);
		if (h.includes('n')) t = clamp(t + dy, 0, b - min);
		if (h.includes('s')) b = clamp(b + dy, t + min, imgH);
		return { x: l, y: t, w: r - l, h: b - t };
	}

	function resizeLocked(c: Box, h: Handle, dx: number, dy: number, r: number, min: number): Box {
		const cx = c.x + c.w / 2;
		const cy = c.y + c.h / 2;
		if (h === 'e' || h === 'w') {
			const ax = h === 'e' ? c.x : c.x + c.w;
			let w = h === 'e' ? c.w + dx : c.w - dx;
			const maxW = Math.min(h === 'e' ? imgW - ax : ax, 2 * Math.min(cy, imgH - cy) * r);
			w = clamp(w, Math.max(min, min * r), maxW);
			const hh = w / r;
			return { x: h === 'e' ? ax : ax - w, y: cy - hh / 2, w, h: hh };
		}
		if (h === 'n' || h === 's') {
			const ay = h === 's' ? c.y : c.y + c.h;
			let hh = h === 's' ? c.h + dy : c.h - dy;
			const maxH = Math.min(h === 's' ? imgH - ay : ay, (2 * Math.min(cx, imgW - cx)) / r);
			hh = clamp(hh, Math.max(min, min / r), maxH);
			const w = hh * r;
			return { x: cx - w / 2, y: h === 's' ? ay : ay - hh, w, h: hh };
		}
		const east = h.includes('e');
		const south = h.includes('s');
		const ax = east ? c.x : c.x + c.w;
		const ay = south ? c.y : c.y + c.h;
		const wx = east ? c.w + dx : c.w - dx;
		const wy = (south ? c.h + dy : c.h - dy) * r;
		let w = Math.max(wx, wy);
		const maxW = Math.min(east ? imgW - ax : ax, (south ? imgH - ay : ay) * r);
		w = clamp(w, Math.max(min, min * r), maxW);
		const hh = w / r;
		return { x: east ? ax : ax - w, y: south ? ay : ay - hh, w, h: hh };
	}
</script>

<div class="crop" aria-hidden="true">
	{#if !ratio}
		<div
			class="draw"
			style="left: {rect.left}px; top: {rect.top}px; width: {rect.width}px; height: {rect.height}px"
			onpointerdown={draw}
			role="presentation"
		></div>
	{/if}
	{#if armed}
	<div class="shade" style="left: {rect.left}px; top: {rect.top}px; width: {rect.width}px; height: {box.top - rect.top}px"></div>
	<div class="shade" style="left: {rect.left}px; top: {box.top + box.height}px; width: {rect.width}px; height: {rect.top + rect.height - box.top - box.height}px"></div>
	<div class="shade" style="left: {rect.left}px; top: {box.top}px; width: {box.left - rect.left}px; height: {box.height}px"></div>
	<div class="shade" style="left: {box.left + box.width}px; top: {box.top}px; width: {rect.left + rect.width - box.left - box.width}px; height: {box.height}px"></div>
	<div
		class="box"
		class:busy={active !== null || drawing}
		style="left: {box.left}px; top: {box.top}px; width: {box.width}px; height: {box.height}px"
		onpointerdown={(e) => start(e, 'move')}
		role="presentation"
	>
		<i class="third v1"></i><i class="third v2"></i><i class="third h1"></i><i class="third h2"></i>
		{#each HANDLES as h}
			<span class="handle {h}" onpointerdown={(e) => start(e, h)} role="presentation"></span>
		{/each}
	</div>
	{/if}
</div>

<style>
	.crop {
		position: fixed;
		inset: 0;
		pointer-events: none;
	}
	.draw {
		position: absolute;
		pointer-events: auto;
		cursor: crosshair;
		touch-action: none;
	}
	.shade {
		position: absolute;
		background: rgb(10 10 10 / 0.7);
	}
	.box {
		position: absolute;
		box-shadow:
			inset 0 0 0 2px rgb(255 255 255 / 0.9),
			0 0 0 1px rgb(0 0 0 / 0.35);
		pointer-events: auto;
		cursor: move;
		touch-action: none;
		corner-shape: round;
	}
	.third {
		position: absolute;
		background: rgb(255 255 255 / 0.28);
		opacity: 0;
		transition: opacity 0.12s ease-out;
	}
	.box:hover .third,
	.box.busy .third {
		opacity: 1;
	}
	.v1,
	.v2 {
		top: 0;
		bottom: 0;
		width: 1px;
	}
	.v1 {
		left: 33.333%;
	}
	.v2 {
		left: 66.667%;
	}
	.h1,
	.h2 {
		left: 0;
		right: 0;
		height: 1px;
	}
	.h1 {
		top: 33.333%;
	}
	.h2 {
		top: 66.667%;
	}
	.handle {
		position: absolute;
		width: 28px;
		height: 28px;
		margin: -14px 0 0 -14px;
		pointer-events: auto;
		corner-shape: round;
	}
	.handle::before {
		content: '';
		position: absolute;
		left: 50%;
		top: 50%;
		width: 14px;
		height: 14px;
		margin: -7px 0 0 -7px;
		border-radius: 4px;
		background: #f4f4f4;
		box-shadow: 0 1px 6px rgb(0 0 0 / 0.5);
	}
	.handle.n::before,
	.handle.s::before {
		width: 26px;
		height: 6px;
		margin: -3px 0 0 -13px;
		border-radius: 3px;
	}
	.handle.e::before,
	.handle.w::before {
		width: 6px;
		height: 26px;
		margin: -13px 0 0 -3px;
		border-radius: 3px;
	}
	.nw {
		left: 0;
		top: 0;
		cursor: nwse-resize;
	}
	.n {
		left: 50%;
		top: 0;
		cursor: ns-resize;
	}
	.ne {
		left: 100%;
		top: 0;
		cursor: nesw-resize;
	}
	.e {
		left: 100%;
		top: 50%;
		cursor: ew-resize;
	}
	.se {
		left: 100%;
		top: 100%;
		cursor: nwse-resize;
	}
	.s {
		left: 50%;
		top: 100%;
		cursor: ns-resize;
	}
	.sw {
		left: 0;
		top: 100%;
		cursor: nesw-resize;
	}
	.w {
		left: 0;
		top: 50%;
		cursor: ew-resize;
	}
</style>
