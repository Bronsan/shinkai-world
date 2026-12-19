import * as THREE from 'three';
import { G } from './globals.js';
import { NOISE, SKY_COMMON } from './glsl.js';
import { rawMat, FullscreenPass, makeRT, disposeRT } from './gfx.js';

// ---------------- 合成：场景 + 天空 + 体积云 ----------------
const COMBINE_FRAG = /* glsl */`
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSceneColor;
uniform sampler2D uSceneDepth;
uniform sampler2D uCloudTex;
uniform vec2 uCloudTexel;
uniform vec3 uCamPos;
uniform vec4 uCloudParams;
uniform vec3 uCamF;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform float uTanHalfFov;
uniform float uAspect;
uniform float uNear;
uniform float uFar;
uniform float uDebug;
${NOISE}
${SKY_COMMON}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 rd = normalize(uCamF + uCamR * ndc.x * uTanHalfFov * uAspect + uCamU * ndc.y * uTanHalfFov);
  float d = texture(uSceneDepth, vUv).r;
  if (uDebug > 0.5) {
    if (uDebug < 1.5) { fragColor = vec4(vec3(d), 1.0); return; }
    if (uDebug < 2.5) { fragColor = vec4(pow(vec3(d), vec3(0.15)), 1.0); return; }
    if (uDebug < 3.5) { fragColor = vec4(texture(uSceneColor, vUv).rgb, 1.0); return; }
    if (uDebug < 4.5) { fragColor = vec4(d < 1e-7 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), 1.0); return; }
    if (uDebug < 5.5) { fragColor = vec4(texture(uCloudTex, vUv).rgb, 1.0); return; }
  }
  vec4 cl = texture(uCloudTex, vUv) * 0.36 + (texture(uCloudTex, vUv + uCloudTexel * vec2(1.0, 0.5)) + texture(uCloudTex, vUv + uCloudTexel * vec2(-0.5, 1.0))
         + texture(uCloudTex, vUv + uCloudTexel * vec2(-1.0, -0.5)) + texture(uCloudTex, vUv + uCloudTexel * vec2(0.5, -1.0))) * 0.16;
  vec3 col;
  if (d < 1e-6) {
    vec3 sky = skyBase(rd) + starsAndMoon(rd) * uStarAmount;
    col = cl.rgb + (1.0 - cl.a) * sky;
  } else {
    col = texture(uSceneColor, vUv).rgb;
    float L = uFar * uNear / (uNear + d * (uFar - uNear));
    float cosA = max(dot(rd, uCamF), 0.05);
    float distRay = L / cosA;
    float tBase = rd.y > 0.001 ? (uCloudParams.x - uCamPos.y) / rd.y : 0.0;
    if (cl.a > 0.003 && (rd.y <= 0.001 || tBase < distRay)) {
      col = cl.rgb + (1.0 - cl.a) * col;
    }
  }
  fragColor = vec4(col, 1.0);
}
`;

const COPY_FRAG = /* glsl */`
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
void main() { fragColor = texture(uTex, vUv); }
`;

const BRIGHT_FRAG = /* glsl */`
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uThreshold;
uniform float uKnee;
void main() {
  vec3 c = texture(uTex, vUv + vec2(-uTexel.x, -uTexel.y)).rgb + texture(uTex, vUv + vec2(uTexel.x, -uTexel.y)).rgb
         + texture(uTex, vUv + vec2(-uTexel.x, uTexel.y)).rgb + texture(uTex, vUv + vec2(uTexel.x, uTexel.y)).rgb;
  c = min(c * 0.25, vec3(60.0));
  float br = max(c.r, max(c.g, c.b));
  float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = soft * soft / (4.0 * uKnee + 1e-4);
  float contrib = max(soft, br - uThreshold) / max(br, 1e-4);
  fragColor = vec4(c * max(contrib, 0.0), 1.0);
}
`;

