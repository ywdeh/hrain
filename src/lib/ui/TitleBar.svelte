<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { scale } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { Plus, X } from '@lucide/svelte';
	import avatar from '#lib/assets/hedwy.png';
	import appIcon from '#lib/assets/favicon.png';
	import { isTauri } from '#lib/io.ts';
	import { toast, wait, motion } from '#lib/toast.svelte.ts';
	import { native, systemMenu, snapFlyout } from '#lib/native.svelte.ts';

	interface Tab {
		id: number;
		name: string;
		dirty: boolean;
	}
	interface Props {
		tabs: Tab[];
		active: number | null;
		onselect: (id: number) => void;
		onclose: (id: number) => void;
		onopen: () => void;
		onexport?: (format: 'png' | 'jpeg') => void;
		onnew: () => void;
		multi?: boolean;
		canPaste?: boolean;
		oncopy?: () => void;
		onpaste?: () => void;
		onpasteall?: () => void;
		onexportall?: (format: 'png' | 'jpeg') => void;
		exportFormat?: 'png' | 'jpeg';
		exportScale?: number;
		exportDims?: string;
		onbeforeupdate?: (go: () => void) => void;
		children?: Snippet;
	}
	let { tabs, active, onselect, onclose, onopen, onnew, onexport, exportFormat, exportScale = $bindable(1), exportDims = '', onbeforeupdate, oncopy, onpaste, onpasteall, onexportall, children }: Props = $props();

	type Info = { version: string; notes: string };
	const desktop = isTauri();
	let maximized = $state(false);
	let version = $state('');
	let update = $state<Info | null>(null);
	let updating = $state(false);
	let updateError = $state('');
	let menuOpen = $state(false);
	let checking = $state(false);
	let menuRoot = $state<HTMLDivElement>();
	let snapTimer = 0;

	async function check(manual: boolean) {
		if (checking) return;
		checking = manual;
		try {
			const { invoke } = await import('@tauri-apps/api/core');
			const [found] = await Promise.all([invoke<Info | null>('check_update'), wait(manual ? 1100 : 0)]);
			update = found;
			if (manual && !found) {
				menuOpen = false;
				toast(`You have the latest version${version ? ` (${version})` : ''}.`);
			}
		} catch (e) {
			if (manual) toast(`Could not check for updates. ${String(e)}`, 'error');
		} finally {
			checking = false;
		}
	}

	async function openSite() {
		menuOpen = false;
		if (!desktop) return void window.open('https://hedwy.art', '_blank', 'noopener');
		try {
			const { invoke } = await import('@tauri-apps/api/core');
			await invoke('open_author_site');
		} catch (e) {
			toast(`Could not open hedwy.art. ${String(e)}`, 'error');
		}
	}

	async function connectAi() {
		menuOpen = false;
		try {
			const { invoke } = await import('@tauri-apps/api/core');
			await navigator.clipboard.writeText(await invoke<string>('bridge_config'));
			toast('Copied. Paste it into your AI app’s MCP settings');
		} catch (e) {
			toast(`Could not copy the settings. ${String(e)}`, 'error');
		}
	}

	async function installUpdate() {
		if (updating) return;
		updating = true;
		updateError = '';
		try {
			const { invoke } = await import('@tauri-apps/api/core');
			await invoke('install_update');
		} catch (e) {
			updateError = String(e);
			updating = false;
			toast(`Update failed. ${updateError}`, 'error');
		}
	}
	let win: import('@tauri-apps/api/window').Window | null = null;

	onMount(() => {
		if (!desktop) return;
		let unlisten: (() => void) | undefined;
		import('@tauri-apps/api/window').then(async ({ getCurrentWindow }) => {
			win = getCurrentWindow();
			maximized = await win.isMaximized();
			unlisten = await win.onResized(async () => (maximized = (await win?.isMaximized()) ?? false));
		});
		import('@tauri-apps/api/app').then(async ({ getVersion }) => (version = await getVersion())).catch(() => {});
		const t = setTimeout(() => check(false), 2500);
		let last = Date.now();
		const again = () => {
			if (Date.now() - last < 10 * 60 * 1000 || update) return;
			last = Date.now();
			check(false);
		};
		const every = setInterval(again, 30 * 60 * 1000);
		window.addEventListener('focus', again);
		return () => {
			unlisten?.();
			clearTimeout(t);
			clearInterval(every);
			window.removeEventListener('focus', again);
		};
	});
