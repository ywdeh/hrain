import { GUIDES } from '#lib/core/guides.ts';
import { frame } from '#lib/core/frame.ts';
import { ACTIONS, comboOf, hitKey, keys, needsMod, type Action } from '#lib/keys.svelte.ts';
import { isBrowserKey, systemMenu } from '#lib/native.svelte.ts';
import { crop } from '#lib/state/crop.svelte.ts';
import { editor } from '#lib/state/editor.svelte.ts';
import { layout } from '#lib/state/layout.svelte.ts';
import { mix } from '#lib/state/mixer.svelte.ts';
import { prefs } from '#lib/state/prefs.svelte.ts';
import { presets } from '#lib/state/presets.svelte.ts';
import { ui } from '#lib/state/ui.svelte.ts';
import { view } from '#lib/state/view.svelte.ts';
import { exportImage } from './exporter.svelte.ts';
import { activate, openDialog, requestClose } from './session.ts';

export function toggleSplit() {
	if (ui.splitView) {
		ui.splitView = false;
		return;
	}
	const d = editor.doc;
	if (d && view.pointerX >= 0) {
		const z = view.current() / (window.devicePixelRatio || 1);
		const left = window.innerWidth / 2 - view.cx * z;
		ui.splitAt = Math.min(1, Math.max(0, (view.pointerX - left) / (d.width * z)));
	}
	ui.splitView = true;
}

export const closeCurrent = () => editor.activeId !== null && requestClose(editor.activeId, exportImage);

function cycleGuides() {
	const i = GUIDES.findIndex((g) => g.id === prefs.guides);
	prefs.guides = GUIDES[(i + 1) % GUIDES.length].id;
}

const bodyFocused = () => !document.activeElement || document.activeElement === document.body || document.activeElement.classList.contains('stage');

export function runAction(a: Action, e: KeyboardEvent): boolean {
	switch (a) {
		case 'menu':
			ui.menuOpen = !ui.menuOpen;
			return true;
		case 'open':
			openDialog();
			return true;
		case 'newCanvas':
			ui.making = true;
			return true;
		case 'save':
			exportImage();
			return true;
		case 'close':
			closeCurrent();
			return true;
		case 'copySettings':
			presets.copy();
			return true;
		case 'pasteSettings':
			presets.paste();
			return true;
		case 'undo':
			editor.undo();
			return true;
		case 'redo':
			editor.redo();
			return true;
		case 'fit':
			if (editor.doc) view.zoomTo('fit');
			return true;
		case 'zoomIn':
			if (editor.doc) view.zoomBy(1.25);
			return true;
		case 'zoomOut':
			if (editor.doc) view.zoomBy(0.8);
			return true;
		case 'hidePanels':
			if (!bodyFocused()) return false;
			ui.panelsHidden = !ui.panelsHidden;
			return true;
		case 'compare':
			return false;
	}
	if (!editor.doc || e.repeat) return !!editor.doc;
	if (a === 'crop') {
		crop.toggle();
		return true;
	}
	if (view.cropping) return false;
	switch (a) {
		case 'addLayer':
			editor.addLayer();
			break;
		case 'duplicateLayer':
			editor.duplicateLayer(editor.cur.selId);
			break;
		case 'actualSize':
			view.zoomTo(view.zoom === 'fit' ? 1 : 'fit');
			break;
		case 'loupe':
			prefs.showLoupe = !prefs.showLoupe;
			break;
		case 'pinLoupe':
			if (prefs.showLoupe) view.toggleLock();
			break;
		case 'histogram':
			prefs.showHisto = !prefs.showHisto;
			break;
		case 'clipping':
			prefs.clipWarn = !prefs.clipWarn;
			break;
		case 'mono':
			ui.monoView = !ui.monoView;
			break;
		case 'split':
			toggleSplit();
			break;
		case 'guides':
			cycleGuides();
			break;
		case 'hidePanel':
			layout.foldDock();
			break;
	}
	return true;
}

const EDITING = ['undo', 'redo', 'copySettings', 'pasteSettings'];

export function onKey(e: KeyboardEvent, down: boolean) {
	const target = e.target as HTMLElement;
	const typing = target.tagName === 'INPUT' && ['text', 'number', ''].includes((target as HTMLInputElement).type);
	if (down && e.altKey && e.code === 'Space') {
		e.preventDefault();
		systemMenu(10, 40);
		return;
	}
	if (e.code === 'Space' && !typing) view.spaceDown = down;
	if (ui.modal) return;
	if (!typing && hitKey(e, 'compare') && !e.ctrlKey && !e.metaKey) {
		ui.comparing = down;
		e.preventDefault();
		return;
	}
	if (!down) return;
	const mod = e.metaKey || e.ctrlKey;
	const combo = comboOf(e);
	const act = combo ? ACTIONS.find((a) => keys[a.id] === combo)?.id : undefined;
	const plain = !!combo && !needsMod(combo);
	if (act && !(plain && typing) && !(typing && EDITING.includes(act))) {
		if (runAction(act, e)) {
			e.preventDefault();
			return;
		}
	}
	if (isBrowserKey(e)) {
		e.preventDefault();
		return;
	}
	const docs = editor.docs;
	if (mod && (e.key === 'Tab' || e.key === 'PageDown' || e.key === 'PageUp')) {
		e.preventDefault();
		if (docs.length < 2) return;
		const back = e.key === 'PageUp' || (e.key === 'Tab' && e.shiftKey);
		const i = docs.findIndex((d) => d.id === editor.activeId);
		activate(docs[(i + (back ? docs.length - 1 : 1)) % docs.length].id);
	} else if (mod && /^Digit[1-9]$/.test(e.code)) {
		e.preventDefault();
		const n = Number(e.code.slice(5));
		const d = n === 9 ? docs[docs.length - 1] : docs[n - 1];
		if (d) activate(d.id);
	} else if (mod && !typing && e.key.toLowerCase() === 'y') {
		e.preventDefault();
		editor.redo();
	} else if (mod && ['r', 'p', 'f', 'g', 'u', 'j'].includes(e.key.toLowerCase())) {
		e.preventDefault();
	} else if (['F1', 'F3', 'F5', 'F7'].includes(e.key) || (e.key === 'F12' && !import.meta.env.DEV)) {
		e.preventDefault();
	} else if (view.cropping && !typing && (e.key === 'Enter' || e.key === 'Escape')) {
		e.preventDefault();
		if (e.key === 'Enter') crop.apply();
		else crop.cancel();
	} else if (!typing && e.key === 'Escape') {
		if (view.lockMode === 'placing') view.lockMode = 'follow';
		if (mix.picking) mix.end();
		else if (editor.clearPicks()) frame.schedule();
	}
}
