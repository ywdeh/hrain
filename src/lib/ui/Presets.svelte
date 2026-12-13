<script lang="ts">
	import { BUILT_IN, type UserPreset, type Look } from '#lib/grain/params.ts';

	interface Props {
		user: UserPreset[];
		onapply: (look: Look, full: boolean) => void;
		onsave: (name: string) => void;
		ondelete: (name: string) => void;
	}
	let { user, onapply, onsave, ondelete }: Props = $props();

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
	<button class="trigger" aria-expanded={open} aria-haspopup="true" onclick={() => (open = !open)}>
		Presets
		<svg width="8" height="5" viewBox="0 0 8 5" aria-hidden="true"><path d="M.5 4.5 4 1l3.5 3.5" fill="none" stroke="currentColor" /></svg>
	</button>

	{#if open}
		<div class="menu" role="menu">
			<form class="save" onsubmit={save}>
				<input bind:this={input} bind:value={name} placeholder="Name this look" aria-label="Preset name" maxlength="40" />
				<button type="submit">{exists ? 'Replace' : 'Save'}</button>
			</form>

			{#if user.length}
				<p class="head">Yours</p>
				{#each user as p (p.name)}
					<div class="item">
						<button role="menuitem" onclick={() => { onapply(p.params, true); open = false; }}>{p.name}</button>
						<button class="del" aria-label="Delete {p.name}" title="Delete" onclick={() => ondelete(p.name)}>
							<svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><path d="M1 1l6 6M7 1L1 7" stroke="currentColor" stroke-width="1.2" /></svg>
						</button>
					</div>
				{/each}
			{/if}

			<p class="head">Grain looks <span>keep your light and colour edits</span></p>
			{#each BUILT_IN as p}
				<div class="item">
					<button role="menuitem" onclick={() => { onapply(p.params, false); open = false; }}>{p.name}</button>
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
		border: 1px solid var(--line);
		background: none;
		color: var(--ink);
		border-radius: 10px;
		padding: 7px 12px;
	}
	.trigger:hover,
	.trigger[aria-expanded='true'] {
		background: rgb(255 255 255 / 0.07);
	}
	.menu {
		position: absolute;
		right: 0;
		bottom: calc(100% + 10px);
		width: 280px;
		max-height: min(70vh, 520px);
		overflow-y: auto;
		padding: 8px;
		border-radius: 14px;
		background: rgb(30 30 30 / 0.92);
		backdrop-filter: blur(30px) saturate(1.3);
		-webkit-backdrop-filter: blur(30px) saturate(1.3);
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
		margin: 10px 10px 4px;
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
