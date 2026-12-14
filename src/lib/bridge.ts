import { DEFAULTS } from '#lib/grain/params.ts';

type Kind = 'number' | 'colour' | 'mixer';
interface Setting {
	key: string;
	label: string;
	tab: string;
	kind: Kind;
	min?: number;
	max?: number;
}

const n = (key: string, label: string, tab: string, min: number, max: number): Setting => ({ key, label, tab, kind: 'number', min, max });

const SETTINGS: Setting[] = [
	n('exposure', 'Exposure', 'light', -3, 3),
	n('contrast', 'Contrast', 'light', -100, 100),
	n('highlights', 'Highlights', 'light', -100, 100),
	n('shadows', 'Shadows', 'light', -100, 100),
	n('whites', 'Whites', 'light', -100, 100),
	n('blacks', 'Blacks', 'light', -100, 100),
	n('clarity', 'Clarity', 'light', -100, 100),
	n('sharpen', 'Sharpen', 'light', 0, 100),
	n('fade', 'Fade', 'light', 0, 100),
	n('temperature', 'Temperature, cooler to warmer', 'colour', -100, 100),
	n('tint', 'Tint, greener to magenta', 'colour', -100, 100),
	n('vibrance', 'Vibrance', 'colour', -100, 100),
	n('saturation', 'Saturation', 'colour', -100, 100),
	{ key: 'shadowTint', label: 'Shadow tint colour', tab: 'colour', kind: 'colour' },
	n('shadowTintAmount', 'Shadow tint amount', 'colour', 0, 100),
	{ key: 'highlightTint', label: 'Highlight tint colour', tab: 'colour', kind: 'colour' },
	n('highlightTintAmount', 'Highlight tint amount', 'colour', 0, 100),
	{ key: 'mixer', label: 'Colour mixer, 24 numbers: hue, saturation, luminance for red, orange, yellow, green, aqua, blue, purple, magenta', tab: 'mixer', kind: 'mixer', min: -100, max: 100 },
	n('bloom', 'Bloom', 'effects', 0, 100),
	n('halation', 'Halation', 'effects', 0, 100),
	n('glowSize', 'Glow size', 'effects', 0, 100),
	n('glowThreshold', 'Glow threshold', 'effects', 0, 100),
	n('leak', 'Light leak amount', 'effects', 0, 100),
	n('leakPosition', 'Light leak position around the frame', 'effects', 0, 100),
	n('aberration', 'Chromatic aberration', 'effects', 0, 100),
	n('edgeSoftness', 'Edge softness', 'effects', 0, 100),
	n('fisheye', 'Fisheye', 'effects', 0, 100),
	n('vignette', 'Vignette, negative lightens', 'effects', -100, 100),
	n('amount', 'Grain amount', 'grain', 0, 100),
	n('size', 'Grain size in pixels', 'grain', 0.5, 12),
	n('roughness', 'Grain roughness', 'grain', 0, 100),
	n('softness', 'Grain softness', 'grain', 0, 100),
	n('color', 'Grain colour, mono to coloured', 'grain', 0, 100),
	{ key: 'grainTint', label: 'Grain tint colour', tab: 'grain', kind: 'colour' },
	n('grainTintAmount', 'Grain tint amount', 'grain', 0, 100),
	n('grainShadows', 'Grain in shadows, percent', 'grain', 0, 200),
	n('grainMidtones', 'Grain in midtones, percent', 'grain', 0, 200),
	n('grainHighlights', 'Grain in highlights, percent', 'grain', 0, 200)
];

export interface BridgeApi {
	photo: () => string | null;
	read: () => Record<string, unknown>;
	write: (key: string, value: unknown) => void;
	presets: () => { saved: string[]; builtIn: string[] };
	applyPreset: (name: string) => boolean;
	savePreset: (name: string) => void;
	reset: (tab: string | null) => void;
	preview: (max: number) => Promise<{ image: string; mimeType: string; width: number; height: number }>;
	blendModes: readonly string[];
	layers: () => { id: number; name: string; hidden: boolean; opacity: number; blend: number; selected: boolean }[];
	selectLayer: (id: number) => boolean;
	addLayer: (name?: string) => number;
	duplicateLayer: (id: number) => number | null;
	deleteLayer: (id: number) => boolean;
	updateLayer: (id: number, patch: { name?: string; hidden?: boolean; opacity?: number; mode?: number; position?: number }) => boolean;
}

function layerList(api: BridgeApi) {
	return { layers: api.layers().map((l) => ({ ...l, blend: api.blendModes[l.blend] ?? l.blend })), note: 'Listed top to bottom. The photo itself sits below them.' };
}

function idOf(api: BridgeApi, v: unknown) {
	const id = Number(v);
	if (!api.layers().some((l) => l.id === id)) throw new Error(`No layer with id ${String(v)}. Call list_layers to see the ids.`);
	return id;
}

const TABS = ['light', 'colour', 'mixer', 'effects', 'grain'];
const defaults = DEFAULTS as unknown as Record<string, unknown>;

