<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { isTauri } from '#lib/io.ts';

	interface Tab {
		id: number;
		name: string;
	}
	interface Props {
		tabs: Tab[];
		active: number | null;
		onselect: (id: number) => void;
		onclose: (id: number) => void;
		onopen: () => void;
		children?: Snippet;
	}
	let { tabs, active, onselect, onclose, onopen, children }: Props = $props();

	const desktop = isTauri();
	let maximized = $state(false);
	let version = $state('');
	let update = $state<{ version: string; notes: string } | null>(null);
	let updating = $state(false);
	let updateError = $state('');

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

		const t = setTimeout(async () => {
			try {
				const { invoke } = await import('@tauri-apps/api/core');
				update = await invoke<{ version: string; notes: string } | null>('check_update');
			} catch {
				update = null;
			}
		}, 2500);
		return () => {
			unlisten?.();
			clearTimeout(t);
		};
	});
</script>

<header class="titlebar" data-tauri-drag-region>
	<span class="app" data-tauri-drag-region title={version ? `Hrain ${version}` : 'Hrain'}>Hrain</span>

	<div class="tabs" role="tablist" aria-label="Open photos" data-tauri-drag-region>
		{#each tabs as t (t.id)}
			<div class="tab" class:on={t.id === active} role="presentation">
				<button
					role="tab"
					aria-selected={t.id === active}
					class="label"
					title={t.name}
					onclick={() => onselect(t.id)}
					onauxclick={(e) => e.button === 1 && onclose(t.id)}
				>{t.name}</button>
				<button class="x" aria-label="Close {t.name}" onclick={() => onclose(t.id)}>
					<svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><path d="M1 1l6 6M7 1L1 7" stroke="currentColor" stroke-width="1.2" /></svg>
				</button>
			</div>
		{/each}
		<button class="add" aria-label="Open photos" title="Open photos (Ctrl+O)" onclick={onopen}>
			<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M5 0.5v9M0.5 5h9" stroke="currentColor" stroke-width="1.2" /></svg>
		</button>
	</div>

	{#if children}
		<div class="tools">{@render children()}</div>
	{/if}

	{#if update}
		<button
			class="update"
			onclick={installUpdate}
			disabled={updating}
			title={updateError || update.notes || `Download ${update.version} and restart`}
		>{updateError ? 'Update failed, retry' : updating ? 'Updating…' : `Update to ${update.version}`}</button>
	{/if}

	{#if desktop}
		<div class="win">
			<button aria-label="Minimise" onclick={() => win?.minimize()}>
				<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M0 5.5h10" stroke="currentColor" /></svg>
			</button>
			<button aria-label={maximized ? 'Restore' : 'Maximise'} onclick={() => win?.toggleMaximize()}>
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
		backdrop-filter: blur(30px) saturate(1.3);
		-webkit-backdrop-filter: blur(30px) saturate(1.3);
		border-bottom: 1px solid var(--line);
	}
	.app {
		display: flex;
		align-items: center;
		padding: 0 18px 0 18px;
		font-weight: 600;
		font-stretch: 100%;
		letter-spacing: -0.01em;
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
	.x:focus-visible {
		opacity: 1;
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
		gap: 4px;
		padding-right: 10px;
	}
	.update {
		align-self: center;
		margin-right: 10px;
		border: 0;
		border-radius: 999px;
		padding: 5px 14px;
		background: var(--ink);
		color: #161616;
		font-size: 12.5px;
		font-weight: 600;
		white-space: nowrap;
	}
	.update:disabled {
		opacity: 0.6;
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