const DOWN_FRAG = /* glsl */`
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uTexel;
void main() {
  vec3 c = texture(uTex, vUv + vec2(-uTexel.x, -uTexel.y)).rgb + texture(uTex, vUv + vec2(uTexel.x, -uTexel.y)).rgb
         + texture(uTex, vUv + vec2(-uTexel.x, uTexel.y)).rgb + texture(uTex, vUv + vec2(uTexel.x, uTexel.y)).rgb;
  fragColor = vec4(c * 0.25, 1.0);
}
`;

const UP_FRAG = /* glsl */`
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform sampler2D uAdd;
uniform vec2 uTexel;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 4.0;
  c += (texture(uTex, vUv + vec2(uTexel.x, 0.0)).rgb + texture(uTex, vUv - vec2(uTexel.x, 0.0)).rgb
      + texture(uTex, vUv + vec2(0.0, uTexel.y)).rgb + texture(uTex, vUv - vec2(0.0, uTexel.y)).rgb) * 2.0;
  c += texture(uTex, vUv + uTexel).rgb + texture(uTex, vUv - uTexel).rgb
     + texture(uTex, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture(uTex, vUv + vec2(-uTexel.x, uTexel.y)).rgb;
  c = c / 16.0;
  fragColor = vec4(c + texture(uAdd, vUv).rgb, 1.0);
}
`;

// ---------------- 体积光（ god rays ） ----------------
const SHAFT_FRAG = /* glsl */`
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uDepth;
uniform vec2 uSunUv;
uniform float uSunOn;
uniform vec3 uCamF;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform float uTanHalfFov;
uniform float uAspect;
uniform vec3 uShaftColor;
uniform vec3 uSunDir;
uniform float uTime;
${NOISE}
const int SH_STEPS = 28;

void main() {
  vec2 uv = vUv;
  vec2 delta = (uSunUv - uv) * 0.92 / float(SH_STEPS);
  float jitter = hash12(gl_FragCoord.xy + fract(uTime) * 17.0);
  vec2 p = uv + delta * jitter;
  vec3 acc = vec3(0.0);
  float decay = 1.0;
  float wsum = 0.0;
  for (int i = 0; i < SH_STEPS; i++) {
    vec2 q = p + delta * float(i);
    float inb = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
    vec2 qc = clamp(q, vec2(0.002), vec2(0.998));
    float d = texture(uDepth, qc).r;
    float skyMask = step(d, 1e-7);
    vec2 ndc = qc * 2.0 - 1.0;
    vec3 rd = normalize(uCamF + uCamR * ndc.x * uTanHalfFov * uAspect + uCamU * ndc.y * uTanHalfFov);
    float mu = max(dot(rd, uSunDir), 0.0);
    float src = skyMask * inb * (pow(mu, 5.0) * 0.7 + pow(mu, 22.0) * 1.5);
    acc += src * decay;
    wsum += decay;
    decay *= 0.955;
  }
  acc *= float(SH_STEPS) / max(wsum, 1e-4);
  fragColor = vec4(uShaftColor * acc * uSunOn * 0.03, 1.0);
}
`;

