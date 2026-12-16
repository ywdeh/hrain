import { VERT, PROCESS_FRAG, DISPLAY_FRAG, BLUR_FRAG, GLASS_FRAG, GLOW_FRAG } from './shaders';
import { hexToRgb, BANDS, type GrainParams, type RenderLayer } from './params';

export interface View {
	x: number;
	y: number;
	w: number;
	h: number;
	zoom: number;
	cx: number;
	cy: number;
}

export interface Look {
	clip?: boolean;
	mono?: boolean;
	band?: number | null;
	split?: number | null;
}

export interface Glass {
	x: number;
	y: number;
	w: number;
	h: number;
	r: number;
	a?: number;
}

const BLUR_SCALE = 4;
const GLOW_RES = 360;
const BG = [20 / 255, 20 / 255, 20 / 255, 1];

type Uniforms = Record<string, WebGLUniformLocation | null>;

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
	const s = gl.createShader(type)!;
	gl.shaderSource(s, src);
	gl.compileShader(s);
	if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
		throw new Error('Shader failed to compile: ' + gl.getShaderInfoLog(s));
	}
	return s;
}

function program(gl: WebGL2RenderingContext, frag: string, names: string[]) {
	const p = gl.createProgram()!;
	gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VERT));
	gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, frag));
	gl.linkProgram(p);
	if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
		throw new Error('Shader failed to link: ' + gl.getProgramInfoLog(p));
	}
	const u: Uniforms = {};
	for (const n of names) u[n] = gl.getUniformLocation(p, n);
	return { p, u };
}

const needsMips = (p: GrainParams) => p.clarity !== 0 || p.sharpen !== 0 || p.edgeSoftness > 0 || p.aberration > 0 || p.fisheye > 0 || p.bloom > 0 || p.halation > 0;

type Step =
	| { kind: 'glow'; layer: RenderLayer; input: number }
	| { kind: 'pass'; layer: RenderLayer; input: number; out: number; y: number }
	| { kind: 'mips'; out: number };

interface Job {
	keys: string[];
	frame: number[];
	steps: Step[];
	out: number;
	cache: number;
	cacheAt: number;
	passes: number;
	t0: number;
}

const START_BUDGET = 2e6;
const MIN_BUDGET = 3e4;
const CHUNK_MS = 24;
const MAX_BUDGET = 2e8;
const MIN_ROWS = 8;

const levels = (w: number, h: number) => Math.floor(Math.log2(Math.max(w, h))) + 1;

export class GrainRenderer {
	readonly gl: WebGL2RenderingContext;

	readonly maxSize: number;
	width = 0;
	height = 0;

	private proc;
	private disp;
	private blur;
	private glass;
	private glowProg;
	private glowTex: WebGLTexture[] = [];
	private glowFbo: WebGLFramebuffer[] = [];
	private glowW = 0;
	private glowH = 0;
	private glowFloat = false;
	private blurTex: WebGLTexture[] = [];
	private blurFbo: WebGLFramebuffer[] = [];
	private blurW = 0;
	private blurH = 0;
	private vao: WebGLVertexArrayObject;
	private src: WebGLTexture | null = null;
	private srcFbo: WebGLFramebuffer | null = null;
	private pp: WebGLTexture[] = [];
	private ppFbo: WebGLFramebuffer[] = [];
	private out: WebGLTexture | null = null;
	private fbo: WebGLFramebuffer | null = null;

