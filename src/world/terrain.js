import * as THREE from 'three';
import { G } from '../core/globals.js';
import { FOG_COMMON } from '../core/glsl.js';

// 地表与草叶共用的着色片段（草根颜色与地面一致，远近才不会有色差）
export const TERRAIN_COMMON = /* glsl */`
#define C(r,g,b) pow(vec3(r, g, b) / 255.0, vec3(2.2))

vec3 grassAlbedo(vec2 p, float h, vec4 masks, float nBig, float nMid, float nSml) {
  vec3 gLush = C(50.0, 128.0, 66.0);
  vec3 gSun  = C(104.0, 164.0, 74.0);
  vec3 gDry  = C(176.0, 178.0, 100.0);
  vec3 gDeep = C(34.0, 98.0, 76.0);
  float gmix = nMid * 0.45 + nSml * 0.35 + nBig * 0.2;
  vec3 col = mix(gLush, gSun, smoothstep(0.32, 0.72, gmix));
  // 大尺度色块：暖黄绿的向阳坡与偏深的阴湿草地
  float meadow = smoothstep(0.42, 0.78, nBig * 0.62 + nMid * 0.38);
  col = mix(col, C(124.0, 170.0, 80.0), meadow * 0.34);
  col = mix(col, gDry, smoothstep(0.64, 0.9, nBig * 0.55 + nSml * 0.45) * 0.22);
  col = mix(col, gDeep, smoothstep(60.0, 380.0, h) * 0.55);
  // 高山草甸（偏冷、偏深绿）
  float alpine = smoothstep(440.0, 820.0, h + (nMid - 0.5) * 170.0);
  col = mix(col, mix(C(60.0, 104.0, 80.0), C(104.0, 118.0, 92.0), nSml), alpine * 0.78);
  // 野花斑块
  float fieldM = smoothstep(0.02, 0.55, masks.b);
  float flowerM = masks.g * (1.0 - fieldM);
  col = mix(col, C(158.0, 170.0, 98.0), flowerM * 0.42);
  return col;
}
`;

const TERRAIN_VS = /* glsl */`
#include <common>
#include <shadowmap_pars_vertex>
uniform sampler2D uHeightTex;
uniform vec2 uCamXZ;
uniform float uWarpK;
uniform float uWarpR;
varying vec3 vWorldPos;
varying vec2 vUv;

vec2 warpXZ(vec2 s) {
  vec2 a = abs(s);
  vec2 e = exp(uWarpK * a) - 1.0;
  float r = uWarpR / (exp(uWarpK) - 1.0);
  return sign(s) * e * r;
}

void main() {
  vec2 xz = uCamXZ + warpXZ(position.xz);
  vec2 uv = (xz + 4096.0) / 8192.0;
  float h = texture(uHeightTex, uv).r;
  vec3 wpos = vec3(xz.x, h, xz.y);
  vWorldPos = wpos;
  vUv = uv;
  vec4 worldPosition = vec4(wpos, 1.0);
  vec4 mvPosition = viewMatrix * worldPosition;
  gl_Position = projectionMatrix * mvPosition;
  vec2 tx = vec2(1.0 / 2048.0, 0.0);
  float hL = texture(uHeightTex, uv - tx.xy).r;
  float hR = texture(uHeightTex, uv + tx.xy).r;
  float hD = texture(uHeightTex, uv - tx.yx).r;
  float hU = texture(uHeightTex, uv + tx.yx).r;
  vec3 nW = normalize(vec3(hL - hR, 8.0, hD - hU));
  vec3 transformedNormal = normalize(mat3(viewMatrix) * nW);
  #include <shadowmap_vertex>
}
`;

const DEPTH_VS = /* glsl */`
uniform sampler2D uHeightTex;
uniform vec2 uCamXZ;
uniform float uWarpK;
uniform float uWarpR;
vec2 warpXZ(vec2 s) {
  vec2 a = abs(s);
  vec2 e = exp(uWarpK * a) - 1.0;
  float r = uWarpR / (exp(uWarpK) - 1.0);
  return sign(s) * e * r;
}
void main() {
  vec2 xz = uCamXZ + warpXZ(position.xz);
  float h = texture(uHeightTex, (xz + 4096.0) / 8192.0).r;
  gl_Position = projectionMatrix * viewMatrix * vec4(xz.x, h, xz.y, 1.0);
}
`;

