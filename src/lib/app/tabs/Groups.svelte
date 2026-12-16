<script lang="ts">
	import { sameLook } from '#lib/grain/params.ts';
	import { editor, type Tab } from '#lib/state/editor.svelte.ts';
	import { GROUPS, TABS } from './meta.ts';

	interface Props {
		tab: Tab;
		value: string;
	}
	let { tab, value = $bindable() }: Props = $props();
</script>

<div class="seg groups" role="group" aria-label="{TABS.find((t) => t.id === tab)?.label} groups">
	{#each GROUPS[tab] ?? [] as g}
		<button aria-pressed={value === g.id} onclick={() => (value = g.id)}>
			{g.label}
			<span class="dot" class:on={!sameLook(editor.params, {}, g.keys)} aria-hidden="true"></span>
		</button>
	{/each}
</div>

<style>
	.groups {
		display: flex;
		grid-column: 1 / -1;
		width: min(100%, 420px);
	}
	.groups button {
		position: relative;
		flex: 1 1 0;
		min-width: 0;
		padding: 0 12px;
		height: 30px;
		font-size: 14px;
	}
	.dot {
		display: none;
		position: absolute;
		top: 6px;
		right: 7px;
		width: 5px;
		height: 5px;
		border-radius: 50%;
		corner-shape: round;
		background: var(--ink-2);
	}
	.dot.on {
		display: block;
	}
</style>
