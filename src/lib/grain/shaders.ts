export const VERT = `#version 300 es
void main() {
	vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
	gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const PROCESS_FRAG = `#version 300 es
precision highp float;
precision highp int;

uniform sampler2D uSrc;
uniform vec2  uImg;

uniform float uExposure;
uniform float uContrast;
uniform float uHigh;
uniform float uShad;
uniform float uWhites;
uniform float uBlacks;

uniform float uTemp;
uniform float uTintWB;
uniform float uVibrance;
uniform float uSat;
uniform vec3  uMix[8];

uniform float uClarity;
uniform float uSharpen;
uniform float uClarityLod;
uniform float uVignette;
uniform vec4 uFrame;
uniform float uFade;

uniform float uSize;
uniform float uAmount;
uniform float uBlank;
uniform float uRough;
uniform float uSoft;
uniform float uColor;
uniform vec3  uResp;
uniform uint  uSeed;

uniform vec3  uGrainTint;
uniform float uGrainTintAmt;
uniform vec3  uShTint;
uniform float uShAmt;
uniform vec3  uHiTint;
uniform float uHiAmt;

uniform sampler2D uGlow;
uniform float uBloom;
uniform float uHal;
uniform float uCA;
uniform float uEdge;
uniform float uLeak;
uniform float uLeakPos;
uniform float uFish;
uniform float uMode;
uniform float uOpacity;

out vec4 outColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
const float BAND_HUE[8] = float[8](0.0, 30.0, 60.0, 120.0, 180.0, 225.0, 270.0, 315.0);

vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSrgb(vec3 c) {
	c = max(c, 0.0);
	return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

float lumOf(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
vec3 clipColor(vec3 c) {
	float l = lumOf(c);
	float n = min(c.r, min(c.g, c.b));
	float x = max(c.r, max(c.g, c.b));
	if (n < 0.0) c = l + (c - l) * l / max(l - n, 1e-5);
	if (x > 1.0) c = l + (c - l) * (1.0 - l) / max(x - l, 1e-5);
	return c;
}
vec3 withLum(vec3 c, float l) { return clipColor(c + (l - lumOf(c))); }
float satOf(vec3 c) { return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); }
vec3 withSat(vec3 c, float s) {
	float mx = max(c.r, max(c.g, c.b));
	float mn = min(c.r, min(c.g, c.b));
	float d = mx - mn;
	return d > 1e-5 ? (c - mn) * s / d : vec3(0.0);
}
vec3 softLight(vec3 b, vec3 s) {
	vec3 d = mix(sqrt(b), ((16.0 * b - 12.0) * b + 4.0) * b, step(b, vec3(0.25)));
	return mix(b + (2.0 * s - 1.0) * (d - b), b - (1.0 - 2.0 * s) * b * (1.0 - b), step(s, vec3(0.5)));
}
vec3 hardLight(vec3 b, vec3 s) {
	return mix(1.0 - (1.0 - b) * (1.0 - (2.0 * s - 1.0)), b * 2.0 * s, step(s, vec3(0.5)));
}
vec3 blendMode(vec3 b, vec3 s, int m) {
	b = clamp(b, 0.0, 1.0);
	s = clamp(s, 0.0, 1.0);
	if (m == 1) return min(b, s);
	if (m == 2) return b * s;
	if (m == 3) return max(b + s - 1.0, 0.0);
	if (m == 4) return mix(1.0 - min(vec3(1.0), (1.0 - b) / max(s, 1e-5)), vec3(1.0), step(1.0 - 1e-5, b));
	if (m == 5) return max(b, s);
	if (m == 6) return 1.0 - (1.0 - b) * (1.0 - s);
	if (m == 7) return min(b + s, 1.0);
	if (m == 8) return mix(min(vec3(1.0), b / max(1.0 - s, 1e-5)), vec3(0.0), step(b, vec3(1e-5)));
	if (m == 9) return hardLight(s, b);
	if (m == 10) return softLight(b, s);
	if (m == 11) return hardLight(b, s);
	if (m == 12) return abs(b - s);
	if (m == 13) return b + s - 2.0 * b * s;
	if (m == 14) return withLum(withSat(s, satOf(b)), lumOf(b));
	if (m == 15) return withLum(withSat(b, satOf(s)), lumOf(b));
	if (m == 16) return withLum(s, lumOf(b));
	if (m == 17) return withLum(b, lumOf(s));
	return s;
}
vec3 lightLayer(vec3 c, vec3 add) {
	vec3 lg = clamp(toLinear(c), 0.0, 1.0);
	lg += (1.0 - exp(-add)) * (1.0 - lg);
	return clamp(toSrgb(lg), 0.0, 1.0);
}

vec3 rgb2hsv(vec3 c) {
	vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
	vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
	vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
	float d = q.x - min(q.w, q.y);
	return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-10)), d / (q.x + 1e-10), q.x);
}
vec3 hsv2rgb(vec3 c) {
	vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
	return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}