// ---------------- 最终合成：泛光 + 光晕 + 镜头耀斑 + 色调映射 ----------------
const FINAL_FRAG = /* glsl */`
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uHdr;
uniform sampler2D uBloom;
uniform sampler2D uShafts;
uniform sampler2D uDepth;
uniform float uExposure;
uniform float uSaturation;
uniform float uContrast;
uniform float uVignette;
uniform float uGrain;
uniform float uTime;
uniform float uBloomStrength;
uniform float uFlareStrength;
uniform float uShaftStrength;
uniform vec2 uResolution;
uniform vec2 uSunUv;
uniform float uSunVis;
uniform float uAspect;
uniform float uRain;
${NOISE}

float rainStreaks(vec2 uv, float t) {
  float acc = 0.0;
  vec2 q0 = vec2(uv.x * uAspect, uv.y);
  q0.x += q0.y * 0.18;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float sc = 1.0 + fi * 0.62;
    float cols = 40.0 * sc;
    float cx = q0.x * cols;
    float id = floor(cx);
    float fx = fract(cx);
    float r1 = hash12(vec2(id, fi * 7.1 + 1.3));
    float r2 = hash12(vec2(id, fi * 3.3 + 5.9));
    float r3 = hash12(vec2(id, fi * 11.7 + 2.1));
    float speed = (1.5 + r1 * 1.1) * sc;
    float fy = fract(q0.y * (0.85 + r2 * 0.3) - t * speed * 0.5 + r2 * 13.0);
    float seg = smoothstep(0.0, 0.045, fy) * (1.0 - smoothstep(0.045, 0.115, fy));
    float line = 1.0 - smoothstep(0.0, 0.06 + 0.05 * fi, abs(fx - (0.22 + 0.56 * r3)));
    acc += seg * line * step(0.28, r2) * (0.4 + 0.6 * r1) * (1.0 - fi * 0.22);
  }
  return acc;
}

vec3 shoulder(vec3 x) {
  const float k = 0.72;
  vec3 over = max(x - k, 0.0);
  return min(x, vec3(k)) + (1.0 - k) * over / (over + (1.0 - k));
}
vec3 tonemap(vec3 c) {
  vec3 pc = shoulder(c);
  float L = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-5);
  float Lt = shoulder(vec3(L)).x;
  vec3 hc = c * (Lt / L);
  return mix(hc, pc, 0.45);
}
vec3 lin2srgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
float disc(vec2 uv, vec2 c, float r, float soft) {
  float d = length((uv - c) * vec2(uAspect, 1.0));
  return smoothstep(r, r * (1.0 - soft), d);
}
float ring(vec2 uv, vec2 c, float r, float w) {
  float d = length((uv - c) * vec2(uAspect, 1.0));
  return smoothstep(w, 0.0, abs(d - r));
}
vec3 lensFlare(vec2 uv) {
  vec3 f = vec3(0.0);
  vec2 sp = uSunUv;
  vec2 d = (uv - sp) * vec2(uAspect, 1.0);
  float r = length(d);
  f += vec3(1.0, 0.86, 0.68) * (exp(-r * 6.5) * 0.20 + exp(-r * 19.0) * 0.5);
  f += vec3(0.42, 0.62, 1.0) * exp(-abs(d.y) * 170.0) * exp(-abs(d.x) * 4.2) * 0.5;
  float ang = atan(d.y, d.x);
  float spikes = pow(abs(cos(ang * 3.0 + 0.4)), 60.0) + pow(abs(cos(ang * 4.0 - 0.9)), 90.0) * 0.6;
  f += vec3(1.0, 0.94, 0.85) * spikes * exp(-r * 9.0) * 0.45;
  vec2 axis = vec2(0.5) - sp;
  vec2 g;
  g = sp + axis * 0.42; f += vec3(0.30, 0.72, 1.0) * disc(uv, g, 0.030, 0.5) * 0.075;
  g = sp + axis * 0.85; f += vec3(0.95, 0.62, 0.35) * (ring(uv, g, 0.055, 0.010) * 0.07 + disc(uv, g, 0.045, 0.8) * 0.025);
  g = sp + axis * 1.22; f += vec3(0.62, 0.42, 1.0) * (disc(uv, g, 0.085, 0.75) * 0.045 + ring(uv, g, 0.085, 0.012) * 0.05);
  g = sp + axis * 1.72; f += vec3(0.35, 1.0, 0.72) * disc(uv, g, 0.035, 0.4) * 0.06;
  g = sp - axis * 0.28; f += vec3(1.0, 0.75, 0.45) * disc(uv, g, 0.085, 0.9) * 0.04;
  f += vec3(0.5, 0.75, 1.0) * ring(uv, sp + axis * 0.5, 0.22, 0.012) * 0.035;
  return f * uFlareStrength;
}
float flareVis() {
  float v = 0.0;
  vec2 px = 1.0 / uResolution;
  for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) {
    float d = texture(uDepth, clamp(uSunUv + vec2(float(i), float(j)) * px * 9.0, 0.0, 1.0)).r;
    v += d < 1e-7 ? 1.0 : 0.0;
  }
  return v / 25.0;
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 c = texture(uHdr, vUv).rgb;
  c += texture(uBloom, vUv).rgb * uBloomStrength;
  c += texture(uShafts, vUv).rgb * uShaftStrength;
  if (uSunVis > 0.001) {
    float fv = flareVis() * uSunVis;
    c += lensFlare(vUv) * fv;
  }
  c *= uExposure;
  c = tonemap(c);
  float L = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(L), c, uSaturation);
  c = clamp(c, 0.0, 1.0);
  vec3 sc = c * c * (3.0 - 2.0 * c);
  c = mix(c, sc, uContrast);
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c += vec3(-0.010, 0.006, 0.030) * (1.0 - smoothstep(0.0, 0.45, lum));
  c += vec3(0.022, 0.008, -0.016) * smoothstep(0.55, 1.0, lum);
  float vig = 1.0 - uVignette * pow(clamp(length(ndc * vec2(0.92, 1.0)), 0.0, 1.5), 2.6);
  c *= vig;
  c = clamp(c, 0.0, 1.0);
  vec3 s = lin2srgb(c);
  s += (hash12(gl_FragCoord.xy + fract(uTime) * 37.0) - 0.5) * uGrain;
  if (uRain > 0.01) {
    s += vec3(0.74, 0.82, 0.93) * rainStreaks(vUv, uTime) * uRain * 0.18;
  }
  fragColor = vec4(s, 1.0);
}
`;

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3();
const _v6 = new THREE.Vector2();

