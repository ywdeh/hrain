import { frame } from '#lib/core/frame.ts';
import { editor } from './editor.svelte.ts';
import { view } from './view.svelte.ts';

export type RatioId = 'free' | 'original' | '1:1' | '4:5' | '3:2' | '16:9' | 'custom';

export const RATIOS: { id: Exclude<RatioId, 'custom'>; label: string; r: number[] | 'image' | null }[] = [
	{ id: 'free', label: 'Free', r: null },
	{ id: 'original', label: 'Original', r: 'image' },
	{ id: '1:1', label: '1:1', r: [1, 1] },
	{ id: '4:5', label: '4:5', r: [5, 4] },
	{ id: '3:2', label: '3:2', r: [3, 2] },
	{ id: '16:9', label: '16:9', r: [16, 9] }
];

const FULL = [0, 0, 1, 1];
const isFull = (c: number[]) => c.join() === FULL.join();
const trim = (n: number) => String(Math.round(n * 100) / 100);
const num = (v: string) => {
	const n = parseFloat(v.replace(',', '.'));
	return Number.isFinite(n) && n > 0 ? n : 0;
};

class Crop {
	draft = $state<number[]>([...FULL]);
	ratio = $state<number | null>(null);
	armed = $state(false);
	choice = $state<RatioId>('free');
	tall = $state(false);
	w = $state('');
	h = $state('');
	private base: number[] | null = null;
	private memo: { from: number[]; to: number[] } | null = null;

	readonly untouched = $derived(isFull(this.draft));
	readonly canFlip = $derived(this.ratio !== null && this.ratio !== 1);

	private sides(id: RatioId, tall: boolean) {
		const d = editor.doc;
		const o = RATIOS.find((x) => x.id === id);
		if (!o || o.r === null || !d) return null;
		const [a, b] = o.r === 'image' ? [d.width, d.height] : o.r;
		const big = Math.max(a, b);
		const small = Math.min(a, b);
		return tall ? [small, big] : [big, small];
	}

	private fit(r: number, base = this.draft) {
		const d = editor.doc;
		if (!d) return;
		const W = d.width;
		const H = d.height;
		const area = base[2] * W * base[3] * H;
		let w = Math.sqrt(area * r);
		let h = w / r;
		const k = Math.min(1, W / w, H / h);
		w *= k;
		h *= k;
		const cx = Math.min(W - w / 2, Math.max(w / 2, (base[0] + base[2] / 2) * W));
		const cy = Math.min(H - h / 2, Math.max(h / 2, (base[1] + base[3] / 2) * H));
		this.draft = [(cx - w / 2) / W, (cy - h / 2) / H, w / W, h / H];
	}

	private clearRatio() {
		this.ratio = null;
		this.w = '';
		this.h = '';
	}

	choose(id: RatioId, tall = this.tall) {
		const d = editor.doc;
		this.memo = null;
		this.choice = id;
		this.tall = tall;
		const s = this.sides(id, tall);
		if (!s) {
			this.clearRatio();
			this.armed = !isFull(this.draft);
			return;
		}
		this.armed = true;
		if (id === 'original' && d) {
			const natural = d.height > d.width;
			const big = Math.round((Math.max(d.width, d.height) / Math.min(d.width, d.height)) * 100) / 100;
			[this.w, this.h] = tall ? ['1', trim(big)] : [trim(big), '1'];
			this.ratio = tall === natural ? d.width / d.height : d.height / d.width;
			if (tall === natural) this.draft = [...FULL];
			else this.fit(this.ratio);
			return;
		}
		this.w = trim(s[0]);
		this.h = trim(s[1]);
		this.ratio = s[0] / s[1];
		this.fit(this.ratio);
	}

	flip() {
		if (this.choice === 'original') {
			const from = [...this.draft];
			this.choose('original', !this.tall);
			this.memo = { from, to: [...this.draft] };
			return;
		}
		const memo = this.memo;
		const from = [...this.draft];
		if (this.choice === 'custom') [this.w, this.h] = [this.h, this.w];
		else {
			this.tall = !this.tall;
			const s = this.sides(this.choice, this.tall);
			if (s) [this.w, this.h] = [trim(s[0]), trim(s[1])];
		}
		this.tall = num(this.h) > num(this.w);
		this.ratio = num(this.w) / num(this.h);
		if (memo && memo.to.join() === from.join()) this.draft = [...memo.from];
		else this.fit(this.ratio);
		this.memo = { from, to: [...this.draft] };
	}

	type() {
		const w = num(this.w);
		const h = num(this.h);
		if (!w || !h) return;
		this.base ??= [...this.draft];
		this.memo = null;
		this.armed = true;
		this.choice = 'custom';
		this.tall = h > w;
		this.ratio = w / h;
		this.fit(this.ratio, this.base);
	}

	focusField() {
		this.base = null;
	}

	start() {
		const d = editor.doc;
		if (!d) return;
		this.draft = [...editor.stack.crop];
		this.armed = !isFull(editor.stack.crop);
		this.choice = 'free';
		this.tall = d.height > d.width;
		this.clearRatio();
		this.memo = null;
		view.zoom = 'fit';
		view.cropping = true;
		frame.schedule();
	}

	apply() {
		const c = this.draft.map((v) => Math.round(v * 1e5) / 1e5);
		if (JSON.stringify(c) !== JSON.stringify(editor.stack.crop)) editor.stack.crop = c;
		view.cropping = false;
		view.zoom = 'fit';
		frame.schedule();
	}

	cancel() {
		view.cropping = false;
		frame.schedule();
	}

	toggle() {
		if (view.cropping) this.apply();
		else this.start();
	}

	reset() {
		this.draft = [...FULL];
		this.armed = false;
		this.choice = 'free';
		this.clearRatio();
		this.memo = null;
	}
}

export const crop = new Crop();
