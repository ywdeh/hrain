import { untrack } from 'svelte';
import { toast } from '#lib/toast.svelte.ts';
import { BLEND_MODES } from '#lib/ui/Blend.svelte';
import { applyLook, buildLayers, fresh, freshStack, layerId, newLayer, sameLook, toRender, type GrainParams, type Layer, type Look, type StackLook } from '#lib/grain/params.ts';
import { Doc, Edit } from './doc.svelte.ts';
import { engine } from './engine.svelte.ts';

export type Tab = 'light' | 'colour' | 'mixer' | 'glow' | 'grain';

export const TAB_KEYS: Record<Tab, (keyof GrainParams)[]> = {
	light: ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'clarity', 'sharpen', 'fade'],
	colour: ['temperature', 'tint', 'vibrance', 'saturation', 'shadowTint', 'shadowTintAmount', 'highlightTint', 'highlightTintAmount'],
	mixer: ['mixer'],
	glow: ['bloom', 'halation', 'glowSize', 'glowThreshold', 'aberration', 'edgeSoftness', 'vignette', 'leak', 'leakPosition', 'fisheye'],
	grain: ['amount', 'size', 'roughness', 'softness', 'color', 'grainTint', 'grainTintAmount', 'grainShadows', 'grainMidtones', 'grainHighlights']
};

export type PickMode = 'one' | 'range' | 'toggle';

export interface LayerPatch {
	name?: string;
	hidden?: boolean;
	opacity?: number;
	mode?: number;
	position?: number;
}

class Editor {
	docs = $state.raw<Doc[]>([]);
	activeId = $state<number | null>(null);
	tab = $state<Tab>('grain');
	idle = new Edit();
	private holdHistory = false;

	readonly doc = $derived(this.docs.find((d) => d.id === this.activeId) ?? null);
	readonly cur = $derived<Edit>(this.doc ?? this.idle);
	readonly stack = $derived(this.cur.stack);
	readonly layer = $derived(this.stack.layers.find((l) => l.id === this.cur.selId) ?? this.stack.layers[this.stack.layers.length - 1]);
	readonly params = $derived(this.layer.params);
	readonly picked = $derived(
		[this.cur.selId, ...this.cur.extraIds].filter((id, i, a) => a.indexOf(id) === i && this.stack.layers.some((l) => l.id === id))
	);
	readonly pickedLayers = $derived(this.stack.layers.filter((l) => this.picked.includes(l.id)));
	readonly dirtyIds = $derived(new Set(this.docs.filter((d) => d.dirty).map((d) => d.id)));
	readonly layersDirty = $derived(this.pickedLayers.some((l) => !sameLook(l.params, {})));
	readonly changedTabs = $derived(
		new Set((Object.keys(TAB_KEYS) as Tab[]).filter((t) => this.pickedLayers.some((l) => !sameLook(l.params, {}, TAB_KEYS[t]))))
	);
	readonly load = $derived.by(() => {
		const full = engine.passMs * toRender(this.stack.layers).length;
		return { value: Math.min(1, full / 100), ms: Math.round(full), busy: engine.rendering };
	});

	private topId() {
		return this.stack.layers[this.stack.layers.length - 1].id;
	}
	private indexOf(id: number) {
		return this.stack.layers.findIndex((l) => l.id === id);
	}
	private snapshotOf(l: Layer) {
		return $state.snapshot(l) as Layer;
	}

	private stops = new Map<number, () => void>();
	onChange: () => void = () => {};

	watch() {
		return $effect.root(() => {
			let from: Layer | null = null;
			let sel = '';
			let was: Record<string, string> = {};
			$effect(() => {
				const l = this.layer;
				const now: Record<string, string> = { opacity: JSON.stringify(l.opacity), mode: JSON.stringify(l.mode) };
				for (const [k, v] of Object.entries(l.params)) if (k !== 'seed') now[k] = JSON.stringify(v);
				const ids = this.cur.extraIds.join(',');
				if (l === from && ids === sel && this.cur.extraIds.length) {
					const diff = Object.keys(now).filter((k) => now[k] !== was[k]);
					if (diff.length)
						untrack(() => {
							for (const o of this.stack.layers) {
								if (o === l || !this.cur.extraIds.includes(o.id)) continue;
								for (const k of diff) {
									const v = JSON.parse(now[k]);
									if (k === 'opacity') o.opacity = v;
									else if (k === 'mode') o.mode = v;
									else (o.params as unknown as Record<string, unknown>)[k] = v;
								}
							}
						});
				}
				from = l;
				sel = ids;
				was = now;
			});
		});
	}

