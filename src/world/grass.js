import * as THREE from 'three';
import { G } from '../core/globals.js';
import { FOG_COMMON } from '../core/glsl.js';
import { TERRAIN_COMMON } from './terrain.js';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 一簇草：几片宽叶（每片 5 顶点 3 三角）。color 属性携带 (高度比例, 随机相位, 花瓣标记)
function makeTuftGeometry(rnd, blades) {
  const pos = [], col = [], idx = [];
  for (let b = 0; b < blades; b++) {
    const ang = (b / blades) * Math.PI * 2 + rnd() * 0.9;
    const lean = 0.14 + rnd() * 0.3;
    const h = 0.32 + rnd() * 0.22;
    const w = 0.036 + rnd() * 0.02;
    const cx = Math.cos(ang), sz = Math.sin(ang);
    const px = -sz, pz = cx;
    const ox = cx * 0.06, oz = sz * 0.06;
    const m = 0.55;
    const br = rnd();
    const P = (side, t, ww, off) => {
      pos.push(ox + px * side * ww + cx * off, t * h, oz + pz * side * ww + sz * off);
      col.push(t, br, 0);
    };
    const k = pos.length / 3;
    P(-1, 0, w, 0); P(1, 0, w, 0);
    P(-1, m, w * 0.74, lean * m * m * h); P(1, m, w * 0.74, lean * m * m * h);
    P(0, 1, 0, lean * h);
    idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4);
  }
  return finish(pos, col, idx);
}

function makeFlowerGeometry() {
  const pos = [], col = [], idx = [];
  const P = (x, y, z, t, petal) => { pos.push(x, y, z); col.push(t, 0, petal); return pos.length / 3 - 1; };
  const y = 0.36;
  const a = P(-0.008, 0, 0, 0, 0), b = P(0.008, 0, 0, 0, 0), c = P(0.008, y, 0, 1, 0), d = P(-0.008, y, 0, 1, 0);
  idx.push(a, b, c, a, c, d);
  const n = 6;
  const ctr = P(0, y + 0.012, 0, 1, 1);
  const ring = [];
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2;
    ring.push(P(Math.cos(ang) * 0.07, y + (i % 2 ? 0.03 : 0.012), Math.sin(ang) * 0.07, 1, 1));
  }
  for (let i = 0; i < n; i++) idx.push(ctr, ring[(i + 1) % n], ring[i]);
  return finish(pos, col, idx);
}

function finish(pos, col, idx) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  return g;
}

// 抖动栅格采样：实例在方形区域里分布均匀
function addInstances(geo, n, rnd, tints) {
  const off = new Float32Array(n * 4);
  const g = Math.ceil(Math.sqrt(n));
  for (let i = 0; i < n; i++) {
    off[i * 4] = ((i % g) + rnd()) / g;
    off[i * 4 + 1] = (Math.floor(i / g) + rnd()) / g;
    off[i * 4 + 2] = rnd();
    off[i * 4 + 3] = rnd();
  }
  geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(off, 4));
  if (tints) {
    const tc = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const c = tints[Math.floor(rnd() * tints.length)];
      tc[i * 3] = c.r; tc[i * 3 + 1] = c.g; tc[i * 3 + 2] = c.b;
    }
    geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tc, 3));
  }
  geo.instanceCount = n;
}

