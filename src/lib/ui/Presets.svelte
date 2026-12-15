<script lang="ts">
	import { BUILT_IN, encodeLook, decodeLook, type UserPreset, type Look } from '#lib/grain/params.ts';
	import { Check, X, ChevronsUpDown } from '@lucide/svelte';
	import { scale } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { motion, toast } from '#lib/toast.svelte.ts';

	interface Props {
		user: UserPreset[];
		onapply: (look: Look) => void;
		onsave: (name: string) => void;
		onimport: (name: string, look: Look) => void;
		ondelete: (name: string) => void;
		onreset: () => void;
		current: string | null;
		onpreview?: (look: Look | null) => void;
	}
	let { user, onapply, onsave, onimport, ondelete, onreset, current, onpreview }: Props = $props();
	$effect(() => {
		if (!open) onpreview?.(null);
	});

	let open = $state(false);
	let up = $state(true);
	let room = $state(600);
	let pos = $state({ left: 0, edge: 0 });
	let trigger: HTMLButtonElement;
	let menuEl = $state<HTMLDivElement>();
	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}
	function toggle() {
		if (open) return (open = false);
		const r = trigger.getBoundingClientRect();
		const above = r.top - 42 - 26;
		const below = window.innerHeight - r.bottom - 26;
		up = above >= below;
		room = Math.max(200, Math.min(720, up ? above : below));
		pos = { left: r.left - 6, edge: up ? window.innerHeight - r.top + 14 : r.bottom + 14 };
		open = true;
	}
	let name = $state('');
	let root: HTMLDivElement;
	let input = $state<HTMLInputElement>();

	function save(e: SubmitEvent) {
		e.preventDefault();
		const n = name.trim();
		if (!n) return input?.focus();
		const replaced = exists;
		onsave(n);
		name = '';
		toast(replaced ? `Replaced “${n}”` : `Saved “${n}”`);
	}
	let code = $state('');
	async function copyCode(p: UserPreset) {
		try {
			await navigator.clipboard.writeText(await encodeLook(p.name, p.params));
			toast(`Code for “${p.name}” copied`);
		} catch {
			toast('Could not copy the code', 'error');
		}
	}
	async function addCode(e: SubmitEvent) {
		e.preventDefault();
		if (!code.trim()) return;
		try {
			const { name: n, params } = await decodeLook(code);
			onimport(n, params);
			code = '';
			toast(`Added “${n}”`);
		} catch (err) {
			toast(err instanceof Error ? err.message : 'This code is damaged', 'error');
		}
	}
	const exists = $derived(user.some((p) => p.name.toLowerCase() === name.trim().toLowerCase()));
</script>

<svelte:window
	onpointerdown={(e) => open && !root.contains(e.target as Node) && !menuEl?.contains(e.target as Node) && (open = false)}
	onkeydown={(e) => open && e.key === 'Escape' && (open = false)}
/>

