import { toast } from '#lib/toast.svelte.ts';
import {
	BUILT_IN, buildLayers, isEmpty, loadUserPresets, sameParams, stackLook, storeUserPresets, toLook,
	type GrainParams, type Look, type Stack, type StackLook, type UserPreset
} from '#lib/grain/params.ts';
import { editor } from './editor.svelte.ts';
import { ui } from './ui.svelte.ts';

class Presets {
	user = $state<UserPreset[]>([]);
	lookPreview = $state.raw<Look | null>(null);
	blendPreview = $state.raw<{ id: number; v: number } | null>(null);
	clip = $state.raw<StackLook | null>(null);

	readonly current = $derived.by(() => {
		const p = editor.params;
		const mine = this.user.find((u) => sameParams(p, u.params));
		if (mine) return mine.name;
		if (isEmpty(p)) return 'Original';
		return BUILT_IN.find((b) => sameParams(p, b.params))?.name ?? null;
	});

	load() {
		this.user = loadUserPresets();
	}

	private put(name: string, look: Look) {
		const rest = this.user.filter((p) => p.name.toLowerCase() !== name.toLowerCase());
		this.user = [{ name, params: look }, ...rest];
		storeUserPresets($state.snapshot(this.user));
	}

	save(name: string) {
		this.put(name, toLook($state.snapshot(editor.params) as GrainParams));
	}

	import(name: string, look: Look) {
		this.put(name, look);
	}

	remove(name: string) {
		this.user = this.user.filter((p) => p.name !== name);
		storeUserPresets($state.snapshot(this.user));
	}

	find(name: string) {
		const lower = name.toLowerCase();
		return this.user.find((p) => p.name.toLowerCase() === lower) ?? BUILT_IN.find((p) => p.name.toLowerCase() === lower);
	}

	copy() {
		if (!editor.doc) return;
		this.clip = stackLook($state.snapshot(editor.stack) as Stack);
		toast('Settings copied');
	}

	paste(all = false) {
		const look = this.clip;
		if (!editor.doc || !look) return;
		if (!all) {
			editor.setLayers(look);
			toast('Settings pasted');
			return;
		}
		const n = editor.docs.length;
		ui.confirm({
			title: `Paste settings to ${n} photos?`,
			body: `Every open photo gets the copied layers and loses its own. Each keeps its crop. Only the photo you're on can be undone.`,
			actions: [
				{
					label: `Paste to ${n} photos`,
					kind: 'danger',
					run: () => {
						for (const d of editor.docs) {
							if (d === editor.doc) continue;
							d.stack.layers = buildLayers(look);
							d.selId = d.stack.layers[d.stack.layers.length - 1].id;
							d.extraIds = [];
						}
						editor.setLayers(look);
						toast(`Settings pasted to ${n} photos`);
					}
				}
			]
		});
	}
}

export const presets = new Presets();
