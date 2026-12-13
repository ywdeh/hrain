import { DEFAULTS } from '#lib/grain/params.ts';

type Kind = 'number' | 'mode' | 'colour' | 'mixer';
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
	{ key: 'glowMode', label: 'Glow blend mode', tab: 'effects', kind: 'mode', min: 0, max: 17 },
	n('leak', 'Light leak amount', 'effects', 0, 100),
	n('leakPosition', 'Light leak position around the frame', 'effects', 0, 100),
	{ key: 'leakMode', label: 'Light leak blend mode', tab: 'effects', kind: 'mode', min: 0, max: 17 },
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
	n('grainHighlights', 'Grain in highlights, percent', 'grain', 0, 200),
	{ key: 'grainMode', label: 'Grain blend mode', tab: 'grain', kind: 'mode', min: 0, max: 17 }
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
	return s.kind === 'mode' ? Math.round(c) : c;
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
		return { photo: api.photo(), settings, blendModes: api.blendModes, tabs: TABS };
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
