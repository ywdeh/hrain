import { addRecent, loadRecent, removeRecent, storeRecent, thumbnail, type Recent } from '#lib/recent.ts';
import { fileName, isTauri } from '#lib/io.ts';

class Recents {
	list = $state<Recent[]>([]);

	load() {
		this.list = isTauri() ? loadRecent() : [];
	}

	remember(path: string, bitmap: ImageBitmap) {
		this.list = addRecent(this.list, { path, name: fileName(path), thumb: thumbnail(bitmap), at: Date.now() });
		storeRecent($state.snapshot(this.list));
	}

	forget(path: string) {
		this.list = removeRecent(this.list, path);
		storeRecent($state.snapshot(this.list));
	}
}

export const recents = new Recents();
