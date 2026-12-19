import * as THREE from 'three';
import { G } from '../core/globals.js';
import { rawMat, FullscreenPass, makeRT, disposeRT } from '../core/gfx.js';

// ---------------- 3D 云噪声（GPU 逐层烘焙） ----------------
const NOISE3D_FRAG = /* glsl */`
in vec2 vUv;
out vec4 fragColor;
uniform float uZ;
uniform float uRes;
float h3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn3(vec3 x, float per) {
  vec3 i = floor(x), f = fract(x);
  vec3 u = f * f * (3.0 - 2.0 * f);
  vec3 i0 = mod(i, per), i1 = mod(i + 1.0, per);
  float a = h3(vec3(i0.x, i0.y, i0.z)), b = h3(vec3(i1.x, i0.y, i0.z));
  float c = h3(vec3(i0.x, i1.y, i0.z)), d = h3(vec3(i1.x, i1.y, i0.z));
  float e = h3(vec3(i0.x, i0.y, i1.z)), g = h3(vec3(i1.x, i0.y, i1.z));
  float k = h3(vec3(i0.x, i1.y, i1.z)), l = h3(vec3(i1.x, i1.y, i1.z));
  return mix(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), mix(mix(e, g, u.x), mix(k, l, u.x), u.y), u.z);
}
float fbm3(vec3 p, float per, int oct) {
  float s = 0.0, a = 0.5, n = 0.0;
  float pr = per;
  for (int i = 0; i < 5; i++) {
    if (i >= oct) break;
    s += a * vn3(p * pr, pr); n += a; pr *= 2.0; a *= 0.5;
  }
  return s / n;
}
float worley3(vec3 p, float per, float seed) {
  vec3 x = p * per;
  vec3 i = floor(x), f = fract(x);
  float md = 9.0;
  for (int dx = -1; dx <= 1; dx++) for (int dy = -1; dy <= 1; dy++) for (int dz = -1; dz <= 1; dz++) {
    vec3 g = vec3(float(dx), float(dy), float(dz));
    vec3 c = mod(i + g, per);
    vec3 o = vec3(h3(c + seed), h3(c + seed + 7.7), h3(c + seed + 19.3));
    vec3 d = g + o - f;
    md = min(md, dot(d, d));
  }
  return sqrt(md);
}
void main() {
  vec3 p = vec3(vUv, (uZ + 0.5) / uRes);
  float perlin = fbm3(p, 4.0, 5);
  float wLow = 1.0 - worley3(p, 4.0, 3.0);
  float wMid = 1.0 - worley3(p, 8.0, 5.0);
  float wHi = 1.0 - worley3(p, 16.0, 9.0);
  float wFbm = wMid * 0.62 + wHi * 0.38;
  float r = clamp(mix(perlin, wFbm, 0.42) * 1.35 - 0.10, 0.0, 1.0);
  float g = clamp(wFbm * 1.3, 0.0, 1.0);
  float b = clamp(fbm3(p, 6.0, 4) * 1.25 - 0.08, 0.0, 1.0);
  float a = clamp((1.0 - worley3(p, 24.0, 13.0)) * 1.25 - 0.10, 0.0, 1.0);
  fragColor = vec4(r, g, b, a);
}
`;

