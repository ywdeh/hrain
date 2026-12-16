import { Sun, Blend as BlendIcon, PaintBucket, Orbit, CircleDotDashed } from '@lucide/svelte';
import type { GrainParams } from '#lib/grain/params.ts';
import type { Tab } from '#lib/state/editor.svelte.ts';

export const TABS: { id: Tab; label: string; icon: typeof Sun }[] = [
	{ id: 'grain', label: 'Grain', icon: CircleDotDashed },
	{ id: 'light', label: 'Light', icon: Sun },
	{ id: 'colour', label: 'Colour', icon: PaintBucket },
	{ id: 'mixer', label: 'Mixer', icon: BlendIcon },
	{ id: 'glow', label: 'Effects', icon: Orbit }
];

export interface Group {
	id: string;
	label: string;
	keys: (keyof GrainParams)[];
}

export const GROUPS: Partial<Record<Tab, Group[]>> = {
	light: [
		{ id: 'tone', label: 'Tone', keys: ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks'] },
		{ id: 'finish', label: 'Finish', keys: ['clarity', 'sharpen', 'fade'] }
	],
	glow: [
		{ id: 'glow', label: 'Glow', keys: ['bloom', 'halation', 'glowSize', 'glowThreshold'] },
		{ id: 'leak', label: 'Light leak', keys: ['leak', 'leakPosition'] },
		{ id: 'lens', label: 'Lens', keys: ['aberration', 'edgeSoftness', 'fisheye', 'vignette'] }
	],
	grain: [
		{ id: 'texture', label: 'Texture', keys: ['amount', 'size', 'roughness', 'softness', 'color', 'grainTint', 'grainTintAmount'] },
		{ id: 'response', label: 'Tones', keys: ['grainShadows', 'grainMidtones', 'grainHighlights'] }
	]
};
