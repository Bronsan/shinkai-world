import * as THREE from 'three';
import { G } from '../core/globals.js';
import { NOISE, SKY_COMMON, FOG_COMMON } from '../core/glsl.js';
import { makeRT, disposeRT } from '../core/gfx.js';

const WATER_VS = /* glsl */`
#include <common>
#include <shadowmap_pars_vertex>
uniform mat4 uReflMatrix;
uniform vec2 uCamXZ;
varying vec3 vWorldPos;
varying vec4 vReflCoord;
varying float vViewZ;

void main() {
  vec3 wp = vec3(position.x * 13000.0 + uCamXZ.x, 0.0, position.z * 13000.0 + uCamXZ.y);
  vWorldPos = wp;
  vReflCoord = uReflMatrix * vec4(wp, 1.0);
  vec4 worldPosition = vec4(wp, 1.0);
  vec4 mvPosition = viewMatrix * worldPosition;
  vViewZ = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
  vec3 transformedNormal = normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0));
  #include <shadowmap_vertex>
}
`;

const WATER_FS = /* glsl */`
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
${NOISE}
${SKY_COMMON}
${FOG_COMMON}

uniform sampler2D uDetailTex;
uniform sampler2D uHdrA;
uniform sampler2D uSceneDepth;
uniform sampler2D uReflTex;
uniform sampler2D uReflDepth;
uniform sampler2D uCloudReflTex;
uniform vec3 uCamPos;
uniform vec3 uSunColor;
uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;
uniform float uNear;
uniform float uFar;
uniform vec2 uResolution;
uniform vec3 uWaterTint;

varying vec3 vWorldPos;
varying vec4 vReflCoord;
varying float vViewZ;

float linDepth(float d) { return uFar * uNear / (uNear + d * (uFar - uNear)); }

void main() {
  vec2 screenUV = gl_FragCoord.xy / uResolution;
  float dScene = texture(uSceneDepth, screenUV).r;
  float sceneZ = linDepth(dScene);
  if (dScene > 1e-7 && sceneZ < vViewZ - 0.05) discard;

  vec2 p = vWorldPos.xz;
  float dist = length(uCamPos - vWorldPos);
  float t = uTime;

  // ---- 法线：大尺度涌浪 + 细节涟漪 ----
  vec2 grad = vec2(0.0);
  grad += vec2(0.8, 0.6) * 0.040 * cos(dot(p, vec2(0.8, 0.6)) * 0.085 + t * 0.85);
  grad += vec2(-0.52, 0.85) * 0.032 * cos(dot(p, vec2(-0.52, 0.85)) * 0.17 + t * 1.25);
  grad += vec2(0.25, -0.97) * 0.028 * cos(dot(p, vec2(0.25, -0.97)) * 0.33 + t * 1.8);
  grad += vec2(-0.9, -0.43) * 0.020 * cos(dot(p, vec2(-0.9, -0.43)) * 0.61 + t * 2.4);
  float e = 0.3;
  vec2 uvA = p * 0.031 + vec2(0.012, 0.018) * t;
  vec2 uvB = p * 0.097 + vec2(-0.021, 0.014) * t + 0.41;
  float d0 = texture(uDetailTex, uvA).b + 0.55 * texture(uDetailTex, uvB).b;
  float dx = texture(uDetailTex, uvA + vec2(e * 0.031, 0.0)).b + 0.55 * texture(uDetailTex, uvB + vec2(e * 0.097, 0.0)).b;
  float dz = texture(uDetailTex, uvA + vec2(0.0, e * 0.031)).b + 0.55 * texture(uDetailTex, uvB + vec2(0.0, e * 0.097)).b;
  vec2 micro = vec2(dx - d0, dz - d0) / e * 0.075;
  float farFade = 1.0 - smoothstep(250.0, 2600.0, dist);
  grad += micro * mix(0.22, 1.0, farFade);
  grad *= mix(0.28, 1.0, farFade);
  vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
  vec3 V = normalize(uCamPos - vWorldPos);
  float ndv = max(dot(N, V), 0.0);
  float F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  F = clamp(F * 1.12, 0.0, 1.0);

  // ---- 反射（平面反射 + 天空/云回退） ----
  vec2 ruv = vReflCoord.xy / max(vReflCoord.w, 1e-4);
  ruv += N.xz * vec2(0.05, 0.065) * mix(1.0, 0.3, smoothstep(200.0, 2500.0, dist));
  ruv = clamp(ruv, vec2(0.002), vec2(0.998));
  float rd = texture(uReflDepth, ruv).r;
  vec3 R = reflect(-V, N);
  R.y = abs(R.y) + 0.02;
  R = normalize(R);
  vec3 reflCol;
  if (rd < 1e-7) {
    reflCol = skyBase(R) + starsAndMoon(R) * uStarAmount;
    vec4 rc = texture(uCloudReflTex, ruv);
    reflCol = rc.rgb + (1.0 - rc.a) * reflCol;
  } else {
    reflCol = texture(uReflTex, ruv).rgb;
  }

  // ---- 折射与水体吸收 ----
  float thickBase = max(sceneZ - vViewZ, 0.0);
  vec2 refrUV = screenUV + N.xz * 0.05 * clamp(thickBase * 0.35, 0.0, 1.0);
  refrUV = clamp(refrUV, vec2(0.002), vec2(0.998));
  float dR = texture(uSceneDepth, refrUV).r;
  float sceneZ2 = linDepth(dR);
  if (sceneZ2 < vViewZ + 0.05) { refrUV = screenUV; sceneZ2 = sceneZ; }
  vec3 refr = texture(uHdrA, refrUV).rgb;
  float thick = max(sceneZ2 - vViewZ, 0.0);
  vec3 ext = vec3(0.55, 0.16, 0.10);
  vec3 trans = exp(-thick * ext);
  vec3 under = refr * trans + uWaterTint * (1.0 - trans);

  // ---- 阳光镜面高光与波光 ----
  vec3 L = normalize(uSunDir);
  float shadow = getShadowMask();
  vec3 H = normalize(L + V);
  float nh = max(dot(N, H), 0.0);
  float spec = pow(nh, 420.0) * 4.2 + pow(nh, 64.0) * 0.22;
  float spk = texture(uDetailTex, p * 0.85 + vec2(t * 0.05, -t * 0.04)).a;
  spec *= 0.45 + 1.0 * spk;

  vec3 col = mix(under, reflCol, F);
  col += uSunColor * spec * shadow * 0.9;

  // ---- 岸边浪花 ----
  float fn = texture(uDetailTex, p * 0.11 + vec2(t * 0.02, -t * 0.015)).g;
  float fn2 = texture(uDetailTex, p * 0.42 + vec2(-t * 0.03, t * 0.02)).b;
  float shore = 1.0 - smoothstep(0.0, 2.2, thick);
  float lap = 0.5 + 0.5 * sin(t * 1.4 + fn * 9.0 + thick * 2.5);
  float foam = smoothstep(0.4, 0.0, thick) * 0.42 + shore * smoothstep(0.64, 0.9, fn * 0.6 + fn2 * 0.4 + lap * 0.25) * 0.72;
  foam = clamp(foam, 0.0, 1.0);
  vec3 foamCol = (uSunColor * 0.42 * shadow + uAmbientSky * 0.95 + vec3(0.02)) * 0.92;
  col = mix(col, foamCol, foam * 0.72);

  col = applyFog(col, vWorldPos, uCamPos);
  float alpha = 1.0;
  if (dScene > 1e-7) alpha = smoothstep(0.0, 0.35, sceneZ - vViewZ);
  gl_FragColor = vec4(col, alpha);
}
`;

