import { BANDS } from '#lib/grain/params.ts';
import type { Doc } from './doc.svelte.ts';

class MixPick {
	band = $state(0);
	hover = $state<number | null>(null);
	picking = $state(false);
	under = $state<number | null>(null);
	private ctx: OffscreenCanvasRenderingContext2D | null = null;
	private of: ImageBitmap | null = null;

	end() {
		this.picking = false;
		this.under = null;
	}

	bandAt(doc: Doc, x: number, y: number): number | null {
		if (this.of !== doc.bitmap) {
			const c = new OffscreenCanvas(doc.width, doc.height);
			this.ctx = c.getContext('2d', { willReadFrequently: true });
			this.ctx?.drawImage(doc.bitmap, 0, 0);
			this.of = doc.bitmap;
		}
		if (!this.ctx) return null;
		const [r, g, b] = this.ctx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data;
		const mx = Math.max(r, g, b);
		const d = mx - Math.min(r, g, b);
		if (d < 8 || d / mx < 0.08) return null;
		const h = 60 * (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4);
		let best = 0;
		let dist = 360;
		BANDS.forEach((band, i) => {
			const dd = Math.min(Math.abs(h - band.hue), 360 - Math.abs(h - band.hue));
			if (dd < dist) {
				dist = dd;
				best = i;
			}
		});
		return best;
	}
}

export const mix = new MixPick();