uvec4 pcg4d(uvec4 v) {
	v = v * 1664525u + 1013904223u;
	v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
	v ^= v >> 16u;
	v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
	return v;
}

vec4 gdot(ivec2 c, vec2 f, uint octave) {
	uvec4 h = pcg4d(uvec4(uvec2(c), uSeed, octave));
	vec4 gx = vec4(h & 0xFFFFu) / 32767.5 - 1.0;
	vec4 gy = vec4(h >> 16u) / 32767.5 - 1.0;
	return gx * f.x + gy * f.y;
}

vec4 gnoise(vec2 p, uint octave) {
	vec2 i = floor(p);
	vec2 f = p - i;
	ivec2 ii = ivec2(i);
	vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
	vec4 a = gdot(ii,               f,                  octave);
	vec4 b = gdot(ii + ivec2(1, 0), f - vec2(1.0, 0.0), octave);
	vec4 c = gdot(ii + ivec2(0, 1), f - vec2(0.0, 1.0), octave);
	vec4 d = gdot(ii + ivec2(1, 1), f - vec2(1.0, 1.0), octave);
	return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 5.69;
}

vec3 setLuma(vec3 c, float L, float L2) {
	return mix(c + (L2 - L), c * (L2 / max(L, 1e-4)), smoothstep(0.0, 0.08, L));
}

