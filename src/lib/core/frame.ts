import { motion } from '#lib/toast.svelte.ts';

export const frame = {
	schedule: (_process = false) => {}
};

export function animateFrames(ms: number) {
	const t0 = performance.now();
	const step = () => {
		frame.schedule();
		if (performance.now() - t0 < ms) requestAnimationFrame(step);
	};
	requestAnimationFrame(step);
}

export const animateFor = (ms: number) => animateFrames(motion(ms) + 40);