	constructor(readonly canvas: HTMLCanvasElement) {
		const gl = canvas.getContext('webgl2', {
			antialias: false,
			alpha: true,
			premultipliedAlpha: true,
			preserveDrawingBuffer: false
		});
		if (!gl) throw new Error('This browser does not support WebGL 2.');
		this.gl = gl;
		this.maxSize = Math.min(
			gl.getParameter(gl.MAX_TEXTURE_SIZE),
			gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
			16384
		);
		this.proc = program(gl, PROCESS_FRAG, [
			'uSrc', 'uImg', 'uExposure', 'uContrast', 'uHigh', 'uShad', 'uWhites', 'uBlacks',
			'uTemp', 'uTintWB', 'uVibrance', 'uSat', 'uMix', 'uClarity', 'uSharpen', 'uClarityLod',
			'uVignette', 'uFrame', 'uFade', 'uSize', 'uAmount', 'uBlank', 'uRough', 'uSoft', 'uColor', 'uResp', 'uSeed',
			'uGrainTint', 'uGrainTintAmt', 'uShTint', 'uShAmt', 'uHiTint', 'uHiAmt', 'uGlow', 'uBloom', 'uHal', 'uCA', 'uEdge', 'uLeak', 'uLeakPos', 'uFish', 'uMode', 'uOpacity'
		]);
		this.disp = program(gl, DISPLAY_FRAG, [
			'uTex', 'uOrigin', 'uViewSize', 'uOffset', 'uZoom', 'uImgSize', 'uBg', 'uClip', 'uMono', 'uCrop', 'uOrig', 'uBand', 'uBandHue', 'uBandWidth', 'uNeutral', 'uSplit', 'uRound'
		]);
		this.blur = program(gl, BLUR_FRAG, ['uTex', 'uStep']);
		this.glass = program(gl, GLASS_FRAG, ['uTex', 'uCanvas', 'uRect', 'uRadius', 'uAlpha']);
		this.glowProg = program(gl, GLOW_FRAG, ['uSrc', 'uLod', 'uExposure', 'uThr', 'uOut']);
		this.glowFloat = !!gl.getExtension('EXT_color_buffer_float');
		this.vao = gl.createVertexArray()!;
	}

	private texture(w: number, h: number) {
		const gl = this.gl;
		const t = gl.createTexture()!;
		gl.bindTexture(gl.TEXTURE_2D, t);
		gl.texStorage2D(gl.TEXTURE_2D, levels(w, h), gl.RGBA8, w, h);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		return t;
	}

	blank = false;

	load(image: TexImageSource, w: number, h: number, blank = false) {
		this.blank = blank;
		const gl = this.gl;
		this.release();
		this.width = w;
		this.height = h;

		this.src = this.texture(w, h);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
		gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
		gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, image);
		gl.generateMipmap(gl.TEXTURE_2D);