</script>

<svelte:window
	onpointerdown={(e) => menuOpen && menuRoot && !menuRoot.contains(e.target as Node) && (menuOpen = false)}
	onkeydown={(e) => menuOpen && e.key === 'Escape' && (menuOpen = false)}
	oncontextmenu={(e) => {
		const t = e.target as HTMLElement;
		if (t.hasAttribute?.('data-tauri-drag-region') && t.closest('.titlebar')) systemMenu(e.clientX, e.clientY);
	}}
/>

<header
	class="titlebar"
	data-tauri-drag-region
	data-glass={native.mica ? undefined : ''}
>
	<div class="appmenu" bind:this={menuRoot}>
		<button class="app" aria-haspopup="true" aria-expanded={menuOpen} onclick={() => (menuOpen = !menuOpen)}><img src={appIcon} alt="" draggable="false" />hrain{#if update}<i class="upd" aria-label="Update available"></i>{/if}</button>
		{#if menuOpen}
			<div class="menu" role="menu" data-glass transition:scale={{ start: 0.97, duration: motion(120), easing: cubicOut }}>
				<p class="ver">hrain {version}</p>
				<p class="cap">File</p>
				<button role="menuitem" class="item" onclick={() => { menuOpen = false; onopen(); }}>
					<span>Open photos</span>
					<kbd class="host">Ctrl O</kbd>
				</button>
				<button role="menuitem" class="item" onclick={() => { menuOpen = false; onnew(); }}>
					<span>New canvas</span>
					<kbd class="host">Ctrl N</kbd>
				</button>
				<p class="cap">Export</p>
				<div class="item inline" role="group" aria-label="Save as">
					<span>Save as</span>
					<span class="opts">
						<button disabled={!onexport} onclick={() => { menuOpen = false; onexport?.('png'); }}>PNG</button>
						<button disabled={!onexport} onclick={() => { menuOpen = false; onexport?.('jpeg'); }}>JPG</button>
					</span>
					<kbd class="host">Ctrl S</kbd>
				</div>
				{#if onexportall}
					<div class="item inline" role="group" aria-label="Save all as">
						<span>Save all as</span>
						<span class="opts">
							<button onclick={() => { menuOpen = false; onexportall?.('png'); }}>PNG</button>
							<button onclick={() => { menuOpen = false; onexportall?.('jpeg'); }}>JPG</button>
						</span>
					</div>
				{/if}
				<div class="item inline" role="group" aria-label="Export size">
					<span>Size</span>
					<span class="opts">
						{#each [[1, '100%'], [0.75, '75%'], [0.5, '50%'], [0.25, '25%']] as [v, l]}
							<button aria-pressed={exportScale === v} onclick={() => (exportScale = v as number)}>{l}</button>
						{/each}
					</span>
				</div>
				{#if exportDims}
					<p class="dims">{exportDims} px</p>
				{/if}
				<p class="cap">Settings</p>
				<button role="menuitem" class="item" disabled={!oncopy} onclick={() => { menuOpen = false; oncopy?.(); }}>
					<span>Copy settings</span>
					<kbd class="host">Ctrl Shift C</kbd>
				</button>
				<button role="menuitem" class="item" disabled={!onpaste} onclick={() => { menuOpen = false; onpaste?.(); }}>
					<span>Paste settings</span>
					<kbd class="host">Ctrl Shift V</kbd>
				</button>
				{#if onpasteall}
					<button role="menuitem" class="item" onclick={() => { menuOpen = false; onpasteall?.(); }}>
						<span>Paste settings to all photos</span>
					</button>
				{/if}
				<p class="cap">App</p>
				{#if desktop}
					{#if update}
						<button role="menuitem" class="item strong" disabled={updating} title={update.notes} onclick={() => (onbeforeupdate ? onbeforeupdate(installUpdate) : installUpdate())}>
							<span>{updating ? 'Updating…' : `Update to ${update.version} and restart`}</span>
						</button>
					{:else}
						<button role="menuitem" class="item" disabled={checking} onclick={() => check(true)}>
							<span>{checking ? 'Checking…' : 'Check for updates'}</span>
						</button>
					{/if}
					<button role="menuitem" class="item" onclick={connectAi}>
						<span>Connect AI app</span>
					</button>
				{/if}
				<button role="menuitem" class="item" onclick={openSite}>
					<img class="avatar" src={avatar} alt="" draggable="false" />
					<span>by hedwy</span>
					<span class="host">hedwy.art</span>
				</button>
			</div>
		{/if}
	</div>

	<div class="tabs" role="tablist" aria-label="Open photos" data-tauri-drag-region>
		{#each tabs as t (t.id)}
			<div class="tab" class:on={t.id === active} role="presentation">
				<button
					role="tab"
					aria-selected={t.id === active}
					class="label"
					data-keep-case
					title={t.dirty ? `${t.name} (edits not exported)` : t.name}
					onclick={() => onselect(t.id)}
					onauxclick={(e) => e.button === 1 && onclose(t.id)}
				>{t.name}</button>
				<button class="x" class:dirty={t.dirty} aria-label="Close {t.name}" title="Close (Ctrl+W)" onclick={() => onclose(t.id)}>
					<span class="dot" aria-hidden="true"></span>
					<X size={14} strokeWidth={1.8} />
				</button>
			</div>
		{/each}
		<button class="add" aria-label="Open photos" title="Open photos (Ctrl+O)" onclick={onopen}>
			<Plus size={16} strokeWidth={1.7} />
		</button>
	</div>

	{#if children}
		<div class="tools">{@render children()}</div>
	{/if}

	{#if desktop}
		<div class="win">
			<button aria-label="Minimise" onclick={() => win?.minimize()}>
				<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M0 5.5h10" stroke="currentColor" /></svg>
			</button>
			<button
				aria-label={maximized ? 'Restore' : 'Maximise'}
				onclick={() => {
					clearTimeout(snapTimer);
					win?.toggleMaximize();
				}}
				onpointerenter={() => (snapTimer = window.setTimeout(snapFlyout, 650))}
				onpointerleave={() => clearTimeout(snapTimer)}
			>
				{#if maximized}
					<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2.5 2.5V.5h7v7h-2M.5 2.5h7v7h-7z" fill="none" stroke="currentColor" /></svg>
				{:else}
					<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><rect x=".5" y=".5" width="9" height="9" fill="none" stroke="currentColor" /></svg>
				{/if}
			</button>
			<button class="close" aria-label="Close" onclick={() => win?.close()}>
				<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M.5.5l9 9M9.5.5l-9 9" stroke="currentColor" /></svg>
			</button>
		</div>
	{/if}
</header>

<style>
	.titlebar {
		position: fixed;
		inset: 0 0 auto 0;
		height: 42px;
		display: flex;
		align-items: stretch;
		z-index: 10;
		background: rgb(18 18 18 / 0.72);
		backdrop-filter: blur(20px) saturate(1.3);
		-webkit-backdrop-filter: blur(20px) saturate(1.3);
		border-bottom: var(--stroke) solid var(--line);
	}
	.appmenu {
		position: relative;
		display: flex;
		align-items: center;
		padding: 0 10px 0 8px;
	}
	.app {
		display: flex;
		align-items: center;
		gap: 7px;
		height: 30px;
		padding: 0 10px 0 7px;
		border: 0;
		border-radius: 8px;
		background: none;
		font-weight: 600;
		font-variation-settings: 'wght' 600;
		font-stretch: 100%;
		letter-spacing: -0.01em;
	}
	.app img {
		width: 18px;
		height: 18px;
	}
	.app:hover,
	.app[aria-expanded='true'] {
		background: rgb(255 255 255 / 0.07);
	}
	.menu {
		position: absolute;
		top: calc(100% + 4px);
		left: 6px;
		width: 330px;
		transform-origin: top left;
		padding: 6px;
		border-radius: 12px;
		background: var(--glass-strong);
		backdrop-filter: blur(20px) saturate(1.3);
		-webkit-backdrop-filter: blur(20px) saturate(1.3);
		border: var(--stroke) solid var(--line);
		box-shadow: 0 20px 60px rgb(0 0 0 / 0.5);
		z-index: 30;
	}
	.ver {
		margin: 6px 10px 2px;
		color: var(--ink-3);
		font-size: 12px;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		padding: 8px 10px;
		border: 0;
		border-radius: 8px;
		background: none;
		color: var(--ink);
		text-align: left;
	}
	.item:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.07);
	}
	.item:disabled {
		color: var(--ink-2);
	}
	.item.strong {
		font-weight: 600;
		font-variation-settings: 'wght' 600;
	}
	.avatar {
		width: 18px;
		height: 18px;
		flex: none;
		border-radius: 50%;
		corner-shape: round;
	}
	.cap {
		margin: 12px 10px 4px;
		color: var(--ink-3);
		font-size: 12px;
	}
	.dims {
		margin: -2px 10px 0;
		color: var(--ink-3);
		font-size: 12px;
		font-variant-numeric: tabular-nums;
	}
	.item.inline {
		min-height: 38px;
	}
	.item.inline > span:first-child {
		flex: none;
	}
	.item.inline .opts {
		display: flex;
		gap: 2px;
		margin-left: auto;
	}
	.item.inline .opts button {
		height: 28px;
		padding: 0 10px;
		border: 0;
		border-radius: 8px;
		background: rgb(255 255 255 / 0.06);
		color: var(--ink-2);
		font: inherit;
		font-size: 13px;
	}
	.item.inline .opts button:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.14);
		color: var(--ink);
	}
	.item.inline .opts button[aria-pressed='true'] {
		background: rgb(255 255 255 / 0.16);
		color: var(--ink);
	}
	.item.inline .opts button:disabled {
		opacity: 0.4;
	}
	kbd {
		font: inherit;
	}
	.host {
		margin-left: auto;
		color: var(--ink-3);
		font-size: 12px;
	}
	.tabs {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 2px;
		min-width: 0;
		padding-right: 12px;
	}
	.tab {
		display: flex;
		align-items: center;
		height: 30px;
		max-width: 200px;
		min-width: 70px;
		border-radius: 8px;
		color: var(--ink-2);
	}
	.tab:hover {
		background: rgb(255 255 255 / 0.04);
		color: var(--ink);
	}
	.tab.on {
		background: rgb(255 255 255 / 0.09);
		color: var(--ink);
	}
	.label {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		border: 0;
		background: none;
		color: inherit;
		padding: 0 4px 0 12px;
		height: 100%;
		text-align: left;
		cursor: default;
	}
	.x {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		margin-right: 4px;
		border: 0;
		border-radius: 5px;
		background: none;
		color: var(--ink-3);
		opacity: 0;
	}
	.tab:hover .x,
	.tab.on .x,
	.x.dirty,
	.x:focus-visible {
		opacity: 1;
	}
	.dot {
		display: none;
		width: 6px;
		height: 6px;
		border-radius: 50%;
		corner-shape: round;
		background: var(--ink-2);
	}
	.x.dirty .dot {
		display: block;
	}
	.x.dirty :global(svg) {
		display: none;
	}
	.x.dirty:hover .dot,
	.x.dirty:focus-visible .dot {
		display: none;
	}
	.x.dirty:hover :global(svg),
	.x.dirty:focus-visible :global(svg) {
		display: block;
	}
	.x:hover {
		color: var(--ink);
		background: rgb(255 255 255 / 0.1);
	}
	.add {
		display: grid;
		place-items: center;
		width: 30px;
		height: 30px;
		border: 0;
		border-radius: 8px;
		background: none;
		color: var(--ink-2);
		flex: none;
	}
	.add:hover {
		background: rgb(255 255 255 / 0.06);
		color: var(--ink);
	}
	.tools {
		display: flex;
		align-items: center;
		gap: 6px;
		padding-right: 8px;
	}
	.upd {
		width: 7px;
		height: 7px;
		margin: -8px 0 0 -2px;
		border-radius: 50%;
		corner-shape: round;
		background: #e5534b;
	}
	.win {
		display: flex;
	}
	.win button {
		width: 46px;
		border: 0;
		background: none;
		color: var(--ink-2);
		display: grid;
		place-items: center;
	}
	.win button:hover {
		background: rgb(255 255 255 / 0.08);
		color: var(--ink);
	}
	.win .close:hover {
		background: #c42b1c;
		color: #fff;
	}
</style>
