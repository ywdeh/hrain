import { isTauri } from '#lib/io.ts';

export const native = $state({ mica: false });

async function call<T>(cmd: string, args?: Record<string, unknown>) {
	const { invoke } = await import('@tauri-apps/api/core');
	return invoke<T>(cmd, args);
}

export async function prepareWindow() {
	if (!isTauri()) return;
	native.mica = await call<boolean>('native_backdrop').catch(() => false);
	document.documentElement.classList.toggle('mica', native.mica);
}

export function windowReady() {
	if (!isTauri()) return;
	requestAnimationFrame(() => requestAnimationFrame(() => void call('window_ready').catch(() => {})));
}

export function systemMenu(x: number, y: number) {
	if (isTauri()) void call('system_menu', { x, y }).catch(() => {});
}

export function snapFlyout() {
	if (isTauri()) void call('snap_flyout').catch(() => {});
}

const BROWSER_KEYS = new Set(['f3', 'f5', 'f7', 'f12']);
const BROWSER_CTRL = new Set(['r', 'p', 'f', 'g', 'u', 'j', 'h', 'd', 'n', 't']);

export function isBrowserKey(e: KeyboardEvent) {
	const k = e.key.toLowerCase();
	if (BROWSER_KEYS.has(k)) return true;
	if (!(e.ctrlKey || e.metaKey)) return false;
	if (e.shiftKey && (k === 'i' || k === 'c' || k === 'j')) return true;
	return BROWSER_CTRL.has(k);
}
