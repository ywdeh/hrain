export const BANDS = [
	{ name: 'Red', hue: 0, swatch: '#e0453a' },
	{ name: 'Orange', hue: 30, swatch: '#ea8a2e' },
	{ name: 'Yellow', hue: 60, swatch: '#e3c93a' },
	{ name: 'Green', hue: 120, swatch: '#4cae4f' },
	{ name: 'Aqua', hue: 180, swatch: '#3cb8b2' },
	{ name: 'Blue', hue: 225, swatch: '#3d6fd9' },
	{ name: 'Purple', hue: 270, swatch: '#8a56d6' },
	{ name: 'Magenta', hue: 315, swatch: '#d24ab0' }
] as const;

export interface GrainParams {
	exposure: number;
	contrast: number;
	highlights: number;
	shadows: number;
	whites: number;
	blacks: number;

	temperature: number;
	tint: number;
	vibrance: number;
	saturation: number;

	mixer: number[];

	clarity: number;
	sharpen: number;
	vignette: number;
	fade: number;

	bloom: number;
	halation: number;
	glowSize: number;
	glowThreshold: number;
	aberration: number;
	edgeSoftness: number;
	leak: number;
	leakPosition: number;
	fisheye: number;

	amount: number;
	size: number;
	roughness: number;
	softness: number;
	color: number;
	grainShadows: number;
	grainMidtones: number;
	grainHighlights: number;

	grainTint: string;
	grainTintAmount: number;
	shadowTint: string;
	shadowTintAmount: number;
	highlightTint: string;
	highlightTintAmount: number;

	seed: number;
}

export const DEFAULTS: GrainParams = {
	exposure: 0,
	contrast: 0,
	highlights: 0,
	shadows: 0,
	whites: 0,
	blacks: 0,
	temperature: 0,
	tint: 0,
	vibrance: 0,
	saturation: 0,
	mixer: new Array(24).fill(0),
	clarity: 0,
	sharpen: 0,
	vignette: 0,
	fade: 0,

	bloom: 0,
	halation: 0,
	glowSize: 50,
	glowThreshold: 55,
	aberration: 0,
	edgeSoftness: 0,
	leak: 0,
	leakPosition: 12,
	fisheye: 0,

	amount: 0,
	size: 1.6,
	roughness: 45,
	softness: 30,
	color: 20,
	grainShadows: 100,
	grainMidtones: 100,
	grainHighlights: 80,

	grainTint: '#7fa38a',
	grainTintAmount: 0,
	shadowTint: '#2f6b6a',
	shadowTintAmount: 0,
	highlightTint: '#e8a350',
	highlightTintAmount: 0,

	seed: 1
};

export const fresh = (): GrainParams => ({ ...DEFAULTS, mixer: [...DEFAULTS.mixer] });

export type Look = Partial<GrainParams>;

const grainBase: Look = {
	amount: 45, size: DEFAULTS.size, roughness: DEFAULTS.roughness, softness: DEFAULTS.softness,
	color: DEFAULTS.color, grainShadows: 100, grainMidtones: 100, grainHighlights: 80,
	grainTint: DEFAULTS.grainTint, grainTintAmount: 0,
	shadowTint: DEFAULTS.shadowTint, shadowTintAmount: 0,
	highlightTint: DEFAULTS.highlightTint, highlightTintAmount: 0
};

const stockBase: Look = {
	...grainBase, contrast: 0, highlights: 0, shadows: 0, blacks: 0, temperature: 0, tint: 0, vibrance: 0,
	saturation: 0, fade: 0, vignette: 0, halation: 0, bloom: 0
};