function setBasis(u, camera, tanH) {
  const m = camera.matrixWorld.elements;
  u.uCamR.value.set(m[0], m[1], m[2]).normalize();
  u.uCamU.value.set(m[4], m[5], m[6]).normalize();
  u.uCamF.value.set(-m[8], -m[9], -m[10]).normalize();
  u.uTanHalfFov.value = tanH;
  u.uAspect.value = camera.aspect;
}

const BLOOM_LEVELS = 5;

export class PostPipeline {
  constructor(renderer) {
    this.renderer = renderer;
    this.debug = 0;
    this.width = 0; this.height = 0;

    this.combineMat = rawMat(COMBINE_FRAG, {
      ...G,
      uSceneColor: { value: null }, uSceneDepth: { value: null }, uCloudTex: { value: null },
      uCamF: { value: new THREE.Vector3() }, uCamR: { value: new THREE.Vector3() }, uCamU: { value: new THREE.Vector3() },
      uTanHalfFov: { value: 0.46 }, uAspect: { value: 1 }, uNear: { value: 0.3 }, uFar: { value: 20000 },
      uDebug: { value: 0 }, uCloudTexel: { value: new THREE.Vector2(1 / 640, 1 / 360) },
    });
    this.combinePass = new FullscreenPass(this.combineMat);

    this.copyMat = rawMat(COPY_FRAG, { uTex: { value: null } });
    this.copyPass = new FullscreenPass(this.copyMat);

    this.brightMat = rawMat(BRIGHT_FRAG, { uTex: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1.05 }, uKnee: { value: 0.55 } });
    this.brightPass = new FullscreenPass(this.brightMat);

