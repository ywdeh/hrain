import type { Action } from '#lib/ui/Confirm.svelte';

export interface Ask {
	title: string;
	body: string;
	actions: Action[];
}

class Ui {
	ask = $state<Ask | null>(null);
	making = $state(false);
	editingKeys = $state(false);
	menuOpen = $state(false);
	dropping = $state(false);
	loading = $state(0);
	error = $state('');
	comparing = $state(false);
	monoView = $state(false);
	splitView = $state(false);
	splitAt = $state(0.5);
	panelsHidden = $state(false);
	private onDismiss: (() => void) | null = null;

	confirm(ask: Ask, onDismiss?: () => void) {
		this.ask = { ...ask, actions: ask.actions.map((a) => ({ ...a, run: () => (this.close(), a.run()) })) };
		this.onDismiss = onDismiss ?? null;
	}

	close() {
		this.ask = null;
		this.onDismiss = null;
	}

	dismiss() {
		const f = this.onDismiss;
		this.ask = null;
		this.onDismiss = null;
		f?.();
	}

	get modal() {
		return !!this.ask || this.making || this.editingKeys;
	}
}

export const ui = new Ui();