// ---------------- 体积云光线步进 ----------------
const CLOUD_FRAG = /* glsl */`
in vec2 vUv;
out vec4 fragColor;
uniform sampler3D uNoise3D;
uniform sampler2D uWeather;
uniform vec3 uCamPos;
uniform vec3 uCamF;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform float uTanHalfFov;
uniform float uAspect;
uniform float uTime;
uniform vec3 uCloudSun;
uniform vec3 uCloudAmbient;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyZenith;
uniform vec3 uFogColor;
uniform vec3 uSunDir;
uniform vec4 uCloudParams;
uniform float uCloudCover;
uniform vec2 uCloudOffset;

float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

const int STEPS = 52;

float cloudDensity(vec3 p, out float hfrac) {
  float base = uCloudParams.x, top = uCloudParams.y;
  float h = (p.y - base) / (top - base);
  hfrac = h;
  if (h < 0.0 || h > 1.0) return 0.0;
  vec3 q = vec3(p.x, p.y * 1.55, p.z) + vec3(uCloudOffset.x, 0.0, uCloudOffset.y);
  float wv = texture(uWeather, p.xz * 0.000028 + vec2(0.31, 0.17)).r;
  float cover = clamp(uCloudCover * (0.25 + 1.50 * wv), 0.0, 1.0);
  float n1 = texture(uNoise3D, q * 0.000125).r;
  float n2 = texture(uNoise3D, q * 0.00034 + vec3(0.31, 0.17, 0.53)).g;
  float shape = n1 * 0.72 + n2 * 0.28;
  float hf = smoothstep(0.0, 0.08, h) * (1.0 - smoothstep(0.26, 0.95, h));
  float thr = mix(0.95, 0.18, cover);
  float d = shape * hf - thr;
  if (d <= 0.0) return 0.0;
  float det = texture(uNoise3D, q * 0.00072 + vec3(0.13, 0.71, 0.29)).a;
  d = d * 3.0 - (1.0 - det) * 0.32 * (0.2 + 0.8 * h);
  return clamp(d, 0.0, 1.0);
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 rd = normalize(uCamF + uCamR * ndc.x * uTanHalfFov * uAspect + uCamU * ndc.y * uTanHalfFov);
  float base = uCloudParams.x, top = uCloudParams.y;
  float rdy = rd.y;
  if (abs(rdy) < 1e-4) rdy = rdy >= 0.0 ? 1e-4 : -1e-4;
  float ta = (base - uCamPos.y) / rdy;
  float tb = (top - uCamPos.y) / rdy;
  float t0 = max(min(ta, tb), 0.0);
  float t1 = min(max(ta, tb), 14000.0);
  if (t1 <= t0) { fragColor = vec4(0.0); return; }
  float stepLen = (t1 - t0) / float(STEPS);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float t = t0 + stepLen * jitter;
  vec3 L = normalize(uSunDir);
  float mu = dot(rd, L);
  float g = 0.74;
  float hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5);
  float phase = clamp(0.22 + 0.32 * hg, 0.18, 1.7);
  float fwd = max(mu, 0.0);
  vec3 acc = vec3(0.0);
  float trans = 1.0;
  float sig = 0.026 * uCloudParams.z;
  float lastT = t0;
  for (int i = 0; i < STEPS; i++) {
    if (trans < 0.015 || t > t1) break;
    vec3 p = uCamPos + rd * t;
    float hf;
    float dens = cloudDensity(p, hf);
    if (dens > 0.002) {
      float od = 0.0;
      float hf2;
      od += cloudDensity(p + L * 45.0, hf2) * 45.0;
      od += cloudDensity(p + L * 140.0, hf2) * 95.0;
      od += cloudDensity(p + L * 320.0, hf2) * 180.0;
      od += cloudDensity(p + L * 650.0, hf2) * 330.0;
      od *= sig;
      float lt = exp(-od) * 0.68 + exp(-od * 0.22) * 0.32;
      float powder = 1.0 - 0.55 * exp(-dens * 6.0);
      // 银边：朝向太阳的稀薄边缘透过更多暖光
      float silver = (1.0 - exp(-od * 3.0)) * fwd * fwd * 0.55;
      vec3 sunL = uCloudSun * (phase + silver) * lt * powder;
      vec3 amb = uCloudAmbient * (0.62 + 0.38 * hf);
      amb = mix(amb, uSkyZenith * 0.55 + uSkyHorizon * 0.25, exp(-hf * 3.2) * 0.35);
      float ext = dens * stepLen * sig;
      float a = 1.0 - exp(-ext);
      acc += trans * a * (sunL + amb);
      trans *= 1.0 - a;
      lastT = t;
    }
    t += stepLen;
  }
  float alpha = 1.0 - trans;
  if (alpha < 0.001) { fragColor = vec4(0.0); return; }
  float haze = 1.0 - exp(-max(lastT - 1800.0, 0.0) * 0.00005);
  vec3 horizonCol = mix(uFogColor, uSkyHorizon, 0.38);
  acc = mix(acc, horizonCol * alpha, haze * 0.6);
  float horizFade = smoothstep(0.0, 0.035, rdy);
  fragColor = vec4(acc * horizFade, alpha * horizFade);
}
`;