    this.downMat = rawMat(DOWN_FRAG, { uTex: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.downPass = new FullscreenPass(this.downMat);

    this.upMat = rawMat(UP_FRAG, { uTex: { value: null }, uAdd: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.upPass = new FullscreenPass(this.upMat);

    this.shaftMat = rawMat(SHAFT_FRAG, {
      ...G,
      uDepth: { value: null }, uSunUv: { value: new THREE.Vector2(0.5, 0.5) }, uSunOn: { value: 0 },
      uCamF: { value: new THREE.Vector3() }, uCamR: { value: new THREE.Vector3() }, uCamU: { value: new THREE.Vector3() },
      uTanHalfFov: { value: 0.46 }, uAspect: { value: 1 },
      uShaftColor: { value: new THREE.Color() },
    });
    this.shaftPass = new FullscreenPass(this.shaftMat);

    this.finalMat = rawMat(FINAL_FRAG, {
      ...G,
      uHdr: { value: null }, uBloom: { value: null }, uShafts: { value: null }, uDepth: { value: null },
      uExposure: { value: 1 }, uSaturation: { value: 1.16 }, uContrast: { value: 0.2 },
      uVignette: { value: 0.22 }, uGrain: { value: 0.012 },
      uBloomStrength: { value: 0.42 }, uFlareStrength: { value: 1.0 }, uShaftStrength: { value: 1.0 },
      uSunUv: { value: new THREE.Vector2(0.5, 0.5) }, uSunVis: { value: 0 }, uAspect: { value: 1 },
      uRain: { value: 0 },
    });
    this.finalPass = new FullscreenPass(this.finalMat);

    this.hdrART = null; this.hdrBRT = null; this.shaftRT = null;
    this.bloomDown = []; this.bloomUp = [];
    this.sunOn = 0;
  }

  setSize(w, h) {
    this.width = w; this.height = h;
    disposeRT(this.hdrART); disposeRT(this.hdrBRT); disposeRT(this.shaftRT);
    for (let i = 0; i < BLOOM_LEVELS; i++) { disposeRT(this.bloomDown[i]); disposeRT(this.bloomUp[i]); }
    this.hdrART = makeRT(w, h, { type: THREE.HalfFloatType });
    this.hdrBRT = makeRT(w, h, { type: THREE.HalfFloatType });
    this.shaftRT = makeRT(Math.max(2, w >> 2), Math.max(2, h >> 2), { type: THREE.HalfFloatType });
    this.bloomDown = []; this.bloomUp = [];
    let cw = Math.max(2, w >> 1), ch = Math.max(2, h >> 1);
    for (let i = 0; i < BLOOM_LEVELS; i++) {
      this.bloomDown.push(makeRT(cw, ch, { type: THREE.HalfFloatType }));
      this.bloomUp.push(makeRT(cw, ch, { type: THREE.HalfFloatType }));
      cw = Math.max(2, cw >> 1); ch = Math.max(2, ch >> 1);
    }
  }

  render(renderer, camera, sceneRT, env, sky, water, scene) {
    const w = this.width, h = this.height;
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const m = camera.matrixWorld.elements;
    _v1.set(m[0], m[1], m[2]).normalize();
    _v2.set(m[4], m[5], m[6]).normalize();
    _v3.set(-m[8], -m[9], -m[10]).normalize();
    const camF = _v3, camR = _v1, camU = _v2;

    // 太阳屏幕坐标
    const sd = G.uSunDir.value;
    _v4.copy(camera.position).addScaledVector(sd, 10000);
    _v5.copy(_v4).project(camera);
    const sunUv = _v6.set(_v5.x * 0.5 + 0.5, _v5.y * 0.5 + 0.5);
    const inFront = camF.dot(sd) > 0.05;
    let on = 0;
    if (inFront) on = Math.max(0, 1 - Math.max(Math.abs(sunUv.x - 0.5), Math.abs(sunUv.y - 0.5)) / 0.95);
    this.sunOn = on * env.sunVis * Math.max(0, 1 - env.w.dark * 0.9);

    // 1) 合成场景 + 天空 + 云
    const cf = this.combineMat.uniforms;
    cf.uCamR.value.copy(camR); cf.uCamU.value.copy(camU); cf.uCamF.value.copy(camF);
    cf.uTanHalfFov.value = tanH; cf.uAspect.value = camera.aspect;
    cf.uNear.value = camera.near; cf.uFar.value = camera.far;
    cf.uSceneColor.value = sceneRT.texture; cf.uSceneDepth.value = sceneRT.depthTexture;
    cf.uCloudTex.value = sky.cloudTex;
    cf.uCloudTexel.value.set(1 / sky.mainRT.width, 1 / sky.mainRT.height);
    cf.uDebug.value = this.debug;
    this.combinePass.render(renderer, this.hdrART);

    // 2) 复制到 hdrB
    this.copyMat.uniforms.uTex.value = this.hdrART.texture;
    this.copyPass.render(renderer, this.hdrBRT);

    // 3) 水面（只渲染 layer 1）
    const wu = water.material.uniforms;
    wu.uHdrA.value = this.hdrART.texture;
    wu.uSceneDepth.value = sceneRT.depthTexture;
    wu.uReflTex.value = water.reflRT.texture;
    wu.uReflDepth.value = water.reflRT.depthTexture;
    wu.uCloudReflTex.value = sky.reflRT.texture;
    wu.uNear.value = camera.near; wu.uFar.value = camera.far;
    wu.uResolution.value.set(w, h);
    renderer.setRenderTarget(this.hdrBRT);
    camera.layers.set(1);
    renderer.render(scene, camera);
    camera.layers.set(0);

    // 4) 泛光
    if (!this.bloomOn) {
      this.finalMat.uniforms.uBloomStrength.value = 0;
    } else {
    this.finalMat.uniforms.uBloomStrength.value = 0.42;
    this.brightMat.uniforms.uTex.value = this.hdrBRT.texture;
    this.brightMat.uniforms.uTexel.value.set(1 / w, 1 / h);
    this.brightPass.render(renderer, this.bloomDown[0]);
    for (let i = 1; i < BLOOM_LEVELS; i++) {
      const src = this.bloomDown[i - 1];
      this.downMat.uniforms.uTex.value = src.texture;
      this.downMat.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      this.downPass.render(renderer, this.bloomDown[i]);
    }
    this.copyMat.uniforms.uTex.value = this.bloomDown[BLOOM_LEVELS - 1].texture;
    this.copyPass.render(renderer, this.bloomUp[BLOOM_LEVELS - 1]);
    for (let i = BLOOM_LEVELS - 2; i >= 0; i--) {
      const src = this.bloomUp[i + 1];
      this.upMat.uniforms.uTex.value = src.texture;
      this.upMat.uniforms.uAdd.value = this.bloomDown[i].texture;
      this.upMat.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      this.upPass.render(renderer, this.bloomUp[i]);
    }
    }

    // 5) 体积光
    const su = this.shaftMat.uniforms;
    su.uCamR.value.copy(camR); su.uCamU.value.copy(camU); su.uCamF.value.copy(camF);
    su.uTanHalfFov.value = tanH; su.uAspect.value = camera.aspect;
    su.uDepth.value = sceneRT.depthTexture;
    su.uSunUv.value.copy(sunUv);
    su.uShaftColor.value.copy(G.uSunGlowColor.value);
    su.uSunOn.value = this.sunOn;
    this.shaftPass.render(renderer, this.shaftRT);

    // 6) 最终输出
    const fu = this.finalMat.uniforms;
    fu.uHdr.value = this.hdrBRT.texture;
    fu.uBloom.value = this.bloomUp[0].texture;
    fu.uShafts.value = this.shaftRT.texture;
    fu.uDepth.value = sceneRT.depthTexture;
    fu.uSunUv.value.copy(sunUv);
    fu.uSunVis.value = this.sunOn;
    fu.uAspect.value = camera.aspect;
    fu.uExposure.value = env.exposure;
    fu.uRain.value = env.rain || 0;
    this.finalPass.render(renderer, null);
  }
}
