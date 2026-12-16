import { dpr } from '#lib/core/geometry.ts';

export function drawHistogram(c: HTMLCanvasElement, bins: Uint32Array) {
	const d = dpr();
	const W = Math.round(c.clientWidth * d);
	const H = Math.round(c.clientHeight * d);
	if (c.width !== W || c.height !== H) {
		c.width = W;
		c.height = H;
	}
	const ctx = c.getContext('2d');
	if (!ctx) return;
	ctx.clearRect(0, 0, W, H);
	let total = 0;
	for (let i = 0; i < 256; i++) total += bins[768 + i];
	let peak = 1;
	for (let k = 0; k < 3; k++) for (let i = 1; i < 255; i++) peak = Math.max(peak, bins[k * 256 + i]);
	const colours = ['rgb(255 90 80 / 0.75)', 'rgb(90 220 110 / 0.75)', 'rgb(90 140 255 / 0.8)'];
	ctx.globalCompositeOperation = 'lighter';
	for (let k = 0; k < 3; k++) {
		ctx.beginPath();
		ctx.moveTo(0, H);
		for (let i = 0; i < 256; i++) {
			const v = Math.min(1, Math.sqrt(bins[k * 256 + i] / peak));
			ctx.lineTo((i / 255) * W, H - v * (H - 2));
		}
		ctx.lineTo(W, H);
		ctx.closePath();
		ctx.fillStyle = colours[k];
		ctx.fill();
	}
	ctx.globalCompositeOperation = 'source-over';
	const t = 7 * d;
	const corner = (x: number, dir: number, colour: string, on: boolean) => {
		if (!on) return;
		ctx.fillStyle = colour;
		ctx.beginPath();
		ctx.moveTo(x, 0);
		ctx.lineTo(x + dir * t, 0);
		ctx.lineTo(x, t);
		ctx.fill();
	};
	corner(0, 1, 'rgb(90 140 255)', bins[768] / Math.max(1, total) > 0.002);
	corner(W, -1, 'rgb(255 90 80)', bins[768 + 255] / Math.max(1, total) > 0.002);
}