const TERRAIN_FS = /* glsl */`
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>

uniform sampler2D uNormalTex;
uniform sampler2D uMaskTex;
uniform sampler2D uDetailTex;
uniform vec3 uSunDir;
uniform float uMirrorClip;
uniform float uDetailStrength;
uniform vec3 uSunColor;
uniform vec3 uMoonDir;
uniform vec3 uMoonColor;
uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;
uniform vec3 uCamPos;
uniform float uTime;
${FOG_COMMON}

varying vec3 vWorldPos;
varying vec2 vUv;
${TERRAIN_COMMON}

void main() {
  if (uMirrorClip > 0.5 && vWorldPos.y < 0.01) discard;
  vec2 p = vWorldPos.xz;
  float h = vWorldPos.y;
  vec2 slope = texture(uNormalTex, vUv).rg;
  vec4 masks = texture(uMaskTex, vUv);
  float forestM = masks.r;
  float fieldM = smoothstep(0.02, 0.55, masks.b);
  float crop = masks.g;
  float flowerM = masks.g * (1.0 - fieldM);
  float viewDist = distance(uCamPos, vWorldPos);

  // ---- 微法线（近处细节）----
  vec2 q1 = p * 0.043;
  vec2 q2 = p * 0.011 + 0.37;
  float e = 0.35;
  float m0 = texture(uDetailTex, q1).b + 0.6 * texture(uDetailTex, q2).b;
  float mx = texture(uDetailTex, q1 + vec2(e * 0.043, 0.0)).b + 0.6 * texture(uDetailTex, q2 + vec2(e * 0.011, 0.0)).b;
  float mz = texture(uDetailTex, q1 + vec2(0.0, e * 0.043)).b + 0.6 * texture(uDetailTex, q2 + vec2(0.0, e * 0.011)).b;
  vec2 dn = vec2(mx - m0, mz - m0) / e * uDetailStrength * (1.0 - smoothstep(40.0, 220.0, viewDist));
  vec3 N = normalize(vec3(-(slope.x + dn.x), 1.0, -(slope.y + dn.y)));
  float steep = length(slope);

  // ---- 噪声采样 ----
  float nBig = texture(uDetailTex, p * 0.00035).r;
  float nMid = texture(uDetailTex, p * 0.0017 + 0.21).r;
  float nSml = texture(uDetailTex, p * 0.012).r;
  float grain = texture(uDetailTex, p * 0.31).r;
  float clump = texture(uDetailTex, p * 0.09 + 0.5).g;

  // ---- 草地 ----
  vec3 col = grassAlbedo(p, h, masks, nBig, nMid, nSml);
  col *= 0.88 + 0.24 * mix(nSml, grain, 0.5);
  col = mix(col, col * vec3(1.08, 1.04, 0.88), clump * 0.3);
  col += C(255.0, 238.0, 186.0) * flowerM * smoothstep(0.70, 0.9, texture(uDetailTex, p * 0.06 + 0.13).a) * 0.20;

  // ---- 压实的土路与广场 ----
  vec3 dirt = mix(C(178.0, 160.0, 130.0), C(150.0, 136.0, 112.0), nSml * 0.6 + clump * 0.4);
  col = mix(col, dirt, masks.a * 0.9);

  // ---- 林下 ----
  vec3 fFloor = mix(C(20.0, 52.0, 40.0), C(34.0, 66.0, 48.0), nSml);
  col = mix(col, fFloor, forestM * 0.85);

  // ---- 农田 ----
  vec3 fA = C(134.0, 160.0, 92.0);
  vec3 fB = C(84.0, 134.0, 80.0);
  vec3 fC = C(178.0, 162.0, 100.0);
  vec3 fieldCol = mix(fB, fA, smoothstep(0.2, 0.5, crop));
  fieldCol = mix(fieldCol, fC, smoothstep(0.55, 0.85, crop));
  fieldCol *= 0.86 + 0.28 * nSml;
  float furrowFade = 1.0 - smoothstep(140.0, 380.0, viewDist);
  float furrow = sin((p.x + p.y * 0.35) * 0.9) * 0.5 + 0.5;
  fieldCol *= 1.0 + (furrow - 0.5) * 0.14 * furrowFade;
  col = mix(col, fieldCol, fieldM * 0.92);

  // ---- 湖岸与湖床 ----
  vec3 sand = mix(C(170.0, 162.0, 142.0), C(136.0, 136.0, 128.0), clump * 0.6 + nSml * 0.2);
  vec3 wetSand = C(100.0, 102.0, 96.0);
  vec3 bedShallow = mix(C(148.0, 148.0, 134.0), C(92.0, 114.0, 108.0), smoothstep(0.2, 0.9, clump));
  vec3 bedDeep = C(26.0, 66.0, 74.0);
  float shoreW = (1.0 - smoothstep(0.06, 0.55, h + (nSml - 0.5) * 0.4)) * (1.0 - fieldM);
  col = mix(col, sand, shoreW);
  float wet = (1.0 - smoothstep(-0.25, 0.45, h)) * smoothstep(-1.8, -0.7, h);
  col = mix(col, wetSand, wet * 0.9);
  float bedW = 1.0 - smoothstep(-2.6, -0.25, h);
  vec3 bedCol = mix(bedShallow, bedDeep, smoothstep(0.8, 12.0, -h));
  col = mix(col, bedCol, bedW);

  // ---- 岩石 ----
  float rockN = 0.35 + 0.55 * nMid + 0.25 * (clump - 0.5);
  float rockAmt = smoothstep(0.66, 1.08, steep + (rockN - 0.5) * 0.42);
  rockAmt = max(rockAmt, smoothstep(960.0, 1240.0, h + (nMid - 0.5) * 240.0) * 0.9);
  rockAmt *= smoothstep(2.2, 9.0, h) * (1.0 - fieldM);
  vec3 rockA = C(96.0, 108.0, 136.0);
  vec3 rockB = C(142.0, 144.0, 156.0);
  vec3 rockC = C(66.0, 80.0, 112.0);
  float strata = sin(h * 0.085 + nMid * 9.0 + nSml * 3.0) * 0.5 + 0.5;
  float strata2 = sin(h * 0.027 + nBig * 12.0) * 0.5 + 0.5;
  vec3 rockCol = mix(rockA, rockB, strata * 0.35 + nSml * 0.45);
  rockCol = mix(rockCol, rockC, strata2 * 0.45);
  rockCol *= 0.70 + 0.44 * grain;
  col = mix(col, rockCol, rockAmt);

  // ---- 积雪 ----
  float snowLine = 780.0 + (nBig - 0.5) * 240.0 + (nMid - 0.5) * 120.0;
  float snowAmt = smoothstep(snowLine - 50.0, snowLine + 115.0, h);
  snowAmt *= 1.0 - smoothstep(1.25, 2.2, steep + (rockN - 0.5) * 0.5);
  float snowStreak = smoothstep(0.58, 0.84, clump * 0.6 + nSml * 0.4) * smoothstep(snowLine - 220.0, snowLine + 40.0, h);
  snowAmt = max(snowAmt, snowStreak * 0.72);
  snowAmt *= smoothstep(2.2, 9.0, h);
  vec3 snowCol = mix(C(214.0, 228.0, 250.0), C(255.0, 255.0, 255.0), 0.55 + 0.45 * nSml);
  col = mix(col, snowCol, snowAmt);

  // ---- 光照 ----
  vec3 L = normalize(uSunDir);
  float ndl = dot(N, L);
  float band = smoothstep(-0.08, 0.30, ndl);
  float diff = band * 0.75 + max(ndl, 0.0) * 0.25;
  float shadow = getShadowMask();
  vec3 direct = uSunColor * diff * shadow;
  col *= mix(vec3(0.84, 0.88, 1.06), vec3(1.0), band * shadow);
  float mdl = max(dot(N, uMoonDir), 0.0);
  vec3 moon = uMoonColor * mdl;
  float hemi = N.y * 0.5 + 0.5;
  vec3 amb = mix(uAmbientGround, uAmbientSky, hemi);
  amb += uAmbientSky * 0.18 * max(dot(N, normalize(L + vec3(0.0, 0.35, 0.0))), 0.0);
  vec3 lit = col * (direct + moon + amb);

  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 48.0) * (snowAmt * 0.5 + shoreW * 0.03 + rockAmt * 0.03);
  lit += uSunColor * spec * shadow * 0.6;

  lit = applyFog(lit, vWorldPos, uCamPos);
  gl_FragColor = vec4(lit, 1.0);
}
`;

