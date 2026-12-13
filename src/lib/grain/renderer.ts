import { VERT, PROCESS_FRAG, DISPLAY_FRAG } from './shaders';
import { hexToRgb, type GrainParams } from './params';

export interface View {

	x: number;
	y: number;
	w: number;
	h: number;

	zoom: number;

	cx: number;
	cy: number;
}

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

const levels = (w: number, h: number) => Math.floor(Math.log2(Math.max(w, h))) + 1;

export class GrainRenderer {
	readonly gl: WebGL2RenderingContext;

	readonly maxSize: number;
	width = 0;
	height = 0;

	private proc;
	private disp;
	private vao: WebGLVertexArrayObject;
	private src: WebGLTexture | null = null;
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
			'uVignette', 'uFade', 'uSize', 'uAmount', 'uRough', 'uSoft', 'uColor', 'uResp', 'uSeed',
			'uGrainTint', 'uGrainTintAmt', 'uShTint', 'uShAmt', 'uHiTint', 'uHiAmt'
		]);
		this.disp = program(gl, DISPLAY_FRAG, [
			'uTex', 'uOrigin', 'uViewSize', 'uOffset', 'uZoom', 'uImgSize'
		]);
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

	load(image: TexImageSource, w: number, h: number) {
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

		this.out = this.texture(w, h);
		this.fbo = gl.createFramebuffer()!;
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.out, 0);
		const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		if (status !== gl.FRAMEBUFFER_COMPLETE) {
			throw new Error('The GPU could not allocate a buffer for this image.');
		}
	}

	process(p: GrainParams) {
		const gl = this.gl;
		if (!this.src || !this.fbo) return;
		const { p: prog, u } = this.proc;
		gl.useProgram(prog);
		gl.bindVertexArray(this.vao);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
		gl.viewport(0, 0, this.width, this.height);
		gl.disable(gl.SCISSOR_TEST);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.src);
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
		gl.uniform1f(u.uFade, v(p.fade));
		gl.uniform1f(u.uSize, Math.max(0.3, p.size));
		gl.uniform1f(u.uAmount, v(p.amount));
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
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.bindTexture(gl.TEXTURE_2D, this.out);
		gl.generateMipmap(gl.TEXTURE_2D);
	}

	draw(views: View[], original = false) {
		const gl = this.gl;
		const { width, height } = this.canvas;
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, width, height);
		gl.disable(gl.SCISSOR_TEST);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		if (!this.out) return;

		const { p: prog, u } = this.disp;
		gl.useProgram(prog);
		gl.bindVertexArray(this.vao);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, original ? this.src : this.out);
		gl.uniform1i(u.uTex, 0);
		gl.uniform2f(u.uImgSize, this.width, this.height);
		gl.enable(gl.SCISSOR_TEST);

		for (const v of views) {
			const x = Math.round(v.x);
			const w = Math.round(v.w);
			const h = Math.round(v.h);
			const y = height - Math.round(v.y) - h;
			if (w <= 0 || h <= 0) continue;
			gl.viewport(x, y, w, h);
			gl.scissor(x, y, w, h);
			gl.uniform2f(u.uOrigin, x, y);
			gl.uniform2f(u.uViewSize, w, h);

			let ox = v.cx * v.zoom - w / 2;
			let oy = v.cy * v.zoom - h / 2;
			if (v.zoom >= 1) {
				ox = Math.round(ox);
				oy = Math.round(oy);
			}
			gl.uniform2f(u.uOffset, ox, oy);
			gl.uniform1f(u.uZoom, v.zoom);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		}
		gl.disable(gl.SCISSOR_TEST);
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
		if (this.out) gl.deleteTexture(this.out);
		if (this.fbo) gl.deleteFramebuffer(this.fbo);
		this.src = this.out = this.fbo = null;
	}

	destroy() {
		this.release();
		this.gl.getExtension('WEBGL_lose_context')?.loseContext();
	}
}
