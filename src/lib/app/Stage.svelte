<script lang="ts">
	import { editor } from '#lib/state/editor.svelte.ts';
	import { mix } from '#lib/state/mixer.svelte.ts';
	import { prefs } from '#lib/state/prefs.svelte.ts';
	import { view } from '#lib/state/view.svelte.ts';
	import { drag } from '#lib/core/drag.ts';
	import { frame } from '#lib/core/frame.ts';
	import { compositor } from './compositor.svelte.ts';
	import StartScreen from './StartScreen.svelte';

	let canvas: HTMLCanvasElement;
	$effect(() => {
		compositor.canvas = canvas;
	});

	function onPointerDown(e: PointerEvent) {
		if (!editor.doc || view.cropping || (e.button !== 0 && e.button !== 1)) return;
		if (e.button === 1) e.preventDefault();
		if (e.button === 0 && mix.picking) {
			const p = view.toImage(e.clientX, e.clientY);
			const b = mix.bandAt(editor.doc, p.x, p.y);
			if (b !== null) mix.band = b;
			mix.end();
			frame.schedule();
			return;
		}
		if (e.button === 0 && view.lockMode === 'placing') {
			const p = view.toImage(e.clientX, e.clientY);
			if (view.inRegion(p)) {
				view.lx = p.x;
				view.ly = p.y;
				view.lockMode = 'locked';
				frame.schedule();
			}
			return;
		}
		if (view.zoom === 'fit') return;
		view.panning = true;
		let last = { x: e.clientX, y: e.clientY };
		drag(e, {
			threshold: 0,
			grab: false,
			capture: e.currentTarget as Element,
			onMove: (ev) => {
				view.panBy(ev.clientX - last.x, ev.clientY - last.y);
				last = { x: ev.clientX, y: ev.clientY };
				frame.schedule();
			},
			onEnd: () => (view.panning = false),
			onCancel: () => (view.panning = false)
		});
	}

	function onPointerMove(e: PointerEvent) {
		view.pointerX = e.clientX;
		const d = editor.doc;
		if (!d) return;
		if (view.panning) return;
		const p = view.toImage(e.clientX, e.clientY);
		if (mix.picking) mix.under = p.x >= 0 && p.y >= 0 && p.x < d.width && p.y < d.height ? mix.bandAt(d, p.x, p.y) : null;
		if (view.lockMode !== 'locked' && view.inRegion(p)) {
			view.lx = p.x;
			view.ly = p.y;
		}
		frame.schedule();
	}

	function onWheel(e: WheelEvent) {
		if (!editor.doc || view.cropping) return;
		e.preventDefault();
		view.wheel(e);
	}

	function onDoubleClick(e: MouseEvent) {
		if (!editor.doc || view.cropping) return;
		if (view.zoom === 'fit') view.zoomAt(1, e.clientX, e.clientY);
		else view.zoomTo('fit');
	}

	$effect(() => {
		if (!view.cropping) return;
		const wheel = (e: WheelEvent) => {
			if (!editor.doc || (e.target as HTMLElement).closest('.win, .cropbar, .titlebar')) return;
			e.preventDefault();
			view.wheel(e);
		};
		const down = (e: PointerEvent) => {
			if (!editor.doc || view.zoom === 'fit' || !(e.button === 1 || (e.button === 0 && view.spaceDown))) return;
			e.preventDefault();
			e.stopPropagation();
			let from = { x: e.clientX, y: e.clientY };
			drag(e, {
				threshold: 0,
				grab: false,
				onMove: (ev) => {
					view.panBy(ev.clientX - from.x, ev.clientY - from.y);
					from = { x: ev.clientX, y: ev.clientY };
					frame.schedule();
				}
			});
		};
		window.addEventListener('wheel', wheel, { passive: false });
		window.addEventListener('pointerdown', down, true);
		return () => {
			window.removeEventListener('wheel', wheel);
			window.removeEventListener('pointerdown', down, true);
		};
	});

</script>

<canvas bind:this={canvas} class="gl" aria-hidden="true"></canvas>

<div
	class="stage"
	role="application"
	aria-label="Photo"
	class:pannable={editor.doc && view.zoom !== 'fit'}
	class:placing={(view.lockMode === 'placing' && prefs.showLoupe) || mix.picking}
	class:dragging={view.panning}
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={() => (view.panning = false)}
	onpointercancel={() => (view.panning = false)}
	onwheel={onWheel}
	ondblclick={onDoubleClick}
>
	{#if !editor.doc}
		<StartScreen />
	{/if}
</div>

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
	.stage.placing {
		cursor: crosshair;
	}
</style>