const GRASS_VS = /* glsl */`
#include <common>
#include <shadowmap_pars_vertex>
attribute vec4 aOffset;
#ifdef FLOWER
attribute vec3 aTint;
#endif
uniform sampler2D uHeightTex;
uniform sampler2D uNormalTex;
uniform sampler2D uMaskTex;
uniform sampler2D uDetailTex;
uniform vec2 uCamXZ;
uniform float uPatch;
uniform float uInner;
uniform float uSize;
uniform float uTime;
uniform float uWind;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec3 vCol;
${TERRAIN_COMMON}

void main() {
  // 方形草场随相机环绕：实例在世界里位置固定，走出边界后折返到另一侧（边界处已淡出）
  vec2 root = mod(aOffset.xy * uPatch - uCamXZ, uPatch) - uPatch * 0.5 + uCamXZ;
  vec2 uv = (root + 4096.0) / 8192.0;
  float h = texture(uHeightTex, uv).r;
  vec4 masks = texture(uMaskTex, uv);
  vec2 slope = texture(uNormalTex, uv).rg;
  float R = uPatch * 0.5;
  float dist = length(root - uCamXZ);
  float fade = 1.0 - smoothstep(R * 0.74, R * 0.98, dist);
  if (uInner > 0.0) fade *= smoothstep(uInner * 0.82, uInner, dist);
  float sl = length(slope);
  float fieldM = smoothstep(0.02, 0.55, masks.b);
  float fl = masks.g * (1.0 - fieldM);
  #ifdef FLOWER
    float ok = step(0.5, h) * step(h, 520.0) * step(masks.a, 0.3) * step(masks.b, 0.35) * step(masks.r, 0.4) * step(sl, 0.6);
    ok *= step(aOffset.z, 0.04 + fl * 0.92);
  #else
    float ok = step(0.45, h) * step(h, 640.0) * step(masks.a, 0.3) * step(masks.b, 0.35) * step(sl, 0.85);
    ok *= 1.0 - step(aOffset.z, masks.r * 0.7);   // 林下只留三成
  #endif
  float grow = smoothstep(uInner, R, dist);
  float s = ok * fade * (0.72 + 0.56 * aOffset.z) * uSize * (1.0 + grow * 1.5);
  float ang = aOffset.w * 6.2832;
  float ca = cos(ang), sa = sin(ang);
  vec3 p = position;
  vec2 xz = vec2(ca * p.x - sa * p.z, sa * p.x + ca * p.z) * s;
  float t = color.x;
  // 风：大尺度阵风 + 小幅摆动
  float gust = texture(uDetailTex, root * 0.0032 + vec2(uTime * 0.032, uTime * 0.011)).r;
  float sway = sin(uTime * 1.7 + root.x * 0.23 + root.y * 0.19 + aOffset.w * 2.0) * 0.5
             + sin(uTime * 0.9 + root.x * 0.08 - root.y * 0.11) * 0.5;
  float bend = ((gust - 0.38) * 0.55 + sway * 0.07) * uWind * t * t * s;
  vec3 wp = vec3(root.x + xz.x + bend * 0.92, h + p.y * s - 0.03, root.y + xz.y + bend * 0.42);
  vWorldPos = wp;
  vNormalW = normalize(vec3(-slope.x, 1.0, -slope.y));
  float nBig = texture(uDetailTex, root * 0.00035).r;
  float nMid = texture(uDetailTex, root * 0.0017 + 0.21).r;
  vec3 base = grassAlbedo(root, h, masks, nBig, nMid, nMid);
  #ifdef FLOWER
    vCol = mix(vec3(0.10, 0.30, 0.12), aTint, color.z);
  #else
    vCol = base * mix(0.86, 1.14, t) * (0.93 + 0.14 * aOffset.w) + vec3(0.012, 0.024, 0.0) * t;
    vCol *= 1.0 + max(gust - 0.5, 0.0) * 0.4 * t;   // 风吹过时的亮带
  #endif
  vec4 worldPosition = vec4(wp, 1.0);
  vec4 mvPosition = viewMatrix * worldPosition;
  gl_Position = projectionMatrix * mvPosition;
  vec3 transformedNormal = normalize(mat3(viewMatrix) * vNormalW);
  #include <shadowmap_vertex>
}
`;

const GRASS_FS = /* glsl */`
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uMoonDir;
uniform vec3 uMoonColor;
uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;
uniform vec3 uCamPos;
${FOG_COMMON}
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec3 vCol;

void main() {
  vec3 N = normalize(vNormalW);
  vec3 L = normalize(uSunDir);
  float ndl = dot(N, L);
  float band = smoothstep(-0.08, 0.30, ndl);
  float diff = band * 0.75 + max(ndl, 0.0) * 0.25;
  float shadow = getShadowMask();
  vec3 direct = uSunColor * diff * shadow;
  vec3 amb = mix(uAmbientGround, uAmbientSky, N.y * 0.5 + 0.5);
  vec3 c = vCol * mix(vec3(0.84, 0.88, 1.06), vec3(1.0), band * shadow) * (direct + amb);
  c += vCol * uMoonColor * max(dot(N, uMoonDir), 0.0);
  gl_FragColor = vec4(applyFog(c, vWorldPos, uCamPos), 1.0);
}
`;

function makeRing(world, detailTex, { count, patch, inner, size, flower = false, seed }) {
  const rnd = mulberry32(seed);
  const geo = flower ? makeFlowerGeometry() : makeTuftGeometry(rnd, 3);
  const palette = flower ? [0xffffff, 0xfff0b8, 0xffd45e, 0xff9fc4, 0xd6a4ff, 0xa6c8ff, 0xffe6ee].map((h) => new THREE.Color(h)) : null;
  addInstances(geo, count, rnd, palette);
  const mat = new THREE.ShaderMaterial({
    lights: true,
    vertexColors: true,
    side: THREE.DoubleSide,
    defines: flower ? { FLOWER: 1 } : {},
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      ...G,
      uHeightTex: { value: world.heightTex },
      uNormalTex: { value: world.normalTex },
      uMaskTex: { value: world.maskTex },
      uDetailTex: { value: detailTex },
      uPatch: { value: patch },
      uInner: { value: inner },
      uSize: { value: size },
    },
    vertexShader: GRASS_VS,
    fragmentShader: GRASS_FS,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.userData.fullCount = count;
  return mesh;
}

export function buildGrass(world, detailTex) {
  const group = new THREE.Group();
  const rings = [
    makeRing(world, detailTex, { count: 46000, patch: 80, inner: 0, size: 1.0, seed: 1201 }),
    makeRing(world, detailTex, { count: 38000, patch: 260, inner: 36, size: 1.0, seed: 2202 }),
    makeRing(world, detailTex, { count: 12000, patch: 240, inner: 0, size: 1.5, flower: true, seed: 3303 }),
  ];
  for (const r of rings) group.add(r);
  return {
    group,
    // 画质档位：0.25–1 的实例密度
    setDensity(k) {
      for (const r of rings) r.geometry.instanceCount = Math.max(1, Math.floor(r.userData.fullCount * k));
    },
  };
}