<div class="presets" bind:this={root}>
	<button class="trigger" bind:this={trigger} aria-expanded={open} aria-haspopup="true" onclick={toggle}>
		<span>{current ?? 'Custom'}</span>
		<ChevronsUpDown size={14} strokeWidth={1.9} class="caret" />
	</button>

	{#if open}
		<div class="menu" use:portal bind:this={menuEl} class:down={!up} style:left="{pos.left}px" style:bottom={up ? `${pos.edge}px` : undefined} style:top={up ? undefined : `${pos.edge}px`} style:max-height="{room}px" role="menu" tabindex="-1" onpointerleave={() => onpreview?.(null)} data-glass transition:scale={{ start: 0.97, duration: motion(120), easing: cubicOut }}>
			<form class="save" onsubmit={save}>
				<input bind:this={input} bind:value={name} placeholder="Name this look" aria-label="Preset name" maxlength="40" />
				<button type="submit">{exists ? 'Replace' : 'Save'}</button>
			</form>

			<form class="save code" onsubmit={addCode}>
				<input bind:value={code} placeholder="Paste a code" aria-label="Preset code" />
				<button type="submit" disabled={!code.trim()}>Add</button>
			</form>

			<div class="item" class:on={current === 'Original'}>
				<button role="menuitem" onpointerenter={() => onpreview?.({})} onfocus={() => onpreview?.({})} onclick={() => { onpreview?.(null); onreset(); open = false; }}>Original</button>
				{#if current === 'Original'}<Check size={15} strokeWidth={1.8} class="tick" />{/if}
			</div>

			{#if user.length}
				<hr />
				{#each user as p (p.name)}
					<div class="item" class:on={current === p.name}>
						<button role="menuitem" onpointerenter={() => onpreview?.(p.params)} onfocus={() => onpreview?.(p.params)} onclick={() => { onpreview?.(null); onapply(p.params); open = false; }}>{p.name}</button>
						{#if current === p.name}<Check size={15} strokeWidth={1.8} class="tick" />{/if}
						<button class="code-btn" aria-label="Copy code of {p.name}" onclick={() => copyCode(p)}>Code</button>
						<button class="del" aria-label="Delete {p.name}" onclick={() => ondelete(p.name)}>
							<X size={13} strokeWidth={1.8} />
						</button>
					</div>
				{/each}
			{/if}

			{#each [BUILT_IN.filter((b) => !b.stock), BUILT_IN.filter((b) => b.stock)] as group}
				<hr />
				{#each group as p}
					<div class="item" class:on={current === p.name}>
						<button role="menuitem" onpointerenter={() => onpreview?.(p.params)} onfocus={() => onpreview?.(p.params)} onclick={() => { onpreview?.(null); onapply(p.params); open = false; }}>{p.name}</button>
						{#if current === p.name}<Check size={15} strokeWidth={1.8} class="tick" />{/if}
					</div>
				{/each}
			{/each}
		</div>
	{/if}
</div>

<style>
	.presets {
		position: relative;
	}
	.trigger {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 34px;
		border: 0;
		background: rgb(255 255 255 / 0.05);
		color: var(--ink);
		border-radius: 10px;
		padding: 0 8px 0 10px;
		width: 168px;
		max-width: 100%;
	}
	.trigger :global(.caret) {
		margin-left: auto;
		color: var(--ink-3);
	}
	.trigger span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.trigger :global(svg) {
		flex: none;
		color: var(--ink-2);
	}
	.trigger:hover,
	.trigger[aria-expanded='true'] {
		background: rgb(255 255 255 / 0.07);
	}
	.menu {
		position: fixed;
		transform-origin: bottom left;
		width: 280px;
		max-height: min(82vh, 720px);
		overflow-y: auto;
		scrollbar-width: none;
		overscroll-behavior: contain;
		padding: 8px;
		border-radius: 14px;
		background: var(--glass-strong);
		backdrop-filter: blur(20px) saturate(1.3);
		-webkit-backdrop-filter: blur(20px) saturate(1.3);
		border: var(--stroke) solid var(--line);
		box-shadow: 0 20px 60px rgb(0 0 0 / 0.5);
		z-index: 20;
	}
	.menu.down {
		transform-origin: top left;
	}
	.save {
		display: flex;
		gap: 6px;
		padding: 4px 4px 8px;
		border-bottom: var(--stroke) solid var(--rule);
		margin-bottom: 4px;
	}
	.save input {
		flex: 1;
		min-width: 0;
		font: inherit;
		color: var(--ink);
		background: rgb(255 255 255 / 0.06);
		border: 1px solid transparent;
		border-radius: 6px;
		padding: 7px 10px;
		user-select: text;
		-webkit-user-select: text;
	}
	.save input:focus {
		outline: none;
		border-color: var(--ink-3);
	}
	.menu::-webkit-scrollbar {
		display: none;
	}
	.save button {
		flex: none;
		width: 72px;
		text-align: center;
		border: 0;
		border-radius: 6px;
		padding: 0 12px;
		background: var(--ink);
		color: #161616;
		font-weight: 600;
		font-variation-settings: 'wght' 600;
	}
	.save.code {
		padding-top: 0;
		margin-bottom: 4px;
	}
	.save:not(.code) {
		border-bottom: 0;
		margin-bottom: 0;
	}
	.save.code button:disabled {
		opacity: 0.4;
	}
	.code-btn {
		flex: none;
		height: 26px;
		margin-right: 4px;
		padding: 0 8px;
		border: 0;
		border-radius: 6px;
		background: rgb(255 255 255 / 0.07);
		color: var(--ink-2);
		font: inherit;
		font-size: 12px;
	}
	.code-btn:hover {
		background: rgb(255 255 255 / 0.15);
		color: var(--ink);
	}
	hr {
		margin: 6px 4px;
		border: 0;
		border-top: var(--stroke) solid var(--rule);
	}
	.item {
		display: flex;
		align-items: center;
		border-radius: 6px;
	}
	.item:hover {
		background: rgb(255 255 255 / 0.07);
	}
	.item.on {
		background: rgb(255 255 255 / 0.1);
	}
	.item :global(.tick) {
		flex: none;
		margin-right: 8px;
		color: var(--ink);
	}
	.item button[role='menuitem'] {
		flex: 1;
		text-align: left;
		border: 0;
		background: none;
		color: var(--ink);
		padding: 8px 10px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.del {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		margin-right: 4px;
		border: 0;
		border-radius: 6px;
		background: none;
		color: var(--ink-3);
	}
	.del:hover {
		color: var(--ink);
		background: rgb(255 255 255 / 0.1);
	}
</style>
