export type Guides = 'off' | 'thirds' | 'golden' | 'grid' | 'centre';

export const GUIDES: { id: Guides; label: string; tip?: string }[] = [
	{ id: 'off', label: 'No guides' },
	{ id: 'thirds', label: 'Rule of thirds', tip: 'Put the horizon on a line and the subject where two lines cross.' },
	{ id: 'golden', label: 'Golden ratio', tip: 'Like thirds but closer to the middle, for a calmer, more balanced frame.' },
	{ id: 'grid', label: 'Grid', tip: 'Check that horizons and buildings are level and straight.' },
	{ id: 'centre', label: 'Centre', tip: 'Line up symmetrical shots and centred subjects.' }
];
