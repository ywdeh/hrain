<script lang="ts">
	import { BUILT_IN, type UserPreset, type Look } from '#lib/grain/params.ts';
	import { SwatchBook, Check, X } from '@lucide/svelte';

	interface Props {
		user: UserPreset[];
		onapply: (look: Look, full: boolean) => void;
		onsave: (name: string) => void;
		ondelete: (name: string) => void;
		onreset: () => void;
		current: string | null;
	}
	let { user, onapply, onsave, ondelete, onreset, current }: Props = $props();

	let open = $state(false);
	let name = $state('');
	let root: HTMLDivElement;
	let input = $state<HTMLInputElement>();

	function save(e: SubmitEvent) {
		e.preventDefault();
		const n = name.trim();
		if (!n) return input?.focus();
		onsave(n);
		name = '';
	}
	const exists = $derived(user.some((p) => p.name.toLowerCase() === name.trim().toLowerCase()));
</script>

<svelte:window
	onpointerdown={(e) => open && !root.contains(e.target as Node) && (open = false)}
	onkeydown={(e) => open && e.key === 'Escape' && (open = false)}
/>

<div class="presets" bind:this={root}>
	<button class="trigger" aria-expanded={open} aria-haspopup="true" onclick={() => (open = !open)} title="Presets: save and apply looks">
		<SwatchBook size={17} strokeWidth={1.6} />
		<span>{current ?? 'Custom'}</span>
	</button>

	{#if open}
		<div class="menu" role="menu" data-glass>
			<form class="save" onsubmit={save}>
				<input bind:this={input} bind:value={name} placeholder="Name this look" aria-label="Preset name" maxlength="40" />
				<button type="submit">{exists ? 'Replace' : 'Save'}</button>
			</form>

			<div class="item" class:on={current === 'Original'}>
				<button role="menuitem" onclick={() => { onreset(); open = false; }}>Original<span>Every setting back to zero</span></button>
				{#if current === 'Original'}<Check size={15} strokeWidth={1.8} class="tick" />{/if}
			</div>

			{#if user.length}
				<p class="head">Yours</p>
				{#each user as p (p.name)}
					<div class="item" class:on={current === p.name}>
						<button role="menuitem" onclick={() => { onapply(p.params, true); open = false; }}>{p.name}</button>
						{#if current === p.name}<Check size={15} strokeWidth={1.8} class="tick" />{/if}
						<button class="del" aria-label="Delete {p.name}" title="Delete" onclick={() => ondelete(p.name)}>
							<X size={13} strokeWidth={1.8} />
						</button>
					</div>
				{/each}
			{/if}

			<p class="head">Grain looks <span>Change grain and toning only</span></p>
			{#each BUILT_IN as p}
				<div class="item" class:on={current === p.name}>
					<button role="menuitem" onclick={() => { onapply(p.params, false); open = false; }}>{p.name}</button>
					{#if current === p.name}<Check size={15} strokeWidth={1.8} class="tick" />{/if}
				</div>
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
		padding: 0 12px 0 10px;
		max-width: 190px;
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
		position: absolute;
		left: -6px;
		bottom: calc(100% + 14px);
		width: 280px;
		max-height: min(70vh, 520px);
		overflow-y: auto;
		padding: 8px;
		border-radius: 14px;
		background: var(--glass-strong);
		backdrop-filter: blur(20px) saturate(1.3);
		-webkit-backdrop-filter: blur(20px) saturate(1.3);
		border: 1px solid var(--line);
		box-shadow: 0 20px 60px rgb(0 0 0 / 0.5);
		z-index: 20;
	}
	.save {
		display: flex;
		gap: 6px;
		padding: 4px 4px 8px;
		border-bottom: 1px solid var(--line);
		margin-bottom: 4px;
	}
	.save input {
		flex: 1;
		min-width: 0;
		font: inherit;
		color: var(--ink);
		background: rgb(255 255 255 / 0.06);
		border: 1px solid transparent;
		border-radius: 8px;
		padding: 7px 10px;
		user-select: text;
		-webkit-user-select: text;
	}
	.save input:focus {
		outline: none;
		border-color: var(--ink-3);
	}
	.save button {
		border: 0;
		border-radius: 8px;
		padding: 0 12px;
		background: var(--ink);
		color: #161616;
		font-weight: 600;
	}
	.head {
		margin: 12px 10px 4px;
		color: var(--ink-3);
		font-size: 12px;
	}
	.head span {
		display: block;
		margin-top: 1px;
	}
	.item {
		display: flex;
		align-items: center;
		border-radius: 8px;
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
	.item button[role='menuitem'] span {
		display: block;
		color: var(--ink-3);
		font-size: 12px;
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