export class Terrain {
  constructor(world, detailTex) {
    this.world = world;
    this.warpK = 4.38;
    this.warpR = 5600;
    const N = 512;
    const verts = (N + 1) * (N + 1);
    const pos = new Float32Array(verts * 3);
    const nor = new Float32Array(verts * 3);
    let k = 0;
    for (let j = 0; j <= N; j++) {
      const v = (j / N) * 2 - 1;
      for (let i = 0; i <= N; i++) {
        const u = (i / N) * 2 - 1;
        pos[k] = u; pos[k + 1] = 0; pos[k + 2] = v;
        nor[k + 1] = 1;
        k += 3;
      }
    }
    const idx = new Uint32Array(N * N * 6);
    let q = 0;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
        idx[q++] = a; idx[q++] = c; idx[q++] = b;
        idx[q++] = b; idx[q++] = c; idx[q++] = d;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);

    this.material = new THREE.ShaderMaterial({
      lights: true,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
        ...G,
        uHeightTex: { value: world.heightTex },
        uNormalTex: { value: world.normalTex },
        uMaskTex: { value: world.maskTex },
        uDetailTex: { value: detailTex },
        uWarpK: { value: this.warpK },
        uWarpR: { value: this.warpR },
        uDetailStrength: { value: 0.16 },
      },
      vertexShader: TERRAIN_VS,
      fragmentShader: TERRAIN_FS,
    });

    this.depthMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uHeightTex: { value: world.heightTex },
        uCamXZ: G.uCamXZ,
        uWarpK: { value: this.warpK },
        uWarpR: { value: this.warpR },
      },
      vertexShader: DEPTH_VS,
      fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = true;
    this.mesh.customDepthMaterial = this.depthMaterial;
  }
}
