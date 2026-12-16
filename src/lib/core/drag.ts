export interface DragOptions {
	threshold?: number;
	grab?: boolean;
	capture?: Element;
	onStart?: (e: PointerEvent) => void;
	onMove?: (e: PointerEvent) => void;
	onEnd?: (e: PointerEvent, moved: boolean) => void;
	onCancel?: () => void;
}

export function drag(start: PointerEvent, o: DragOptions) {
	const threshold = o.threshold ?? 4;
	const x0 = start.clientX;
	const y0 = start.clientY;
	let moved = false;
	const root = document.documentElement;

	const begin = (e: PointerEvent) => {
		moved = true;
		if (o.grab !== false) root.classList.add('grabbing');
		o.onStart?.(e);
	};
	const move = (e: PointerEvent) => {
		if (!moved) {
			if (Math.hypot(e.clientX - x0, e.clientY - y0) < threshold) return;
			begin(e);
		}
		o.onMove?.(e);
	};
	const stop = () => {
		window.removeEventListener('pointermove', move);
		window.removeEventListener('pointerup', up);
		window.removeEventListener('pointercancel', up);
		window.removeEventListener('keydown', esc, true);
		root.classList.remove('grabbing');
	};
	const up = (e: PointerEvent) => {
		stop();
		o.onEnd?.(e, moved);
	};
	const esc = (e: KeyboardEvent) => {
		if (e.key !== 'Escape') return;
		e.preventDefault();
		e.stopPropagation();
		stop();
		o.onCancel?.();
	};

	if (o.capture) (o.capture as HTMLElement).setPointerCapture?.(start.pointerId);
	window.addEventListener('pointermove', move);
	window.addEventListener('pointerup', up);
	window.addEventListener('pointercancel', up);
	window.addEventListener('keydown', esc, true);
	if (threshold <= 0) begin(start);
}