void main() {
	ivec2 px = ivec2(gl_FragCoord.xy);
	vec2 uv = gl_FragCoord.xy / uImg;
	vec4 src = texelFetch(uSrc, px, 0);
	vec3 c = src.rgb;

	vec2 fq = ((uv - uFrame.xy) / uFrame.zw - 0.5) * 2.0;
	float aspect = (uImg.x * uFrame.z) / (uImg.y * uFrame.w);
	vec2 fa = fq * vec2(aspect, 1.0) / sqrt(aspect * aspect + 1.0) * 1.4142;
	float rr = dot(fa, fa) * 0.5;
	vec2 mid = uFrame.xy + uFrame.zw * 0.5;
	vec2 suv = uv;
	if (uFish > 0.0) {
		float k = uFish * 0.6;
		suv = mid + (uv - mid) * (1.0 + k * rr) / (1.0 + k);
	}
	if (uCA > 0.0 || uEdge > 0.0 || uFish > 0.0) {
		float lod = max(uEdge * 4.5 * smoothstep(0.15, 1.0, rr), 0.001);
		vec2 shift = (suv - mid) * rr * uCA * 0.012;
		if (uCA > 0.0) {
			c = vec3(
				textureLod(uSrc, suv - shift, lod).r,
				textureLod(uSrc, suv, lod).g,
				textureLod(uSrc, suv + shift, lod).b
			);
		} else {
			c = textureLod(uSrc, suv, lod).rgb;
		}
	}

	bool detail = uSharpen != 0.0 || uClarity != 0.0;
	vec3 fine = vec3(0.0);
	vec3 coarse = vec3(0.0);
	if (detail) {
		fine = c - textureLod(uSrc, suv, 1.2).rgb;
		coarse = c - textureLod(uSrc, suv, uClarityLod).rgb;
	}

	vec3 lin = toLinear(c) * exp2(uExposure);
	lin *= vec3(1.0 + uTemp * 0.3, 1.0 - uTintWB * 0.25, 1.0 - uTemp * 0.3);
	c = toSrgb(lin);

	float L = dot(c, LUMA);
	c += fine * (uSharpen * 1.6);
	c += coarse * (uClarity * 0.9 * (1.0 - abs(2.0 * clamp(L, 0.0, 1.0) - 1.0)));

	L = dot(c, LUMA);
	float Lc = clamp(L, 0.0, 1.0);
	float L2 = Lc;
	L2 += 0.3 * uShad * 6.75 * Lc * (1.0 - Lc) * (1.0 - Lc);
	L2 += 0.3 * uHigh * 6.75 * Lc * Lc * (1.0 - Lc);
	L2 += 0.15 * uBlacks * pow(1.0 - Lc, 4.0);
	L2 += 0.15 * uWhites * pow(Lc, 4.0);
	L2 = clamp(L2, 0.0, 1.2);
	float sCurve = L2 * L2 * (3.0 - 2.0 * min(L2, 1.0));
	L2 = uContrast >= 0.0 ? mix(L2, sCurve, uContrast) : mix(L2, 0.5 + (L2 - 0.5) * 0.4, -uContrast);
	c = setLuma(c, L, L2);
	c = clamp(c, 0.0, 1.0);

	L = dot(c, LUMA);
	float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
	c = L + (c - L) * (1.0 + uSat) * (1.0 + uVibrance * (1.0 - sat));
	c = clamp(c, 0.0, 1.0);

	bool hasMix = false;
	for (int i = 0; i < 8; i++) hasMix = hasMix || uMix[i] != vec3(0.0);
	if (hasMix) {
		vec3 hsv = rgb2hsv(c);
		float hue = hsv.x * 360.0;
		vec3 adj = vec3(0.0);
		float wsum = 0.0;
		for (int i = 0; i < 8; i++) {
			float d = abs(hue - BAND_HUE[i]);
			d = min(d, 360.0 - d);
			float width = (i == 0 || i == 1 || i == 2) ? 30.0 : 45.0;
			float w = max(0.0, 1.0 - d / width);
			w = w * w * (3.0 - 2.0 * w);
			adj += uMix[i] * w;
			wsum += w;
		}
		adj /= max(wsum, 1.0);
		float chroma = smoothstep(0.0, 0.25, hsv.y);
		hsv.x = fract(hsv.x + adj.x * (30.0 / 360.0) * chroma);
		hsv.y = clamp(hsv.y * (1.0 + adj.y), 0.0, 1.0);
		vec3 mixed = hsv2rgb(hsv);
		float Lm = dot(mixed, LUMA);
		mixed = setLuma(mixed, Lm, clamp(Lm * (1.0 + adj.z * 0.5 * chroma), 0.0, 1.0));
		c = clamp(mixed, 0.0, 1.0);
	}

	L = dot(c, LUMA);
	float ws = 1.0 - smoothstep(0.0, 0.6, L);
	float wh = smoothstep(0.4, 1.0, L);
	c += (uShTint - dot(uShTint, LUMA)) * (uShAmt * ws * 0.5);
	c += (uHiTint - dot(uHiTint, LUMA)) * (uHiAmt * wh * 0.5);

	c = mix(c, 0.06 + c * 0.9, uFade);

	vec2 q = ((uv - uFrame.xy) / uFrame.zw - 0.5) * 2.0;
	float vr = length(q * vec2(1.0, (uImg.y * uFrame.w) / (uImg.x * uFrame.z)) * vec2(0.85, 1.15));
	float vmask = smoothstep(0.35, 1.35, vr);
	c *= 1.0 + uVignette * 0.75 * vmask;
	c = clamp(c, 0.0, 1.0);

	if (uBloom + uHal > 0.0) {
		vec3 near = textureLod(uGlow, suv, 0.0).rgb;
		vec3 far = textureLod(uGlow, suv, 2.0).rgb;
		float h = dot(near * 0.6 + far * 0.4, LUMA);
		vec3 add = (near * 0.5 + far * 1.1) * uBloom + vec3(1.0, 0.24, 0.06) * h * uHal * 2.0;
		c = lightLayer(c, add);
	}

	if (uLeak > 0.0) {
		float a = uLeakPos * 6.2832;
		vec2 at = vec2(cos(a), sin(a)) * vec2(aspect, 1.0) * 1.15;
		vec2 pq = fq * vec2(aspect, 1.0);
		float d = length(pq - at) / max(aspect, 1.0);
		float m = exp(-d * d * 3.2);
		vec3 tone = mix(vec3(1.0, 0.82, 0.45), vec3(1.0, 0.3, 0.12), smoothstep(0.1, 0.9, d));
		vec3 add = tone * m * uLeak * 1.8;
		c = lightLayer(c, add);
	}

	vec3 g = vec3(0.0);
	if (uAmount > 0.0) {
		vec2 p = gl_FragCoord.xy + 1024.0;
		float cell = uSize * 2.0;
		float r = uRough;
		const mat2 ROT = mat2(0.7986, 0.6018, -0.6018, 0.7986);
		vec4 n = (gnoise(p / cell, 0u) + gnoise(ROT * p / cell + 5.1, 3u)) * 0.7071;
		if (r > 0.0) {
			n += (r * 0.8) * gnoise(p / (cell * 2.4) + 17.3, 1u);
			n += (r * 0.3) * gnoise(p / (cell * 0.5) + 41.7, 2u);
		}
		n /= sqrt(1.0 + r * r * 0.73);
		if (uSoft > 0.0) {
			vec4 soft = gnoise(p / (cell * 1.9) + 63.1, 4u);
			n = mix(n, soft, uSoft) / sqrt((1.0 - uSoft) * (1.0 - uSoft) + uSoft * uSoft);
		}

		float k = uColor;
		g = mix(vec3(n.w), n.xyz, k) / sqrt((1.0 - k) * (1.0 - k) + k * k);
		vec3 tint = uGrainTint / max(dot(uGrainTint, LUMA), 0.05);
		g *= mix(vec3(1.0), min(tint, vec3(3.0)), uGrainTintAmt);
	}

	L = dot(c, LUMA);
	float w = dot(uResp, vec3((1.0 - L) * (1.0 - L), 2.0 * L * (1.0 - L), L * L));
	if (uBlank > 0.5) {
		vec3 e = g * (uAmount * 0.128 * dot(uResp, vec3(0.25, 0.5, 0.25)));
		float a = clamp(max(abs(e.r), max(abs(e.g), abs(e.b))) * 2.0, 0.0, 1.0) * uOpacity;
		vec3 top = a > 0.0 ? clamp(0.5 + e / max(a / uOpacity, 1e-5), 0.0, 1.0) : vec3(0.5);
		float oa = a + src.a * (1.0 - a);
		vec3 rgb = oa > 0.0 ? (top * a + src.rgb * src.a * (1.0 - a)) / oa : vec3(0.5);
		outColor = vec4(rgb, oa);
		return;
	}
	c = clamp(c + g * (uAmount * 0.128 * w), 0.0, 1.0);
	int bm = int(uMode + 0.5);
	vec3 base = src.rgb;
	vec3 res = bm == 0 ? c : blendMode(base, c, bm);
	outColor = vec4(clamp(mix(base, res, uOpacity), 0.0, 1.0), src.a);
}`;

export const DISPLAY_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uTex;
uniform vec2  uOrigin;
uniform vec2  uViewSize;
uniform vec2  uOffset;
uniform float uZoom;
uniform vec2  uImgSize;
uniform vec4  uBg;
uniform float uClip;
uniform float uMono;
uniform vec4  uCrop;
uniform sampler2D uOrig;
uniform float uBand;
uniform float uBandHue;
uniform float uBandWidth;
uniform float uNeutral;
uniform float uSplit;
uniform vec2  uRound;

out vec4 outColor;

float bandWeight(vec3 s) {
	float mx = max(s.r, max(s.g, s.b));
	float mn = min(s.r, min(s.g, s.b));
	float d = mx - mn;
	if (d < 1e-4) return 0.0;
	float h;
	if (mx == s.r) h = mod((s.g - s.b) / d, 6.0);
	else if (mx == s.g) h = (s.b - s.r) / d + 2.0;
	else h = (s.r - s.g) / d + 4.0;
	float dist = abs(h * 60.0 - uBandHue);
	dist = min(dist, 360.0 - dist);
	float w = max(0.0, 1.0 - dist / uBandWidth);
	w = w * w * (3.0 - 2.0 * w);
	return w * smoothstep(0.0, 0.25, d / max(mx, 1e-4));
}

void main() {
	vec2 local = gl_FragCoord.xy - uOrigin;
	local.y = uViewSize.y - local.y;
	float rad = local.y < uViewSize.y * 0.5 ? uRound.x : uRound.y;
	if (rad > 0.0) {
		vec2 q = abs(local - uViewSize * 0.5) - (uViewSize * 0.5 - vec2(rad));
		if (q.x > 0.0 && q.y > 0.0) {
			vec2 m = q / rad;
			if (pow(m.x, 4.0) + pow(m.y, 4.0) > 1.0) discard;
		}
	}
	vec2 img = (local + uOffset) / uZoom;
	if (img.x < uCrop.x || img.y < uCrop.y || img.x >= uCrop.z || img.y >= uCrop.w) {
		outColor = uBg;
		return;
	}
	vec4 t = texture(uTex, img / uImgSize);
	if (uSplit >= 0.0 && img.x < uSplit * uImgSize.x) t = texture(uOrig, img / uImgSize);
	vec3 c = t.rgb;
	if (uMono > 0.5) c = vec3(dot(c, vec3(0.2126, 0.7152, 0.0722)));
	if (uClip > 0.5) {
		if (max(c.r, max(c.g, c.b)) >= 0.996) c = vec3(1.0, 0.16, 0.12);
		else if (min(c.r, min(c.g, c.b)) <= 0.004) c = vec3(0.1, 0.35, 1.0);
	}
	if (uBand > 0.5) {
		float w = bandWeight(texture(uOrig, img / uImgSize).rgb);
		vec3 dim = vec3(dot(c, vec3(0.2126, 0.7152, 0.0722)) * 0.45);
		c = mix(dim, c, w);
	}
	vec2 cell = floor(local / 8.0);
	vec3 board = uNeutral > 0.5 ? vec3(0.5) : mod(cell.x + cell.y, 2.0) < 1.0 ? vec3(0.17) : vec3(0.23);
	outColor = vec4(mix(board, c, t.a), 1.0);
}`;