const LOOKS: { name: string; params: Look; stock?: boolean }[] = [
	{ name: 'Subtle', params: { ...grainBase, amount: 8, size: 1.1, roughness: 30, softness: 20, color: 10, grainShadows: 90, grainHighlights: 50 } },
	{ name: 'Fine 35mm', params: { ...grainBase, amount: 12, size: 1.2, roughness: 35, softness: 15, color: 12, grainShadows: 90, grainHighlights: 55 } },
	{
		name: '35mm cinema',
		params: {
			...grainBase, amount: 16, size: 1.5, roughness: 40, softness: 45, color: 20,
			grainShadows: 95, grainHighlights: 60,
			shadowTint: '#28545a', shadowTintAmount: 14, highlightTint: '#e9b07a', highlightTintAmount: 10
		}
	},
	{
		name: 'Night drive',
		params: {
			...grainBase, amount: 22, size: 1.4, roughness: 48, softness: 20, color: 15,
			grainShadows: 105, grainHighlights: 85,
			grainTintAmount: 25, shadowTintAmount: 22, highlightTintAmount: 16
		}
	},
	{
		name: '16mm print',
		params: {
			...grainBase, amount: 24, size: 1.8, roughness: 48, softness: 50, color: 22,
			grainShadows: 100, grainHighlights: 70,
			shadowTint: '#2f5a4a', shadowTintAmount: 16, highlightTint: '#f0b46a', highlightTintAmount: 12
		}
	},
	{ name: 'Pushed mono', params: { ...grainBase, amount: 28, size: 1.6, roughness: 55, softness: 15, color: 0, grainShadows: 110, grainHighlights: 60 } },
	{ name: 'No grain', params: { ...grainBase, amount: 0 } },
	{
		name: 'Portrait 400', stock: true,
		params: {
			...stockBase, temperature: 8, vibrance: 10, saturation: -4, contrast: -6, highlights: -8, fade: 6,
			amount: 14, size: 1.3, roughness: 38, softness: 30, color: 14, grainShadows: 95, grainHighlights: 60,
			shadowTint: '#6b5a4a', shadowTintAmount: 8, highlightTint: '#f3c9a0', highlightTintAmount: 10
		}
	},
	{
		name: 'Daylight 200', stock: true,
		params: {
			...stockBase, temperature: -4, tint: -4, saturation: 4, contrast: 6,
			amount: 11, size: 1.2, roughness: 35, softness: 20, color: 12, grainShadows: 95, grainHighlights: 55,
			shadowTint: '#3d5a4a', shadowTintAmount: 8
		}
	},
	{
		name: 'Slide 100', stock: true,
		params: {
			...stockBase, contrast: 18, saturation: 18, vibrance: 8, blacks: -8,
			amount: 6, size: 1.0, roughness: 28, softness: 15, color: 8, grainShadows: 90, grainHighlights: 45
		}
	},
	{
		name: 'Tungsten 800', stock: true,
		params: {
			...stockBase, contrast: 8, fade: 8, halation: 20, saturation: 6,
			amount: 24, size: 1.7, roughness: 48, softness: 40, color: 22, grainShadows: 105, grainHighlights: 70,
			shadowTint: '#2a4c66', shadowTintAmount: 20, highlightTint: '#f0a868', highlightTintAmount: 16
		}
	},
	{
		name: 'Faded 500', stock: true,
		params: {
			...stockBase, fade: 22, saturation: -10, temperature: 6, tint: 4, vignette: 10,
			amount: 20, size: 1.7, roughness: 45, softness: 45, color: 18, grainShadows: 100, grainHighlights: 70,
			shadowTint: '#3a5a6a', shadowTintAmount: 14, highlightTint: '#f0c08a', highlightTintAmount: 12
		}
	},
	{
		name: 'Mono 400', stock: true,
		params: {
			...stockBase, saturation: -100, contrast: 14,
			amount: 22, size: 1.5, roughness: 45, softness: 25, color: 0, grainShadows: 100, grainHighlights: 65
		}
	},
	{
		name: 'Mono 3200', stock: true,
		params: {
			...stockBase, saturation: -100, contrast: 22, blacks: -6, halation: 8,
			amount: 38, size: 2.1, roughness: 60, softness: 25, color: 0, grainShadows: 110, grainHighlights: 70
		}
	}
];

export interface Layer {
	id: number;
	name: string;
	hidden: boolean;
	opacity: number;
	mode: number;
	params: GrainParams;
}

export interface Stack {
	layers: Layer[];
	crop: number[];
}

export interface LayerLook {
	name: string;
	hidden: boolean;
	opacity: number;
	mode: number;
	params: Look;
}

export type StackLook = LayerLook[];

let lastId = 0;
export const layerId = () => ++lastId;

export function newLayer(name: string, params: GrainParams = fresh()): Layer {
	return { id: layerId(), name, hidden: false, opacity: 100, mode: 0, params };
}

export const freshStack = (): Stack => ({ layers: [newLayer('layer 1')], crop: [0, 0, 1, 1] });

const one = (params: Look): StackLook => [{ name: 'layer 1', hidden: false, opacity: 100, mode: 0, params }];

export const BUILT_IN: { name: string; layers: StackLook; stock?: boolean }[] = LOOKS.map((b) => ({ name: b.name, stock: b.stock, layers: one(b.params) }));

export const ORIGINAL: StackLook = one({});

export function toLook(p: GrainParams): Look {
	return { ...p, mixer: [...p.mixer] };
}

export function stackLook(s: Stack): StackLook {
	return s.layers.map((l) => ({ name: l.name, hidden: l.hidden, opacity: l.opacity, mode: l.mode, params: toLook(l.params) }));
}

export function buildLayers(look: StackLook): Layer[] {
	return look.map((l) => {
		const params = fresh();
		applyLook(params, l.params);
		return { id: layerId(), name: l.name, hidden: l.hidden, opacity: l.opacity, mode: l.mode, params };
	});
}

export const stackKey = (s: Stack) => JSON.stringify({ c: s.crop, l: s.layers.map((l) => [l.name, l.hidden, l.opacity, l.mode, l.params]) });

const LOOK_KEYS = (Object.keys(DEFAULTS) as (keyof GrainParams)[]).filter((k) => k !== 'seed');

export const isEmpty = (p: GrainParams) => sameLook(p, {}, LOOK_KEYS);

export function sameStack(s: Stack, look: StackLook) {
	return (
		s.layers.length === look.length &&
		s.layers.every((l, i) => {
			const o = look[i];
			return l.hidden === o.hidden && l.opacity === o.opacity && l.mode === o.mode && sameLook(l.params, o.params, LOOK_KEYS);
		})
	);
}

