<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { frame } from '#lib/core/frame.ts';
	import { GrainRenderer } from '#lib/grain/renderer.ts';
	import { handleBridge } from '#lib/bridge.ts';
	import { isTauri } from '#lib/io.ts';
	import { prepareWindow, windowReady } from '#lib/native.svelte.ts';
	import Confirm from '#lib/ui/Confirm.svelte';
	import Keys from '#lib/ui/Keys.svelte';
	import NewCanvas from '#lib/ui/NewCanvas.svelte';
	import Toasts from '#lib/ui/Toasts.svelte';
	import TitleBar from '#lib/ui/TitleBar.svelte';
	import Tooltip from '#lib/ui/Tooltip.svelte';
	import { editor } from '#lib/state/editor.svelte.ts';
	import { engine } from '#lib/state/engine.svelte.ts';
	import { layout } from '#lib/state/layout.svelte.ts';
	import { prefs } from '#lib/state/prefs.svelte.ts';
	import { presets } from '#lib/state/presets.svelte.ts';
	import { recents } from '#lib/state/recents.svelte.ts';
	import { ui } from '#lib/state/ui.svelte.ts';
	import { onKey } from '#lib/app/actions.ts';
	import { bridgeApi } from '#lib/app/bridgeApi.svelte.ts';
	import { compositor } from '#lib/app/compositor.svelte.ts';
	import { exportAll, exportImage } from '#lib/app/exporter.svelte.ts';
	import { activate, createCanvas, isQuitting, openDialog, openFiles, openPaths, requestClose, requestQuit, requestUpdate } from '#lib/app/session.ts';
	import CropBar from '#lib/app/CropBar.svelte';
	import Dock from '#lib/app/Dock.svelte';
	import DragCues from '#lib/app/DragCues.svelte';
	import Inspector from '#lib/app/Inspector.svelte';
	import LayerWindow from '#lib/app/LayerWindow.svelte';
	import Overlays from '#lib/app/Overlays.svelte';
	import Stage from '#lib/app/Stage.svelte';
	import TitleTools from '#lib/app/TitleTools.svelte';

	const doc = $derived(editor.doc);
	if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__hr = { editor, engine, layout, prefs, ui };

	onMount(() => {
		prepareWindow().finally(windowReady);
		presets.load();
		prefs.load();
		layout.load();
		recents.load();
		layout.measure();
		const stops = [prefs.watch(), editor.watch(), layout.watch(), compositor.watch()];
		editor.onChange = () => frame.schedule(true);

		const noZoom = (e: WheelEvent) => {
			if (e.ctrlKey) e.preventDefault();
		};
		window.addEventListener('wheel', noZoom, { passive: false });

		const unlisten: (() => void)[] = [];
		if (isTauri()) {
			import('@tauri-apps/api/core').then(async ({ invoke }) => {
				const paths = await invoke<string[]>('startup_paths').catch(() => []);
				if (paths.length) {
					const wait = () => (engine.renderer ? openPaths(paths) : setTimeout(wait, 50));
					wait();
				}
			});
			import('@tauri-apps/api/event').then(async ({ listen }) => {
				unlisten.push(await listen<string[]>('open-paths', (e) => openPaths(e.payload)));
				const { invoke } = await import('@tauri-apps/api/core');
				unlisten.push(
					await listen<{ id: number; op: string; args: Record<string, unknown> }>('bridge-request', async (e) => {
						const { id, op, args } = e.payload;
						try {
							const result = await handleBridge(op, args ?? {}, bridgeApi);
							await invoke('bridge_reply', { id, result, error: null });
						} catch (err) {
							await invoke('bridge_reply', { id, result: null, error: err instanceof Error ? err.message : String(err) });
						}
					})
				);
			});
			import('@tauri-apps/api/webview').then(async ({ getCurrentWebview }) => {
				unlisten.push(
					await getCurrentWebview().onDragDropEvent((e) => {
						const p = e.payload;
						if (p.type === 'enter') ui.dropping = true;
						else if (p.type === 'leave') ui.dropping = false;
						else if (p.type === 'drop') {
							ui.dropping = false;
							openPaths(p.paths);
						}
					})
				);
			});
			import('@tauri-apps/api/window').then(async ({ getCurrentWindow }) => {
				const w = getCurrentWindow();
				unlisten.push(
					await w.onCloseRequested((e) => {
						if (isQuitting() || !editor.dirtyIds.size) return;
						e.preventDefault();
						requestQuit(() => w.destroy());
					})
				);
			});
		}

		try {
			const r = new GrainRenderer(compositor.canvas!);
			r.oncommit = () => {
				compositor.histogramDirty();
				if (r.lastPasses > 0) engine.passMs = r.lastMs;
				frame.schedule();
			};
			engine.renderer = r;
		} catch (err) {
			ui.error = err instanceof Error ? err.message : String(err);
		}

		const onResize = () => {
			layout.measure();
			tick().then(() => compositor.renderNow());
		};
		const ro = new ResizeObserver(onResize);
		ro.observe(document.body);
		window.addEventListener('resize', onResize);
		const fade = () => frame.schedule();
		document.addEventListener('introstart', fade, true);
		document.addEventListener('outrostart', fade, true);
		const mo = new MutationObserver(() => frame.schedule());
		mo.observe(document.body, { childList: true, subtree: true });
		const beforeUnload = (e: BeforeUnloadEvent) => {
			if (!isTauri() && editor.dirtyIds.size) e.preventDefault();
		};
		window.addEventListener('beforeunload', beforeUnload);

		return () => {
			stops.forEach((s) => s());
			unlisten.forEach((u) => u());
			window.removeEventListener('wheel', noZoom);
			window.removeEventListener('resize', onResize);
			window.removeEventListener('beforeunload', beforeUnload);
			document.removeEventListener('introstart', fade, true);
			document.removeEventListener('outrostart', fade, true);
			ro.disconnect();
			mo.disconnect();
			engine.renderer?.destroy();
		};
	});