function need(api: BridgeApi) {
	if (!api.photo()) throw new Error('No photo is open in hrain. Open one first.');
}

function coerce(s: Setting, v: unknown): unknown {
	if (s.kind === 'colour') {
		if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) throw new Error(`${s.key} needs a hex colour like #2f6b6a`);
		return v.toLowerCase();
	}
	if (s.kind === 'mixer') {
		if (!Array.isArray(v) || v.length !== 24 || v.some((x) => !Number.isFinite(Number(x)))) throw new Error('mixer needs a list of 24 numbers');
		return v.map((x) => Math.min(100, Math.max(-100, Math.round(Number(x)))));
	}
	const x = Number(v);
	if (!Number.isFinite(x)) throw new Error(`${s.key} needs a number`);
	const c = Math.min(s.max!, Math.max(s.min!, x));
	return c;
}

export async function handleBridge(op: string, args: Record<string, unknown>, api: BridgeApi): Promise<unknown> {
	if (op === 'get_settings') {
		need(api);
		const now = api.read();
		const settings: Record<string, unknown> = {};
		for (const s of SETTINGS) {
			const entry: Record<string, unknown> = { value: now[s.key], default: defaults[s.key], tab: s.tab, about: s.label };
			if (s.kind !== 'colour') Object.assign(entry, { min: s.min, max: s.max });
			settings[s.key] = entry;
		}
		const sel = api.layers().find((l) => l.selected);
		return { photo: api.photo(), layer: sel ? { id: sel.id, name: sel.name } : null, settings, tabs: TABS };
	}
	if (op === 'set_settings') {
		need(api);
		const values = args.values;
		if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('values must be an object of setting names and values');
		const patch: [Setting, unknown][] = [];
		for (const [key, v] of Object.entries(values)) {
			const s = SETTINGS.find((x) => x.key === key);
			if (!s) throw new Error(`Unknown setting "${key}". Call get_settings to see the names.`);
			patch.push([s, coerce(s, v)]);
		}
		for (const [s, v] of patch) api.write(s.key, v);
		const now = api.read();
		return { applied: Object.fromEntries(patch.map(([s]) => [s.key, now[s.key]])) };
	}
	if (op === 'list_layers') {
		need(api);
		return layerList(api);
	}
	if (op === 'select_layer') {
		need(api);
		api.selectLayer(idOf(api, args.id));
		return layerList(api);
	}
	if (op === 'add_layer') {
		need(api);
		api.addLayer(typeof args.name === 'string' ? args.name : undefined);
		return layerList(api);
	}
	if (op === 'duplicate_layer') {
		need(api);
		api.duplicateLayer(idOf(api, args.id));
		return layerList(api);
	}
	if (op === 'delete_layer') {
		need(api);
		if (!api.deleteLayer(idOf(api, args.id))) throw new Error('The last layer cannot be deleted.');
		return layerList(api);
	}
	if (op === 'update_layer') {
		need(api);
		const id = idOf(api, args.id);
		const patch: { name?: string; hidden?: boolean; opacity?: number; mode?: number; position?: number } = {};
		if (args.name !== undefined) patch.name = String(args.name);
		if (args.hidden !== undefined) patch.hidden = Boolean(args.hidden);
		if (args.opacity !== undefined) {
			const o = Number(args.opacity);
			if (!Number.isFinite(o)) throw new Error('opacity needs a number from 0 to 100');
			patch.opacity = o;
		}
		if (args.blend !== undefined) {
			const b = typeof args.blend === 'string' ? api.blendModes.findIndex((m) => m.toLowerCase() === String(args.blend).toLowerCase()) : Number(args.blend);
			if (!Number.isInteger(b) || b < 0 || b >= api.blendModes.length) throw new Error(`blend must be one of ${api.blendModes.join(', ')}`);
			patch.mode = b;
		}
		if (args.position !== undefined) {
			const p = Number(args.position);
			if (!Number.isFinite(p)) throw new Error('position needs a number, 0 is the top');
			patch.position = p;
		}
		api.updateLayer(id, patch);
		return layerList(api);
	}
	if (op === 'list_presets') return api.presets();
	if (op === 'apply_preset') {
		need(api);
		const name = String(args.name ?? '');
		if (!api.applyPreset(name)) throw new Error(`No preset called "${name}". Call list_presets to see the names.`);
		return { applied: name };
	}
	if (op === 'save_preset') {
		const name = String(args.name ?? '').trim();
		if (!name) throw new Error('A preset needs a name.');
		need(api);
		api.savePreset(name);
		return { saved: name };
	}
	if (op === 'reset') {
		need(api);
		const tab = args.tab === undefined ? null : String(args.tab);
		if (tab !== null && !TABS.includes(tab)) throw new Error(`tab must be one of ${TABS.join(', ')}`);
		api.reset(tab);
		return { reset: tab ?? 'everything' };
	}
	if (op === 'preview') {
		need(api);
		const max = Math.min(1600, Math.max(256, Math.round(Number(args.max_size ?? 900)) || 900));
		return api.preview(max);
	}
	throw new Error(`Unknown tool "${op}"`);
}
