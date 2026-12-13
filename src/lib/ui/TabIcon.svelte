<script lang="ts">
	interface Props {
		id: string;
		size?: number;
	}
	let { id, size = 20 }: Props = $props();
</script>

<svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
	<circle cx="10" cy="10" r="8" />
	{#if id === 'light'}
		<path d="M10 2a8 8 0 0 1 0 16z" fill="currentColor" stroke="none" />
	{:else if id === 'colour'}
		<path d="M10 5.6c1.9 2.3 3 3.7 3 5.3a3 3 0 0 1-6 0c0-1.6 1.1-3 3-5.3z" />
	{:else if id === 'mixer'}
		<circle cx="10" cy="7.6" r="1.7" fill="currentColor" stroke="none" />
		<circle cx="7.4" cy="12" r="1.7" fill="currentColor" stroke="none" />
		<circle cx="12.6" cy="12" r="1.7" fill="currentColor" stroke="none" />
	{:else if id === 'toning'}
		<path d="M5.4 7.4h9.2M4.4 10h11.2M5.4 12.6h9.2" />
	{:else if id === 'detail'}
		<circle cx="10" cy="10" r="3" />
	{:else if id === 'glow'}
		<path d="M10 5.4l1.3 3.3 3.3 1.3-3.3 1.3L10 14.6l-1.3-3.3L5.4 10l3.3-1.3z" fill="currentColor" stroke="none" />
	{:else if id === 'grain'}
		<g fill="currentColor" stroke="none">
			<circle cx="7.4" cy="7.6" r="1" />
			<circle cx="12.6" cy="7" r="1" />
			<circle cx="10" cy="10.2" r="1" />
			<circle cx="6.8" cy="12.8" r="1" />
			<circle cx="12.8" cy="12.6" r="1" />
		</g>
	{/if}
</svg>
