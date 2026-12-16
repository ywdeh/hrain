import { pointerHeld } from '#lib/core/pointer.ts';
import { freshStack, stackKey, type Stack } from '#lib/grain/params.ts';

const HISTORY_LIMIT = 200;

export class Edit {
	stack = $state<Stack>(freshStack());
	selId = $state(0);
	extraIds = $state<number[]>([]);
	anchorId = 0;

	constructor() {
		this.selId = this.stack.layers[this.stack.layers.length - 1].id;
	}

	fixSel() {
		const has = (id: number) => this.stack.layers.some((l) => l.id === id);
		if (!has(this.selId)) this.selId = this.stack.layers[this.stack.layers.length - 1].id;
		if (this.extraIds.some((id) => !has(id))) this.extraIds = this.extraIds.filter(has);
	}
}

export interface DocInit {
	name: string;
	path?: string;
	size: number;
	modified: number;
	bitmap: ImageBitmap;
	width: number;
	height: number;
	scaledFrom?: [number, number];
	blank?: boolean;
	stack?: Stack;
}

export interface DocView {
	zoom: 'fit' | number;
	cx: number;
	cy: number;
	lx: number;
	ly: number;
}

let nextDoc = 1;

export class Doc extends Edit {
	readonly id = nextDoc++;
	readonly name: string;
	readonly path?: string;
	readonly size: number;
	readonly modified: number;
	readonly bitmap: ImageBitmap;
	readonly width: number;
	readonly height: number;
	readonly scaledFrom?: [number, number];
	readonly blank: boolean;
	view: DocView;

	json = $state('');
	key = $state('');
	baseline = $state('');
	rev = $state(0);
	past: string[] = [];
	future: string[] = [];
	committed = '';

	readonly dirty = $derived(this.key !== this.baseline);
	readonly canUndo = $derived.by(() => {
		void this.rev;
		return this.past.length > 0 || this.json !== this.committed;
	});
	readonly canRedo = $derived.by(() => {
		void this.rev;
		return this.future.length > 0;
	});

	constructor(init: DocInit) {
		super();
		this.name = init.name;
		this.path = init.path;
		this.size = init.size;
		this.modified = init.modified;
		this.bitmap = init.bitmap;
		this.width = init.width;
		this.height = init.height;
		this.scaledFrom = init.scaledFrom;
		this.blank = !!init.blank;
		this.view = { zoom: 'fit', cx: init.width / 2, cy: init.height / 2, lx: init.width / 2, ly: init.height / 2 };
		this.baseline = stackKey(freshStack());
		if (init.stack) {
			this.stack = init.stack;
			this.selId = init.stack.layers[init.stack.layers.length - 1].id;
		}
		this.committed = JSON.stringify($state.snapshot(this.stack));
		this.json = this.committed;
		this.key = stackKey($state.snapshot(this.stack) as Stack);
	}

	watch(onChange: (d: Doc) => void, held: () => boolean) {
		return $effect.root(() => {
			$effect(() => this.refresh());
			let timer = 0;
			$effect(() => {
				void this.json;
				clearTimeout(timer);
				const arm = () =>
					(timer = window.setTimeout(() => {
						if (pointerHeld()) arm();
						else this.commit();
					}, 400));
				if (!held()) arm();
				onChange(this);
			});
			return () => clearTimeout(timer);
		});
	}

	refresh() {
		const snap = $state.snapshot(this.stack) as Stack;
		this.json = JSON.stringify(snap);
		this.key = stackKey(snap);
	}

	markSaved() {
		this.baseline = this.key;
	}

	commit() {
		if (this.json === this.committed) return;
		this.past.push(this.committed);
		if (this.past.length > HISTORY_LIMIT) this.past.shift();
		this.committed = this.json;
		this.future = [];
		this.rev++;
	}

	private restore(json: string) {
		this.committed = json;
		this.stack = JSON.parse(json);
		this.fixSel();
		this.rev++;
	}

	undo() {
		this.commit();
		const prev = this.past.pop();
		if (prev === undefined) return false;
		this.future.push(this.committed);
		this.restore(prev);
		return true;
	}

	redo() {
		this.commit();
		const next = this.future.pop();
		if (next === undefined) return false;
		this.past.push(this.committed);
		this.restore(next);
		return true;
	}
}