	hold(on: boolean) {
		this.doc?.commit();
		this.holdHistory = on;
	}

	undo() {
		this.doc?.undo();
	}
	redo() {
		this.doc?.redo();
	}

	add(doc: Doc) {
		this.stops.set(
			doc.id,
			doc.watch(
				(d) => d === this.doc && this.onChange(),
				() => this.holdHistory
			)
		);
		this.docs = [...this.docs, doc];
	}

	dispose(doc: Doc) {
		this.stops.get(doc.id)?.();
		this.stops.delete(doc.id);
	}

	select(id: number, mode: PickMode = 'one') {
		const c = this.cur;
		const at = this.indexOf(id);
		if (at < 0) return false;
		if (mode === 'range') {
			if (this.indexOf(c.anchorId) < 0) c.anchorId = c.selId;
			const from = this.indexOf(c.anchorId);
			if (from < 0) {
				c.selId = id;
				c.extraIds = [];
			} else {
				const [a, b] = from < at ? [from, at] : [at, from];
				c.extraIds = this.stack.layers.slice(a, b + 1).map((l) => l.id).filter((x) => x !== id);
				c.selId = id;
			}
			return true;
		}
		if (mode === 'toggle') {
			const picked = this.picked;
			if (picked.includes(id)) {
				if (picked.length > 1) {
					const rest = picked.filter((x) => x !== id);
					if (c.selId === id) c.selId = rest[rest.length - 1];
					c.extraIds = rest.filter((x) => x !== c.selId);
				}
			} else {
				c.extraIds = picked;
				c.selId = id;
			}
			c.anchorId = id;
			return true;
		}
		c.selId = id;
		c.extraIds = [];
		c.anchorId = id;
		return true;
	}

	clearPicks() {
		const c = this.cur;
		if (!c.extraIds.length) return false;
		c.extraIds = [];
		c.anchorId = c.selId;
		return true;
	}

	groupOf(id: number) {
		return this.picked.length > 1 && this.picked.includes(id) ? this.picked : [id];
	}

	private nextName() {
		let n = 1;
		for (const l of this.stack.layers) {
			const m = /^layer (\d+)$/i.exec(l.name);
			if (m) n = Math.max(n, Number(m[1]) + 1);
		}
		return `layer ${n}`;
	}

	addLayer(name?: string) {
		const c = this.cur;
		const l = newLayer(name?.trim().slice(0, 40) || this.nextName());
		this.stack.layers.splice(this.indexOf(this.layer.id) + 1, 0, l);
		c.selId = l.id;
		c.extraIds = [];
		c.anchorId = l.id;
		return l.id;
	}

	duplicateLayer(id: number) {
		if (this.indexOf(id) < 0) return null;
		const c = this.cur;
		const group = this.groupOf(id);
		const order = this.stack.layers.filter((l) => group.includes(l.id)).map((l) => l.id);
		const made: Record<number, number> = {};
		for (const gid of [...order].reverse()) {
			const i = this.indexOf(gid);
			const src = this.snapshotOf(this.stack.layers[i]);
			const copy = { ...structuredClone(src), id: layerId(), name: `${src.name} copy`.slice(0, 40) };
			this.stack.layers.splice(i + 1, 0, copy);
			made[gid] = copy.id;
		}
		c.selId = made[id];
		c.extraIds = order.map((x) => made[x]).filter((x) => x !== c.selId);
		c.anchorId = c.selId;
		return made[id];
	}