		this.srcFbo = this.attach(this.src);
		this.out = this.src;
		this.fbo = this.srcFbo;
	}

	private attach(t: WebGLTexture) {
		const gl = this.gl;
		const f = gl.createFramebuffer()!;
		gl.bindFramebuffer(gl.FRAMEBUFFER, f);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
		const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		if (status !== gl.FRAMEBUFFER_COMPLETE) {
			throw new Error('The GPU could not allocate a buffer for this image.');
		}
		return f;
	}

	private target(i: number) {
		while (this.pp.length <= i) {
			const t = this.texture(this.width, this.height);
			this.pp.push(t);
			this.ppFbo.push(this.attach(t));
		}
		return { tex: this.pp[i], fbo: this.ppFbo[i] };
	}

	private ensureGlow() {
		const gl = this.gl;
		const long = Math.max(this.width, this.height);
		const k = Math.min(1, GLOW_RES / long);
		const w = Math.max(1, Math.round(this.width * k));
		const h = Math.max(1, Math.round(this.height * k));
		if (w === this.glowW && h === this.glowH && this.glowTex.length) return;
		this.dropGlow();
		for (let i = 0; i < 2; i++) {
			const t = gl.createTexture()!;
			gl.bindTexture(gl.TEXTURE_2D, t);
			gl.texStorage2D(gl.TEXTURE_2D, i ? 1 : levels(w, h), this.glowFloat ? gl.RGBA16F : gl.RGBA8, w, h);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, i ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			const f = gl.createFramebuffer()!;
			gl.bindFramebuffer(gl.FRAMEBUFFER, f);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
			this.glowTex.push(t);
			this.glowFbo.push(f);
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		this.glowW = w;
		this.glowH = h;
	}

	private dropGlow() {
		for (const t of this.glowTex) this.gl.deleteTexture(t);
		for (const f of this.glowFbo) this.gl.deleteFramebuffer(f);
		this.glowTex = [];
		this.glowFbo = [];
		this.glowW = this.glowH = 0;
	}

	private makeGlow(p: GrainParams, input: WebGLTexture) {
		const gl = this.gl;
		this.ensureGlow();
		const w = this.glowW;
		const h = this.glowH;
		gl.bindVertexArray(this.vao);
		gl.disable(gl.SCISSOR_TEST);
		gl.viewport(0, 0, w, h);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.glowFbo[0]);
		gl.useProgram(this.glowProg.p);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, input);
		gl.uniform1i(this.glowProg.u.uSrc, 0);
		gl.uniform1f(this.glowProg.u.uLod, Math.max(0, Math.log2(this.width / w)));
		gl.uniform1f(this.glowProg.u.uExposure, p.exposure);
		gl.uniform1f(this.glowProg.u.uThr, 0.35 + (p.glowThreshold / 100) * 0.55);
		gl.uniform2f(this.glowProg.u.uOut, w, h);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.useProgram(this.blur.p);
		gl.uniform1i(this.blur.u.uTex, 0);
		const spread = 0.4 + (p.glowSize / 100) * 2.1;
		for (const s of [spread * 0.5, spread]) {
			gl.bindFramebuffer(gl.FRAMEBUFFER, this.glowFbo[1]);
			gl.bindTexture(gl.TEXTURE_2D, this.glowTex[0]);
			gl.uniform2f(this.blur.u.uStep, s, 0);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			gl.bindFramebuffer(gl.FRAMEBUFFER, this.glowFbo[0]);
			gl.bindTexture(gl.TEXTURE_2D, this.glowTex[1]);
			gl.uniform2f(this.blur.u.uStep, 0, s);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		}
		gl.bindTexture(gl.TEXTURE_2D, this.glowTex[0]);
		gl.generateMipmap(gl.TEXTURE_2D);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	}

	private keys: string[] = [];
	private cacheAt = 0;
	private cacheIdx = -1;
	private outIdx = -1;
	private job: Job | null = null;
	private next: { layers: RenderLayer[]; frame: number[] } | null = null;
	private fence: WebGLSync | null = null;
	private sent = 0;

	private used = 0;
	private budget = START_BUDGET;
	lastPasses = 0;
	version = 0;

	get busy() {
		return !!this.job;
	}

	lastMs = 0;
	oncommit: (() => void) | null = null;

	private keysOf(layers: RenderLayer[], frame: number[]) {
		const fk = frame.join(',');
		return layers.map((l) => fk + JSON.stringify(l));
	}

	private plan(layers: RenderLayer[], frame: number[]): Job | null {
		const keys = this.keysOf(layers, frame);
		let f = 0;
		while (f < keys.length && f < this.keys.length && keys[f] === this.keys[f]) f++;
		if (f === keys.length && keys.length === this.keys.length && this.out) return null;
		const start = this.cacheAt > 0 && this.cacheAt <= f ? this.cacheAt : 0;
		let cache = start ? this.cacheIdx : -1;
		let ti = start ? cache : -1;
		const steps: Step[] = [];
		for (let i = start; i < layers.length; i++) {
			const toCache = i === f - 1;
			const ni = [0, 1, 2, 3].find((k) => k !== ti && k !== this.outIdx && (toCache || k !== cache))!;
			const layer = layers[i];
			if (layer.params.bloom > 0 || layer.params.halation > 0) steps.push({ kind: 'glow', layer, input: ti });
			steps.push({ kind: 'pass', layer, input: ti, out: ni, y: 0 });
			if (toCache) cache = ni;
			if (toCache || i === layers.length - 1 || needsMips(layers[i + 1].params)) steps.push({ kind: 'mips', out: ni });
			ti = ni;
		}
		return { keys, frame, steps, out: ti, cache, cacheAt: f > start ? f : start, passes: layers.length - start, t0: performance.now() };
	}

	private tex(i: number) {
		return i < 0 ? this.src! : this.target(i).tex;
	}

	exporting = false;

	begin(layers: RenderLayer[], frame: number[] = [0, 0, 1, 1]) {
		if (!this.src || this.exporting) return;
		const keys = this.keysOf(layers, frame);
		const same = (a: string[]) => a.length === keys.length && a.every((k, i) => k === keys[i]);
		if (this.job) {
			if (same(this.job.keys)) {
				this.next = null;
				return;
			}
			if (same(this.keys)) {
				this.drop();
				return;
			}
			this.next = { layers, frame };
			return;
		}
		this.job = this.plan(layers, frame);
	}

	work() {
		if (this.job && !this.fence && !this.exporting) this.pump();
	}

	async renderAsync(layers: RenderLayer[], frame: number[] = [0, 0, 1, 1]) {
		if (!this.src || !this.srcFbo) return;
		this.exporting = true;
		try {
			this.drop();
			const job = this.plan(layers, frame);
			if (!job) {
				this.lastPasses = 0;
				return;
			}
			const gl = this.gl;
			while (job.steps.length) {
				let left = this.budget;
				while (job.steps.length && left > 0) left -= this.run(job, left);
				const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
				gl.flush();
				await new Promise<void>((done) => {
					const poll = () => {
						if (gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED) {
							gl.deleteSync(fence);
							done();
						} else setTimeout(poll, 1);
					};
					poll();
				});
			}
			this.commit(job);
		} finally {
			this.exporting = false;
		}
	}

	private pump() {
		const gl = this.gl;
		let left = this.budget;
		while (this.job && left > 0) {
			if (this.job.steps.length) left -= this.run(this.job, left);
			if (!this.job.steps.length) {
				const job = this.job;
				this.commit(job);
				const n = this.next;
				this.next = null;
				this.job = n ? this.plan(n.layers, n.frame) : null;
				this.oncommit?.();
			}
		}
		this.used = this.budget - left;
		const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
		this.fence = fence;
		this.sent = performance.now();
		gl.flush();
		const poll = () => {
			if (this.fence !== fence) return;
			if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) {
				setTimeout(poll, 1);
				return;
			}
			this.settle(fence);
			if (this.job) this.pump();
		};
		setTimeout(poll, 1);
	}

	private settle(fence: WebGLSync) {
		const ms = Math.max(1, performance.now() - this.sent);
		this.gl.deleteSync(fence);
		this.fence = null;
		if (this.used < this.budget * 0.9) return;
		if (ms < CHUNK_MS * 0.75) this.budget = Math.min(MAX_BUDGET, this.budget * 1.3);
		else if (ms > CHUNK_MS * 1.25) this.budget = Math.max(MIN_BUDGET, this.budget * Math.max(0.5, CHUNK_MS / ms));
	}

	private run(job: Job, left: number) {
		const gl = this.gl;
		const s = job.steps[0];
		const px = this.width * this.height;
		if (s.kind === 'glow') {
			this.makeGlow(s.layer.params, this.tex(s.input));
			job.steps.shift();
			return px * 0.05;
		}
		if (s.kind === 'mips') {
			gl.bindTexture(gl.TEXTURE_2D, this.tex(s.out));
			gl.generateMipmap(gl.TEXTURE_2D);
			job.steps.shift();
			return px * 0.1;
		}
		const rows = Math.max(MIN_ROWS, Math.floor(left / this.width));
		const y1 = Math.min(this.height, s.y + rows);
		this.pass(s.layer, this.tex(s.input), this.target(s.out).fbo, job.frame, s.y, y1);
		const cost = (y1 - s.y) * this.width;
		s.y = y1;
		if (y1 >= this.height) job.steps.shift();
		return cost;
	}

	private commit(job: Job) {
		this.version++;
		if (job.passes) this.lastMs = (performance.now() - job.t0) / job.passes;
		this.keys = job.keys;
		this.cacheIdx = job.cache;
		this.cacheAt = job.cacheAt;
		this.lastPasses = job.passes;
		this.outIdx = job.out;
		this.out = this.tex(job.out);
		this.fbo = job.out < 0 ? this.srcFbo : this.target(job.out).fbo;
	}

	private drop() {
		this.job = null;
		this.next = null;
		this.cacheAt = 0;
		this.cacheIdx = -1;
	}

	process(layers: RenderLayer[], frame: number[] = [0, 0, 1, 1]) {
		if (!this.src || !this.srcFbo) return;
		if (this.job) this.drop();
		const job = this.plan(layers, frame);
		if (!job) {
			this.lastPasses = 0;
			return;
		}
		while (job.steps.length) this.run(job, Infinity);
		this.commit(job);
	}

	private pass(layer: RenderLayer, input: WebGLTexture, target: WebGLFramebuffer, f: number[], y0: number, y1: number) {
		const gl = this.gl;
		const p = layer.params;
		const glow = p.bloom > 0 || p.halation > 0;
		const { p: prog, u } = this.proc;
		gl.useProgram(prog);
		gl.bindVertexArray(this.vao);
		gl.bindFramebuffer(gl.FRAMEBUFFER, target);
		gl.viewport(0, 0, this.width, this.height);
		gl.enable(gl.SCISSOR_TEST);
		gl.scissor(0, y0, this.width, y1 - y0);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, input);
		gl.uniform1i(u.uSrc, 0);
		const v = (x: number) => x / 100;
		gl.uniform2f(u.uImg, this.width, this.height);
		gl.uniform1f(u.uExposure, p.exposure);
		gl.uniform1f(u.uContrast, v(p.contrast));
		gl.uniform1f(u.uHigh, v(p.highlights));
		gl.uniform1f(u.uShad, v(p.shadows));
		gl.uniform1f(u.uWhites, v(p.whites));
		gl.uniform1f(u.uBlacks, v(p.blacks));
		gl.uniform1f(u.uTemp, v(p.temperature));
		gl.uniform1f(u.uTintWB, v(p.tint));
		gl.uniform1f(u.uVibrance, v(p.vibrance));
		gl.uniform1f(u.uSat, v(p.saturation));
		gl.uniform3fv(u.uMix, new Float32Array(p.mixer.map(v)));
		gl.uniform1f(u.uClarity, v(p.clarity));
		gl.uniform1f(u.uSharpen, v(p.sharpen));

		gl.uniform1f(u.uClarityLod, Math.max(1, Math.log2(Math.max(this.width, this.height) / 60)));
		gl.uniform1f(u.uVignette, v(p.vignette));
		gl.uniform4f(u.uFrame, f[0], f[1], f[2], f[3]);
		gl.uniform1f(u.uFade, v(p.fade));
		gl.uniform1f(u.uSize, Math.max(0.3, p.size));
		gl.uniform1f(u.uAmount, v(p.amount));
		gl.uniform1f(u.uBlank, this.blank ? 1 : 0);
		gl.uniform1f(u.uRough, v(p.roughness));
		gl.uniform1f(u.uSoft, v(p.softness));
		gl.uniform1f(u.uColor, v(p.color));
		gl.uniform3f(u.uResp, v(p.grainShadows), v(p.grainMidtones), v(p.grainHighlights));
		gl.uniform1ui(u.uSeed, p.seed >>> 0);
		gl.uniform3fv(u.uGrainTint, hexToRgb(p.grainTint));
		gl.uniform1f(u.uGrainTintAmt, v(p.grainTintAmount));
		gl.uniform3fv(u.uShTint, hexToRgb(p.shadowTint));
		gl.uniform1f(u.uShAmt, v(p.shadowTintAmount));
		gl.uniform3fv(u.uHiTint, hexToRgb(p.highlightTint));
		gl.uniform1f(u.uHiAmt, v(p.highlightTintAmount));
		gl.uniform1f(u.uBloom, glow ? v(p.bloom) : 0);
		gl.uniform1f(u.uHal, glow ? v(p.halation) : 0);
		gl.uniform1f(u.uCA, v(p.aberration));
		gl.uniform1f(u.uEdge, v(p.edgeSoftness));
		gl.uniform1f(u.uLeak, v(p.leak));
		gl.uniform1f(u.uLeakPos, v(p.leakPosition));
		gl.uniform1f(u.uMode, layer.mode);
		gl.uniform1f(u.uOpacity, layer.opacity);
		gl.uniform1f(u.uFish, v(p.fisheye));
		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D, glow ? this.glowTex[0] : input);
		gl.uniform1i(u.uGlow, 1);
		gl.activeTexture(gl.TEXTURE0);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.disable(gl.SCISSOR_TEST);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	}

	private ensureBlur(w: number, h: number) {
		const gl = this.gl;
		if (w === this.blurW && h === this.blurH && this.blurTex.length) return;
		for (const t of this.blurTex) gl.deleteTexture(t);
		for (const f of this.blurFbo) gl.deleteFramebuffer(f);
		this.blurTex = [];
		this.blurFbo = [];
		for (let i = 0; i < 2; i++) {
			const t = gl.createTexture()!;
			gl.bindTexture(gl.TEXTURE_2D, t);
			gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			const f = gl.createFramebuffer()!;
			gl.bindFramebuffer(gl.FRAMEBUFFER, f);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
			this.blurTex.push(t);
			this.blurFbo.push(f);
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		this.blurW = w;
		this.blurH = h;
	}

	private drawView(v: View, canvasH: number, scale: number, bg: number[]) {
		const gl = this.gl;
		const { u } = this.disp;
		const x = Math.round(v.x * scale);
		const w = Math.round(v.w * scale);
		const h = Math.round(v.h * scale);
		const y = canvasH - Math.round(v.y * scale) - h;
		if (w <= 0 || h <= 0) return;
		const zoom = v.zoom * scale;
		gl.viewport(x, y, w, h);
		gl.scissor(x, y, w, h);
		gl.uniform2f(u.uOrigin, x, y);
		gl.uniform2f(u.uViewSize, w, h);
		gl.uniform2f(u.uRound, 0, 0);
		gl.uniform4fv(u.uBg, bg);
		let ox = v.cx * zoom - w / 2;
		let oy = v.cy * zoom - h / 2;
		if (zoom >= 1) {
			ox = Math.round(ox);
			oy = Math.round(oy);
		}
		gl.uniform2f(u.uOffset, ox, oy);
		gl.uniform1f(u.uZoom, zoom);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}

	private bindDisplay(tex: WebGLTexture | null, look: Look) {
		const gl = this.gl;
		gl.useProgram(this.disp.p);
		gl.bindVertexArray(this.vao);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, tex);
		gl.uniform1i(this.disp.u.uTex, 0);
		gl.uniform2f(this.disp.u.uImgSize, this.width, this.height);
		gl.uniform4fv(this.disp.u.uCrop, this.cropPx());
		gl.uniform1f(this.disp.u.uClip, look.clip ? 1 : 0);
		gl.uniform1f(this.disp.u.uMono, look.mono ? 1 : 0);
		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D, this.src);
		gl.uniform1i(this.disp.u.uOrig, 1);
		gl.activeTexture(gl.TEXTURE0);
		gl.uniform1f(this.disp.u.uNeutral, this.blank ? 1 : 0);
		gl.uniform1f(this.disp.u.uSplit, look.split ?? -1);
		const b = look.band ?? null;
		gl.uniform1f(this.disp.u.uBand, b === null ? 0 : 1);
		gl.uniform1f(this.disp.u.uBandHue, b === null ? 0 : BANDS[b].hue);
		gl.uniform1f(this.disp.u.uBandWidth, b !== null && b < 3 ? 30 : 45);
	}

	draw(views: View[], original = false, glass: Glass[] = [], look: Look = {}) {
		const gl = this.gl;
		const { width, height } = this.canvas;
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, width, height);
		gl.disable(gl.SCISSOR_TEST);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		if (!this.out || !views.length) return;

		const tex = original ? this.src : this.out;
		const bindDisplay = () => this.bindDisplay(tex, look);
		const none = [0, 0, 0, 0];

		bindDisplay();
		gl.enable(gl.SCISSOR_TEST);
		this.drawView(views[0], height, 1, none);

		if (glass.length) {
			const bw = Math.max(1, Math.ceil(width / BLUR_SCALE));
			const bh = Math.max(1, Math.ceil(height / BLUR_SCALE));
			this.ensureBlur(bw, bh);
			gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFbo[0]);
			gl.uniform1f(this.disp.u.uClip, 0);
			gl.uniform1f(this.disp.u.uBand, 0);
			this.drawView(views[0], bh, bw / width, BG);
			gl.disable(gl.SCISSOR_TEST);
			gl.useProgram(this.blur.p);
			gl.uniform1i(this.blur.u.uTex, 0);
			gl.viewport(0, 0, bw, bh);
			for (let pass = 0; pass < 2; pass++) {
				gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFbo[1]);
				gl.bindTexture(gl.TEXTURE_2D, this.blurTex[0]);
				gl.uniform2f(this.blur.u.uStep, 1, 0);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
				gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFbo[0]);
				gl.bindTexture(gl.TEXTURE_2D, this.blurTex[1]);
				gl.uniform2f(this.blur.u.uStep, 0, 1);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
			}
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, width, height);
			gl.useProgram(this.glass.p);
			gl.bindTexture(gl.TEXTURE_2D, this.blurTex[0]);
			gl.uniform1i(this.glass.u.uTex, 0);
			gl.uniform2f(this.glass.u.uCanvas, width, height);
			gl.enable(gl.SCISSOR_TEST);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
			for (const g of glass) {
				const x = Math.floor(g.x);
				const w = Math.ceil(g.w);
				const h = Math.ceil(g.h);
				const y = height - Math.floor(g.y) - h;
				if (w <= 0 || h <= 0) continue;
				gl.scissor(x, y, w, h);
				gl.uniform4f(this.glass.u.uRect, x, y, w, h);
				gl.uniform1f(this.glass.u.uRadius, Math.min(g.r, w / 2, h / 2));
				gl.uniform1f(this.glass.u.uAlpha, g.a ?? 1);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
			}
			gl.disable(gl.BLEND);
			bindDisplay();
		}

		gl.uniform1f(this.disp.u.uSplit, -1);
		for (const v of views.slice(1)) this.drawView(v, height, 1, none);
		gl.disable(gl.SCISSOR_TEST);
	}

	private lensFbo: WebGLFramebuffer | null = null;
	private lensTex: WebGLTexture | null = null;
	private lensW = 0;
	private lensH = 0;

	lensPixels(v: View, original: boolean, look: Look): Uint8ClampedArray | null {
		const gl = this.gl;
		if (!this.out) return null;
		const w = Math.max(1, Math.round(v.w));
		const h = Math.max(1, Math.round(v.h));
		if (!this.lensFbo || this.lensW !== w || this.lensH !== h) {
			if (this.lensFbo) gl.deleteFramebuffer(this.lensFbo);
			if (this.lensTex) gl.deleteTexture(this.lensTex);
			this.lensTex = gl.createTexture()!;
			gl.bindTexture(gl.TEXTURE_2D, this.lensTex);
			gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
			this.lensFbo = gl.createFramebuffer()!;
			gl.bindFramebuffer(gl.FRAMEBUFFER, this.lensFbo);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.lensTex, 0);
			this.lensW = w;
			this.lensH = h;
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.lensFbo);
		this.bindDisplay(original ? this.src : this.out, { ...look, split: null });
		gl.enable(gl.SCISSOR_TEST);
		this.drawView({ x: 0, y: 0, w, h, zoom: v.zoom, cx: v.cx, cy: v.cy }, h, 1, [0, 0, 0, 0]);
		gl.disable(gl.SCISSOR_TEST);
		const px = new Uint8Array(w * h * 4);
		gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
		gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		const out = new Uint8ClampedArray(w * h * 4);
		const row = w * 4;
		for (let y = 0; y < h; y++) out.set(px.subarray((h - 1 - y) * row, (h - y) * row), y * row);
		return out;
	}

	private histFbo: WebGLFramebuffer | null = null;
	private histTex: WebGLTexture | null = null;

	histogram(): Uint32Array | null {
		const gl = this.gl;
		if (!this.out) return null;
		const S = 256;
		if (!this.histFbo) {
			this.histTex = gl.createTexture()!;
			gl.bindTexture(gl.TEXTURE_2D, this.histTex);
			gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, S, S);
			this.histFbo = gl.createFramebuffer()!;
			gl.bindFramebuffer(gl.FRAMEBUFFER, this.histFbo);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.histTex, 0);
		}
		const [cx0, cy0, cx1, cy1] = this.cropPx();
		const z = Math.min(S / (cx1 - cx0), S / (cy1 - cy0));
		const w = Math.max(1, Math.round((cx1 - cx0) * z));
		const h = Math.max(1, Math.round((cy1 - cy0) * z));
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.histFbo);
		gl.useProgram(this.disp.p);
		gl.bindVertexArray(this.vao);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.out);
		gl.uniform1i(this.disp.u.uTex, 0);
		gl.uniform2f(this.disp.u.uImgSize, this.width, this.height);
		gl.uniform4f(this.disp.u.uCrop, cx0, cy0, cx1, cy1);
		gl.uniform1f(this.disp.u.uClip, 0);
		gl.uniform1f(this.disp.u.uMono, 0);
		gl.enable(gl.SCISSOR_TEST);
		this.drawView({ x: 0, y: 0, w, h, zoom: z, cx: (cx0 + cx1) / 2, cy: (cy0 + cy1) / 2 }, S, 1, [0, 0, 0, 0]);
		gl.disable(gl.SCISSOR_TEST);
		const px = new Uint8Array(w * h * 4);
		gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
		gl.readPixels(0, S - h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		const bins = new Uint32Array(256 * 4);
		for (let i = 0; i < px.length; i += 4) {
			const r = px[i];
			const g = px[i + 1];
			const b = px[i + 2];
			bins[r]++;
			bins[256 + g]++;
			bins[512 + b]++;
			bins[768 + ((r * 54 + g * 183 + b * 19) >> 8)]++;
		}
		return bins;
	}

	crop: number[] | null = null;
	private cropPx() {
		const c = this.crop ?? [0, 0, 1, 1];
		return [c[0] * this.width, c[1] * this.height, (c[0] + c[2]) * this.width, (c[1] + c[3]) * this.height];
	}

	readPixels(): Uint8Array {
		const gl = this.gl;
		const buf = new Uint8Array(this.width * this.height * 4);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
		gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
		gl.readPixels(0, 0, this.width, this.height, gl.RGBA, gl.UNSIGNED_BYTE, buf);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		return buf;
	}

	private release() {
		const gl = this.gl;
		if (this.src) gl.deleteTexture(this.src);
		if (this.srcFbo) gl.deleteFramebuffer(this.srcFbo);
		for (const t of this.pp) gl.deleteTexture(t);
		for (const f of this.ppFbo) gl.deleteFramebuffer(f);
		this.pp = [];
		this.ppFbo = [];
		this.keys = [];
		this.drop();
		this.outIdx = -1;
		this.lastPasses = 0;
		this.version++;
		this.src = this.srcFbo = this.out = this.fbo = null;
		this.dropGlow();
	}

	destroy() {
		this.release();
		for (const t of this.blurTex) this.gl.deleteTexture(t);
		if (this.histTex) this.gl.deleteTexture(this.histTex);
		if (this.histFbo) this.gl.deleteFramebuffer(this.histFbo);
		for (const f of this.blurFbo) this.gl.deleteFramebuffer(f);
		this.gl.getExtension('WEBGL_lose_context')?.loseContext();
	}
}