export const GLOW_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uSrc;
uniform float uLod;
uniform float uExposure;
uniform float uThr;
uniform vec2 uOut;

out vec4 outColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }

void main() {
	vec2 uv = gl_FragCoord.xy / uOut;
	vec3 s = textureLod(uSrc, uv, uLod).rgb;
	vec3 lin = toLinear(s) * exp2(uExposure);
	float L = pow(max(dot(lin, LUMA), 0.0), 1.0 / 2.2);
	float w = smoothstep(uThr, uThr + 0.22, L);
	outColor = vec4(lin * w, 1.0);
}`;

export const BLUR_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uTex;
uniform vec2 uStep;

out vec4 outColor;

void main() {
	vec2 size = vec2(textureSize(uTex, 0));
	vec2 uv = gl_FragCoord.xy / size;
	vec4 acc = vec4(0.0);
	float total = 0.0;
	for (int i = -9; i <= 9; i++) {
		float x = float(i);
		float w = exp(-x * x / 24.0);
		acc += texture(uTex, uv + uStep * x / size) * w;
		total += w;
	}
	outColor = acc / total;
}`;

export const GLASS_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uTex;
uniform vec2 uCanvas;
uniform vec4 uRect;
uniform float uRadius;
uniform float uAlpha;

out vec4 outColor;

void main() {
	vec2 p = gl_FragCoord.xy;
	vec2 half_ = uRect.zw * 0.5;
	vec2 q = abs(p - (uRect.xy + half_)) - (half_ - vec2(uRadius));
	vec2 m = max(q, 0.0) / max(uRadius, 0.001);
	float corner = pow(pow(m.x, 4.0) + pow(m.y, 4.0), 0.25);
	if (q.x > 0.0 && q.y > 0.0 ? corner > 1.0 : max(q.x, q.y) > uRadius) discard;
	outColor = vec4(texture(uTex, p / uCanvas).rgb, uAlpha);
}`;