	deleteLayer(id: number) {
		if (this.indexOf(id) < 0) return false;
		const c = this.cur;
		const group = this.groupOf(id);
		if (this.stack.layers.length - group.length < 1) return false;
		const gone = this.stack.layers.map((l, i) => ({ l: this.snapshotOf(l), i })).filter((x) => group.includes(x.l.id));
		const first = gone[0].i;
		this.stack.layers = this.stack.layers.filter((l) => !group.includes(l.id));
		c.selId = this.stack.layers[Math.max(0, Math.min(first - 1, this.stack.layers.length - 1))].id;
		c.extraIds = [];
		c.anchorId = c.selId;
		const owner = this.doc;
		toast(gone.length === 1 ? `Deleted ${gone[0].l.name}` : `Deleted ${gone.length} layers`, 'info', 5000, {
			label: 'Undo',
			run: () => {
				if (this.doc !== owner || gone.some((g) => this.stack.layers.some((l) => l.id === g.l.id))) return;
				for (const g of gone) this.stack.layers.splice(Math.min(g.i, this.stack.layers.length), 0, g.l);
				c.selId = gone[gone.length - 1].l.id;
				c.extraIds = gone.map((g) => g.l.id).filter((x) => x !== c.selId);
			}
		});
		return true;
	}

	moveLayer(id: number, to: number) {
		const layers = this.stack.layers;
		const i = this.indexOf(id);
		if (i < 0) return;
		const group = this.groupOf(id);
		if (group.length > 1) {
			const block = layers.filter((l) => group.includes(l.id));
			const rest = layers.filter((l) => !group.includes(l.id));
			const within = block.findIndex((l) => l.id === id);
			const at = Math.max(0, Math.min(rest.length, to - within));
			this.stack.layers = [...rest.slice(0, at), ...block, ...rest.slice(at)];
			return;
		}
		const t = Math.max(0, Math.min(layers.length - 1, to));
		if (t === i) return;
		const [l] = layers.splice(i, 1);
		layers.splice(t, 0, l);
	}

	updateLayer(id: number, patch: LayerPatch) {
		const l = this.stack.layers.find((x) => x.id === id);
		if (!l) return false;
		if (patch.name !== undefined && patch.name.trim()) l.name = patch.name.trim().slice(0, 40);
		if (patch.hidden !== undefined) l.hidden = patch.hidden;
		if (patch.opacity !== undefined) l.opacity = Math.round(Math.min(100, Math.max(0, patch.opacity)));
		if (patch.mode !== undefined) l.mode = Math.round(Math.min(BLEND_MODES.length - 1, Math.max(0, patch.mode)));
		if (patch.position !== undefined) this.moveLayer(id, this.stack.layers.length - 1 - Math.round(patch.position));
		return true;
	}

	solo(id: number) {
		const layers = this.stack.layers;
		const l = layers.find((x) => x.id === id);
		if (!l) return;
		const alone = !l.hidden && layers.every((x) => x.id === id || x.hidden);
		this.hold(true);
		for (const x of layers) x.hidden = alone ? false : x.id !== id;
		this.hold(false);
	}

	setLayers(look: StackLook) {
		this.stack.layers = buildLayers(look);
		this.cur.selId = this.topId();
		this.cur.extraIds = [];
	}

	applyLook(look: Look) {
		for (const l of this.pickedLayers) {
			const seed = l.params.seed;
			applyLook(l.params, look);
			l.params.seed = seed;
		}
	}

	resetLayers() {
		this.applyLook({});
	}

	resetAll() {
		this.cur.stack = freshStack();
		this.cur.selId = this.topId();
		this.cur.extraIds = [];
	}

	resetTab(id: Tab = this.tab) {
		for (const l of this.pickedLayers) {
			const f = fresh() as unknown as Record<string, unknown>;
			const p = l.params as unknown as Record<string, unknown>;
			for (const k of TAB_KEYS[id]) p[k] = f[k];
		}
	}

	newPattern() {
		for (const l of this.pickedLayers) l.params.seed = (Math.random() * 2 ** 31) | 0;
	}
}

export const editor = new Editor();