</script>

<svelte:window
	onkeydown={(e) => onKey(e, true)}
	onkeyup={(e) => onKey(e, false)}
	onblur={() => (ui.comparing = false)}
	oncontextmenu={(e) => {
		const t = e.target as HTMLElement;
		if (!(t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'text')) e.preventDefault();
	}}
	ondragstart={(e) => e.preventDefault()}
	ondragover={(e) => {
		e.preventDefault();
		if (e.dataTransfer?.types.includes('Files')) ui.dropping = true;
	}}
	ondragleave={(e) => {
		if (!e.relatedTarget) ui.dropping = false;
	}}
	ondrop={(e) => {
		e.preventDefault();
		ui.dropping = false;
		if (e.dataTransfer?.files.length) openFiles(e.dataTransfer.files);
	}}
/>

<Stage />

<TitleBar
	tabs={editor.docs.map((d) => ({ id: d.id, name: d.name, dirty: d.dirty }))}
	active={editor.activeId}
	onselect={activate}
	onclose={(id) => requestClose(id, exportImage)}
	onopen={openDialog}
	onnew={() => (ui.making = true)}
	multi={editor.docs.length > 1}
	canPaste={!!presets.clip}
	oncopy={doc ? () => presets.copy() : undefined}
	onpaste={doc && presets.clip ? () => presets.paste() : undefined}
	onpasteall={doc && presets.clip && editor.docs.length > 1 ? () => presets.paste(true) : undefined}
	onexportall={editor.docs.length > 1 && isTauri() ? exportAll : undefined}
	exportFormat={prefs.format}
	bind:quality={prefs.quality}
	onbeforeupdate={requestUpdate}
	bind:menuOpen={ui.menuOpen}
	onkeys={() => (ui.editingKeys = true)}
	onexport={doc
		? (f) => {
				prefs.format = f;
				exportImage();
			}
		: undefined}
>
	{#if doc}<TitleTools />{/if}
</TitleBar>

<Overlays />
<CropBar />
<Toasts />
<Tooltip />

{#if doc && (prefs.showLoupe || prefs.showHisto) && !layout.loupeIn && !ui.panelsHidden}
	<Inspector floating />
{/if}

<DragCues />
<Dock />
<LayerWindow />

{#if ui.editingKeys}
	<Keys onclose={() => (ui.editingKeys = false)} />
{/if}

{#if ui.making}
	<NewCanvas max={engine.renderer?.maxSize ?? 4096} oncreate={createCanvas} oncancel={() => (ui.making = false)} />
{/if}

{#if ui.ask}
	<Confirm title={ui.ask.title} body={ui.ask.body} actions={ui.ask.actions} oncancel={() => ui.dismiss()} />
{/if}

{#if ui.dropping}
	<div class="drop" aria-hidden="true"><p data-glass>Drop to open {editor.docs.length ? 'in new tabs' : ''}</p></div>
{/if}

<style>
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
</style>