export class WaterSystem {
  constructor(world, detailTex) {
    this.world = world;
    this.mirrorCam = new THREE.PerspectiveCamera();
    this.mirrorCam.rotation.order = 'YXZ';
    this.reflRT = null;
    this.reflMatrix = new THREE.Matrix4();
    this._bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, -1, 0, 1, 1, 0, 1]), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    geo.setIndex([0, 2, 1, 1, 2, 3]);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);

    this.material = new THREE.ShaderMaterial({
      lights: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
        ...G,
        uDetailTex: { value: detailTex },
        uHdrA: { value: null },
        uSceneDepth: { value: null },
        uReflTex: { value: null },
        uReflDepth: { value: null },
        uCloudReflTex: { value: null },
        uReflMatrix: { value: this.reflMatrix },
        uNear: { value: 0.3 },
        uFar: { value: 20000 },
        uWaterTint: { value: new THREE.Color(0.010, 0.082, 0.105) },
      },
      vertexShader: WATER_VS,
      fragmentShader: WATER_FS,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.receiveShadow = true;
    this.mesh.layers.set(1);
    this.mesh.renderOrder = 10;
  }

  setSize(w, h) {
    disposeRT(this.reflRT);
    const rs = this.reflScale || 0.5;
    this.reflRT = makeRT(Math.max(2, Math.floor(w * rs)), Math.max(2, Math.floor(h * rs)), { depth: true, type: THREE.HalfFloatType });
  }

  updateMirror(camera) {
    const c = this.mirrorCam;
    c.fov = camera.fov; c.aspect = camera.aspect; c.near = camera.near; c.far = camera.far;
    c.position.set(camera.position.x, -camera.position.y, camera.position.z);
    const m = camera.matrixWorld.elements;
    const fx = -m[8], fy = -m[9], fz = -m[10];
    const ux = m[4], uy = m[5], uz = m[6];
    c.up.set(ux, -uy, uz);
    c.lookAt(c.position.x + fx, c.position.y - fy, c.position.z + fz);
    c._reversedDepth = true;
    c.layers.set(2);          // 反射通道只画可反射的物体（地形、建筑、树木等），不画草地等近景细节
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    this.reflMatrix.copy(this._bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  }
}
