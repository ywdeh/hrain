import { GUIDES, type Guides } from '#lib/core/guides.ts';
import type { Format } from '#lib/io.ts';

const KEY = 'hrain.prefs.v1';

class Prefs {
	format = $state<Format>('jpeg');
	quality = $state(95);
	collapsed = $state(false);
	layersCollapsed = $state(true);
	showLoupe = $state(true);
	showHisto = $state(false);
	clipWarn = $state(false);
	guides = $state<Guides>('off');

	load() {
		try {
			const p = JSON.parse(localStorage.getItem(KEY) ?? '{}');
			if (p.format === 'jpeg' || p.format === 'png') this.format = p.format;
			if (typeof p.quality === 'number' && p.quality >= 40 && p.quality <= 100) this.quality = Math.round(p.quality);
			for (const k of ['collapsed', 'layersCollapsed', 'showLoupe', 'showHisto', 'clipWarn'] as const) if (typeof p[k] === 'boolean') this[k] = p[k];
			if (GUIDES.some((g) => g.id === p.guides)) this.guides = p.guides;
		} catch {
			return;
		}
	}

	watch() {
		return $effect.root(() => {
			$effect(() => {
				const out = {
					format: this.format,
					quality: this.quality,
					collapsed: this.collapsed,
					layersCollapsed: this.layersCollapsed,
					showLoupe: this.showLoupe,
					showHisto: this.showHisto,
					clipWarn: this.clipWarn,
					guides: this.guides
				};
				try {
					localStorage.setItem(KEY, JSON.stringify(out));
				} catch {
					return;
				}
			});
		});
	}
}

export const prefs = new Prefs();