export interface RenderLayer {
	params: GrainParams;
	mode: number;
	opacity: number;
}

export const toRender = (layers: Layer[]): RenderLayer[] =>
	layers.filter((l) => !l.hidden && l.opacity > 0 && !isEmpty(l.params)).map((l) => ({ params: l.params, mode: l.mode, opacity: l.opacity / 100 }));

const KEY = 'hrain.presets.v2';

export interface UserPreset {
	name: string;
	layers: StackLook;
}

export function loadUserPresets(): UserPreset[] {
	try {
		const raw = localStorage.getItem(KEY);
		const list = raw ? JSON.parse(raw) : [];
		return Array.isArray(list) ? list.filter((p) => p && typeof p.name === 'string' && Array.isArray(p.layers) && p.layers.length) : [];
	} catch {
		return [];
	}
}

export function storeUserPresets(list: UserPreset[]) {
	try {
		localStorage.setItem(KEY, JSON.stringify(list));
	} catch {
		return;
	}
}

export function applyLook(target: GrainParams, look: Look) {
	Object.assign(target, fresh());
	for (const [k, v] of Object.entries(look)) {
		if (k in DEFAULTS) (target as unknown as Record<string, unknown>)[k] = Array.isArray(v) ? [...v] : v;
	}
}

export function sameLook(p: GrainParams, look: Look, keys: (keyof GrainParams)[] = Object.keys(DEFAULTS) as (keyof GrainParams)[]) {
	const ref = { ...fresh(), ...look };
	return keys.every((k) => JSON.stringify(p[k]) === JSON.stringify(ref[k]));
}

export function hexToRgb(hex: string): [number, number, number] {
	const n = parseInt(hex.replace('#', ''), 16);
	return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const CODE_PREFIX = 'hrain:';

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream) {
	const writer = stream.writable.getWriter();
	writer.write(data as BufferSource).catch(() => {});
	writer.close().catch(() => {});
	return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

function changedOf(look: Look) {
	const changed: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(look)) {
		if (k === 'seed' || !(k in DEFAULTS)) continue;
		if (JSON.stringify(v) !== JSON.stringify((DEFAULTS as unknown as Record<string, unknown>)[k])) changed[k] = v;
	}
	return changed;
}

export async function encodeLook(name: string, layers: StackLook): Promise<string> {
	const l = layers.map((x) => ({ n: x.name, h: x.hidden ? 1 : 0, o: x.opacity, m: x.mode, p: changedOf(x.params) }));
	const raw = new TextEncoder().encode(JSON.stringify({ n: name, l }));
	const packed = await pipe(raw, new CompressionStream('deflate-raw'));
	let bin = '';
	for (const b of packed) bin += String.fromCharCode(b);
	return CODE_PREFIX + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const damaged = () => new Error('This code is damaged');

function readParams(p: unknown): Look {
	if (!p || typeof p !== 'object' || Array.isArray(p)) throw damaged();
	const out: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(p as Record<string, unknown>)) {
		const ref = (DEFAULTS as unknown as Record<string, unknown>)[k];
		if (k === 'seed' || ref === undefined) continue;
		if (Array.isArray(ref)) {
			if (!Array.isArray(v) || v.length !== ref.length || v.some((x) => typeof x !== 'number' || !Number.isFinite(x) || Math.abs(x) > 1000)) throw damaged();
		} else if (typeof ref === 'number') {
			if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 1000) throw damaged();
		} else if (typeof ref === 'string') {
			if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) throw damaged();
		}
		out[k] = v;
	}
	return out as Look;
}

export async function decodeLook(code: string): Promise<{ name: string; layers: StackLook }> {
	const text = code.trim();
	if (!text.startsWith(CODE_PREFIX)) throw new Error('This is not an hrain code');
	let data: { n?: unknown; l?: unknown };
	try {
		const b64 = text.slice(CODE_PREFIX.length).replace(/-/g, '+').replace(/_/g, '/');
		const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
		const packed = Uint8Array.from(bin, (c) => c.charCodeAt(0));
		data = JSON.parse(new TextDecoder().decode(await pipe(packed, new DecompressionStream('deflate-raw'))));
	} catch {
		throw damaged();
	}
	if (!Array.isArray(data.l) || !data.l.length || data.l.length > 32) throw damaged();
	const layers: StackLook = data.l.map((raw: unknown, i: number) => {
		if (!raw || typeof raw !== 'object') throw damaged();
		const x = raw as Record<string, unknown>;
		const o = Number(x.o);
		const m = Number(x.m);
		if (!Number.isFinite(o) || o < 0 || o > 100 || !Number.isInteger(m) || m < 0 || m > 17) throw damaged();
		const name = typeof x.n === 'string' && x.n.trim() ? x.n.trim().slice(0, 40) : `layer ${i + 1}`;
		return { name, hidden: !!x.h, opacity: o, mode: m, params: readParams(x.p) };
	});
	const name = typeof data.n === 'string' && data.n.trim() ? data.n.trim().slice(0, 40) : 'Shared look';
	return { name, layers };
}
