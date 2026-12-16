<script lang="ts">
	import { recents } from '#lib/state/recents.svelte.ts';
	import { ui } from '#lib/state/ui.svelte.ts';
	import { openDialog, openPaths } from './session.ts';
</script>

<div class="empty">
	{#if ui.loading}
		<p>Opening…</p>
	{:else}
		<div class="starts">
			<button class="tile" onclick={openDialog}>
				<span class="swatch photo" style:background-image={recents.list[0]?.thumb ? `url(${recents.list[0].thumb})` : null}></span>
				<span class="cap"><span>Open photos</span><kbd>Ctrl O</kbd></span>
			</button>
			<button class="tile" onclick={() => (ui.making = true)}>
				<span class="swatch canvas"></span>
				<span class="cap"><span>New canvas</span><kbd>Ctrl N</kbd></span>
			</button>
		</div>
		{#if recents.list.length}
			<ul class="recents" aria-label="Recent photos">
				{#each recents.list.slice(0, 6) as r (r.path)}
					<li>
						<button class="rthumb" data-keep-case title={r.name} onclick={() => openPaths([r.path])}>
							{#if r.thumb}<img src={r.thumb} alt={r.name} draggable="false" />{/if}
						</button>
						<button class="rx" aria-label="Remove {r.name} from recent" onclick={() => recents.forget(r.path)}>
							<svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><path d="M1 1l6 6M7 1L1 7" stroke="currentColor" stroke-width="1.2" /></svg>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
	{#if ui.error}<p class="error" role="alert">{ui.error}</p>{/if}
</div>

<style>
	.empty {
		position: absolute;
		inset: 42px 0 0 0;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 28px;
		text-align: center;
	}
	.empty p {
		margin: 0;
		color: var(--ink-2);
	}
	.starts {
		display: flex;
		gap: 16px;
	}
	.tile {
		display: grid;
		width: 248px;
		padding: 10px;
		border: 0;
		border-radius: 20px;
		background: rgb(255 255 255 / 0.035);
		color: var(--ink-2);
		text-align: left;
		transition: background-color 0.12s ease-out;
	}
	.tile:hover,
	.tile:focus-visible {
		background: rgb(255 255 255 / 0.08);
		color: var(--ink);
	}
	.swatch {
		position: relative;
		display: block;
		aspect-ratio: 4 / 3;
		border-radius: 10px;
		overflow: hidden;
		background-color: #262626;
		background-size: cover;
		background-position: center;
		filter: brightness(0.8);
	}
	.tile:hover .swatch {
		filter: none;
	}
	.swatch::after {
		content: '';
		position: absolute;
		inset: 0;
		background-image: var(--noise);
		background-size: 160px 160px;
		mix-blend-mode: overlay;
		opacity: 0.55;
	}
	.swatch.canvas {
		background-color: #2b2b2b;
		background-image: conic-gradient(#333 25%, #262626 0 50%, #333 0 75%, #262626 0);
		background-size: 16px 16px;
	}
	.cap {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 12px 6px 4px;
		font-weight: 520;
		font-variation-settings: 'wght' 520;
	}
	.cap kbd {
		padding: 2px 6px;
		border-radius: 6px;
		background: rgb(255 255 255 / 0.06);
		color: var(--ink-3);
		font: inherit;
		font-size: 12px;
		font-weight: 500;
		font-variation-settings: 'wght' 500;
	}
	.recents {
		display: grid;
		grid-template-columns: repeat(6, 1fr);
		gap: 2px;
		width: 498px;
		margin: -12px 0 0;
		padding: 0;
		list-style: none;
	}
	.recents li {
		position: relative;
	}
	.rthumb {
		display: block;
		width: 100%;
		aspect-ratio: 4 / 3;
		padding: 3px;
		border: 0;
		border-radius: 11px;
		background: none;
		transition: background-color 0.12s ease-out;
	}
	.rthumb:hover,
	.rthumb:focus-visible {
		outline: none;
		background: rgb(255 255 255 / 0.08);
	}
	.rthumb img {
		display: block;
		width: 100%;
		height: 100%;
		border-radius: 8px;
		object-fit: cover;
		background: #262626;
		opacity: 0.7;
	}
	.rthumb:hover img,
	.rthumb:focus-visible img {
		opacity: 1;
	}
	.rx {
		position: absolute;
		top: 7px;
		right: 7px;
		display: grid;
		place-items: center;
		width: 18px;
		height: 18px;
		padding: 0;
		border: 0;
		border-radius: 5px;
		background: rgb(20 20 20 / 0.75);
		color: var(--ink-2);
		opacity: 0;
	}
	.recents li:hover .rx,
	.rx:focus-visible {
		opacity: 1;
	}
	.rx:hover {
		color: var(--ink);
	}
	.error {
		color: #f2a99a;
		max-width: 52ch;
	}
</style>
