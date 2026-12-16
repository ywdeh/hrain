export type Action =
	| 'menu'
	| 'open'
	| 'newCanvas'
	| 'save'
	| 'close'
	| 'copySettings'
	| 'pasteSettings'
	| 'undo'
	| 'redo'
	| 'fit'
	| 'actualSize'
	| 'zoomIn'
	| 'zoomOut'
	| 'crop'
	| 'compare'
	| 'split'
	| 'loupe'
	| 'pinLoupe'
	| 'histogram'
	| 'clipping'
	| 'mono'
	| 'guides'
	| 'hidePanel'
	| 'hidePanels'
	| 'addLayer'
	| 'duplicateLayer';

export const ACTIONS: { id: Action; label: string; def: string; group: string }[] = [
	{ id: 'menu', label: 'Open the hrain menu', def: 'F1', group: 'App' },
	{ id: 'open', label: 'Open photos', def: 'Ctrl O', group: 'App' },
	{ id: 'newCanvas', label: 'New canvas', def: 'Ctrl N', group: 'App' },
	{ id: 'save', label: 'Save', def: 'Ctrl S', group: 'App' },
	{ id: 'close', label: 'Close photo', def: 'Ctrl W', group: 'App' },
	{ id: 'copySettings', label: 'Copy settings', def: 'Ctrl Shift C', group: 'Edit' },
	{ id: 'pasteSettings', label: 'Paste settings', def: 'Ctrl Shift V', group: 'Edit' },
	{ id: 'undo', label: 'Undo', def: 'Ctrl Z', group: 'Edit' },
	{ id: 'redo', label: 'Redo', def: 'Ctrl Shift Z', group: 'Edit' },
	{ id: 'crop', label: 'Crop', def: 'C', group: 'Edit' },
	{ id: 'addLayer', label: 'New layer', def: 'Ctrl Shift N', group: 'Edit' },
	{ id: 'duplicateLayer', label: 'Duplicate layer', def: 'Ctrl J', group: 'Edit' },
	{ id: 'hidePanel', label: 'Hide or show adjustments', def: 'H', group: 'Edit' },
	{ id: 'hidePanels', label: 'Hide or show all panels', def: 'Tab', group: 'View' },
	{ id: 'fit', label: 'Fit to window', def: 'Ctrl 0', group: 'Zoom' },
	{ id: 'actualSize', label: 'Switch between fit and 100%', def: 'Z', group: 'Zoom' },
	{ id: 'zoomIn', label: 'Zoom in', def: 'Ctrl =', group: 'Zoom' },
	{ id: 'zoomOut', label: 'Zoom out', def: 'Ctrl -', group: 'Zoom' },
	{ id: 'compare', label: 'Hold to see the original', def: '\\', group: 'View' },
	{ id: 'split', label: 'Before and after', def: 'S', group: 'View' },
	{ id: 'loupe', label: 'Preview', def: 'L', group: 'View' },
	{ id: 'pinLoupe', label: 'Pin the preview', def: 'K', group: 'View' },
	{ id: 'histogram', label: 'Histogram', def: 'I', group: 'View' },
	{ id: 'clipping', label: 'Clipping warning', def: 'J', group: 'View' },
	{ id: 'mono', label: 'Black and white preview', def: 'M', group: 'View' },
	{ id: 'guides', label: 'Cycle guides', def: 'G', group: 'View' }
];

const STORE = 'hrain.keys.v1';
const defaults = () => Object.fromEntries(ACTIONS.map((a) => [a.id, a.def])) as Record<Action, string>;

function load(): Record<Action, string> {
	const base = defaults();
	try {
		const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}');
		for (const a of ACTIONS) if (typeof saved[a.id] === 'string') base[a.id] = saved[a.id];
	} catch {
		return base;
	}
	return base;
}

export const keys: Record<Action, string> = $state(typeof localStorage === 'undefined' ? defaults() : load());

function store() {
	try {
		localStorage.setItem(STORE, JSON.stringify(keys));
	} catch {
		return;
	}
}

const NAMES: Record<string, string> = {
	Equal: '=',
	Minus: '-',
	NumpadAdd: '=',
	NumpadSubtract: '-',
	Backslash: '\\',
	BracketLeft: '[',
	BracketRight: ']',
	Semicolon: ';',
	Quote: "'",
	Comma: ',',
	Period: '.',
	Slash: '/',
	Backquote: '`',
	Space: 'Space',
	Tab: 'Tab',
	Enter: 'Enter',
	Delete: 'Delete',
	Insert: 'Insert',
	Home: 'Home',
	End: 'End',
	ArrowUp: 'Up',
	ArrowDown: 'Down',
	ArrowLeft: 'Left',
	ArrowRight: 'Right'
};

export function keyName(e: KeyboardEvent): string | null {
	const c = e.code;
	if (/^Key[A-Z]$/.test(c)) return c.slice(3);
	if (/^Digit\d$/.test(c)) return c.slice(5);
	if (/^Numpad\d$/.test(c)) return c.slice(6);
	if (/^F\d{1,2}$/.test(c)) return c;
	return NAMES[c] ?? null;
}

export function comboOf(e: KeyboardEvent): string | null {
	const k = keyName(e);
	if (!k) return null;
	const parts = [];
	if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
	if (e.altKey) parts.push('Alt');
	if (e.shiftKey) parts.push('Shift');
	parts.push(k);
	return parts.join(' ');
}

export function hit(e: KeyboardEvent, id: Action) {
	const combo = comboOf(e);
	return combo !== null && keys[id] !== '' && combo === keys[id];
}

export function hitKey(e: KeyboardEvent, id: Action) {
	const k = keyName(e);
	return k !== null && keys[id] !== '' && keys[id].split(' ').pop() === k;
}

export function needsMod(combo: string) {
	return combo.startsWith('Ctrl') || combo.startsWith('Alt') || /^F\d/.test(combo);
}

export function setKey(id: Action, combo: string) {
	for (const a of ACTIONS) if (a.id !== id && keys[a.id] === combo) keys[a.id] = '';
	keys[id] = combo;
	store();
}

export function resetKeys() {
	Object.assign(keys, defaults());
	store();
}

export const isDefault = (id: Action) => keys[id] === ACTIONS.find((a) => a.id === id)?.def;
