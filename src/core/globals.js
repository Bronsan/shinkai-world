import * as THREE from 'three';

// 全场景共享的 uniform 对象（材质里直接展开引用，保证同一份 value 被同步更新）
export const G = {
  uTime: { value: 0 },
  uCamPos: { value: new THREE.Vector3() },
  uCamXZ: { value: new THREE.Vector2() },
  uResolution: { value: new THREE.Vector2(1280, 720) },

  uSunDir: { value: new THREE.Vector3(0.3, 0.6, 0.5).normalize() },
  uMoonDir: { value: new THREE.Vector3(0.42, 0.40, -0.62).normalize() },
  uMoonColor: { value: new THREE.Color(0, 0, 0) },
  uSunColor: { value: new THREE.Color(1, 1, 1) },
  uSunDiskColor: { value: new THREE.Color(1, 1, 1) },
  uSunGlowColor: { value: new THREE.Color(1, 1, 1) },

  uSkyZenith: { value: new THREE.Color() },
  uSkyHorizon: { value: new THREE.Color() },
  uSkyHorizonWarm: { value: new THREE.Color() },
  uSkyBelow: { value: new THREE.Color() },
  uAmbientSky: { value: new THREE.Color() },
  uAmbientGround: { value: new THREE.Color() },

  uFogColor: { value: new THREE.Color() },
  uFogSunColor: { value: new THREE.Color() },
  uFogParams: { value: new THREE.Vector4(0.00011, 0.00105, 0.0, 6.0) },

  uWind: { value: 1 },

  uStarAmount: { value: 0 },
  uNightAmount: { value: 0 },

  // 云
  uCloudCover: { value: 0.5 },
  uCloudParams: { value: new THREE.Vector4(1300.0, 4200.0, 1.0, 1.0) }, // base, top, density, litMul
  uCloudAmbient: { value: new THREE.Color(0.5, 0.6, 0.8) },
  uCloudSun: { value: new THREE.Color(1, 1, 1) },
  uCloudOffset: { value: new THREE.Vector2(0, 0) },

  // 水面
  uWaterParams: { value: new THREE.Vector4(0.0, 0.0, 0.0, 0.0) },

  uMirrorClip: { value: 0 },
  uViewport: { value: new THREE.Vector2(1280, 720) },
};