function makeTileFbm(size, base, oct, seed) {
  const vn = (x, y, p, s) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const h = (ax, ay) => {
      ax = ((ax % p) + p) % p; ay = ((ay % p) + p) % p;
      let n = Math.imul(ax, 374761393) + Math.imul(ay, 668265263) + Math.imul(s, 1442695041);
      n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16;
      return (n >>> 0) / 4294967295;
    };
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    let sum = 0, amp = 0.5, norm = 0, p = base;
    for (let o = 0; o < oct; o++) { sum += amp * vn(u * p, v * p, p, seed + o * 31); norm += amp; amp *= 0.5; p *= 2; }
    out[y * size + x] = sum / norm;
  }
  return out;
}

export class SkySystem {
  constructor(renderer) {
    this.renderer = renderer;
    // --- 3D 噪声 ---
    const RES3 = 64;
    this.noiseRT = new THREE.WebGL3DRenderTarget(RES3, RES3, RES3, {
      type: THREE.UnsignedByteType, format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
      depthBuffer: false, generateMipmaps: false,
    });
    this.noiseRT.texture.wrapR = THREE.RepeatWrapping;
    const nMat = rawMat(NOISE3D_FRAG, { uZ: { value: 0 }, uRes: { value: RES3 } });
    const nPass = new FullscreenPass(nMat);
    for (let z = 0; z < RES3; z++) {
      nMat.uniforms.uZ.value = z;
      nPass.render(renderer, this.noiseRT, z);
    }
    nMat.dispose();

    // --- 天气（覆盖率）贴图 ---
    const WS = 128;
    const wData = new Uint8Array(WS * WS * 4);
    const fr = makeTileFbm(WS, 3, 4, 11);
    const fg = makeTileFbm(WS, 4, 4, 53);
    for (let i = 0; i < WS * WS; i++) {
      wData[i * 4] = Math.round(Math.min(1, Math.max(0, fr[i] * 1.35 - 0.17)) * 255);
      wData[i * 4 + 1] = Math.round(fg[i] * 255);
      wData[i * 4 + 2] = 0;
      wData[i * 4 + 3] = 255;
    }
    this.weatherTex = new THREE.DataTexture(wData, WS, WS, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.weatherTex.wrapS = this.weatherTex.wrapT = THREE.RepeatWrapping;
    this.weatherTex.minFilter = this.weatherTex.magFilter = THREE.LinearFilter;
    this.weatherTex.needsUpdate = true;

    this.mat = rawMat(CLOUD_FRAG, {
      ...G,
      uCamPos: { value: new THREE.Vector3() },
      uCamF: { value: new THREE.Vector3() },
      uCamR: { value: new THREE.Vector3() },
      uCamU: { value: new THREE.Vector3() },
      uTanHalfFov: { value: 0.46 },
      uAspect: { value: 1 },
      uNoise3D: { value: this.noiseRT.texture },
      uWeather: { value: this.weatherTex },
    });
    this.pass = new FullscreenPass(this.mat);
    this.blackTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.blackTex.needsUpdate = true;
    this.off = false;
    this.mainRT = null;
    this.reflRT = null;
  }

  get cloudTex() { return this.off ? this.blackTex : this.mainRT.texture; }

  setSize(w, h) {
    disposeRT(this.mainRT);
    disposeRT(this.reflRT);
    const cs = this.cloudScale || 0.5;
    this.mainRT = makeRT(Math.max(2, Math.floor(w * cs)), Math.max(2, Math.floor(h * cs)), { type: THREE.HalfFloatType });
    this.reflRT = makeRT(Math.max(32, w >> 2), Math.max(18, h >> 2), { type: THREE.HalfFloatType });
  }

  renderCamera(renderer, camera, target) {
    const u = this.mat.uniforms;
    const m = camera.matrixWorld.elements;
    u.uCamR.value.set(m[0], m[1], m[2]).normalize();
    u.uCamU.value.set(m[4], m[5], m[6]).normalize();
    u.uCamF.value.set(-m[8], -m[9], -m[10]).normalize();
    u.uCamPos.value.copy(camera.position);
    u.uTanHalfFov.value = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    u.uAspect.value = camera.aspect;
    this.pass.render(renderer, target);
  }
}
