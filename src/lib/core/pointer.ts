let down = 0;

if (typeof window !== 'undefined') {
	window.addEventListener('pointerdown', () => down++, true);
	const up = () => (down = Math.max(0, down - 1));
	window.addEventListener('pointerup', up, true);
	window.addEventListener('pointercancel', up, true);
	window.addEventListener('blur', () => (down = 0));
}

export const pointerHeld = () => down > 0;
