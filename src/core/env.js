import * as THREE from 'three';
import { G } from './globals.js';

// 时间-光照关键帧（hex 为 sRGB，new THREE.Color 自动转线性工作空间）
const KF = [
  { t: 0.0, zen: 0x060c24, hor: 0x101d46, warm: 0x14204a, below: 0x0a1330, sun: 0x8fb0ff, sunI: 0.0, glow: 0x1a2a5a, diskI: 0.0, ambSky: 0x1c2c5c, ambGnd: 0x080c18, fog: 0x0d1838, fogSun: 0x16244e, fogD: 1.15, exposure: 1.12, stars: 1.0, night: 1.0, moon: 0.30, cloudLit: 0.05, cloudAmb: 0.10 },
  { t: 4.2, zen: 0x070d28, hor: 0x131f4c, warm: 0x1a214c, below: 0x0c1636, sun: 0x9aa8ff, sunI: 0.0, glow: 0x1e2c60, diskI: 0.0, ambSky: 0x1e2e60, ambGnd: 0x0a0e1c, fog: 0x101c3e, fogSun: 0x1a2852, fogD: 1.2, exposure: 1.12, stars: 0.92, night: 0.95, moon: 0.26, cloudLit: 0.06, cloudAmb: 0.11 },
  { t: 5.25, zen: 0x0e1c48, hor: 0x33306a, warm: 0x74427c, below: 0x1c244e, sun: 0xff9a6a, sunI: 0.12, glow: 0x8c547c, diskI: 0.5, ambSky: 0x2e3e78, ambGnd: 0x16162c, fog: 0x262e5e, fogSun: 0x624478, fogD: 1.32, exposure: 1.08, stars: 0.72, night: 0.82, moon: 0.16, cloudLit: 0.22, cloudAmb: 0.24 },
  { t: 5.85, zen: 0x1e4090, hor: 0xffb488, warm: 0xff8456, below: 0x5c5280, sun: 0xffab6e, sunI: 1.25, glow: 0xffa070, diskI: 12.0, ambSky: 0x5a72b8, ambGnd: 0x3c3550, fog: 0xdca792, fogSun: 0xffb07a, fogD: 1.36, exposure: 1.04, stars: 0.2, night: 0.32, moon: 0.04, cloudLit: 0.95, cloudAmb: 0.62 },
  { t: 6.9, zen: 0x2a63c8, hor: 0xffd8b4, warm: 0xffbd8a, below: 0x7d90bc, sun: 0xffd2a0, sunI: 2.15, glow: 0xffd0a0, diskI: 26.0, ambSky: 0x88a8e6, ambGnd: 0x5f6656, fog: 0xcbdaf0, fogSun: 0xffdab6, fogD: 1.15, exposure: 1.0, stars: 0.03, night: 0.06, moon: 0.0, cloudLit: 1.08, cloudAmb: 0.8 },
  { t: 9.2, zen: 0x1c62da, hor: 0xa9d8ff, warm: 0xd2ebff, below: 0x8fb4dc, sun: 0xfff0da, sunI: 2.75, glow: 0xd8ecff, diskI: 38.0, ambSky: 0x9cc4f6, ambGnd: 0x6c7c5e, fog: 0xbcdcf8, fogSun: 0xe6f2ff, fogD: 1.0, exposure: 0.98, stars: 0.0, night: 0.0, moon: 0.0, cloudLit: 1.16, cloudAmb: 0.92 },
  { t: 12.6, zen: 0x1256ce, hor: 0xa2d3ff, warm: 0xd2ebff, below: 0x8ab2de, sun: 0xfff8ec, sunI: 3.05, glow: 0xd0e8ff, diskI: 46.0, ambSky: 0xa6ceff, ambGnd: 0x74846a, fog: 0xc0e0ff, fogSun: 0xeef6ff, fogD: 0.95, exposure: 0.96, stars: 0.0, night: 0.0, moon: 0.0, cloudLit: 1.22, cloudAmb: 0.96 },
  { t: 16.2, zen: 0x1b60d6, hor: 0xb8dcff, warm: 0xffe8c8, below: 0x88a8d4, sun: 0xfff0d0, sunI: 2.85, glow: 0xffe9cc, diskI: 42.0, ambSky: 0x9cc4f6, ambGnd: 0x76805e, fog: 0xc4dcf6, fogSun: 0xffe6c4, fogD: 1.0, exposure: 0.98, stars: 0.0, night: 0.0, moon: 0.0, cloudLit: 1.16, cloudAmb: 0.92 },
  { t: 18.15, zen: 0x2a55bc, hor: 0xffd096, warm: 0xffa05e, below: 0x8a7f9e, sun: 0xffb470, sunI: 2.55, glow: 0xffb478, diskI: 34.0, ambSky: 0x8c98d8, ambGnd: 0x6e5a48, fog: 0xefd2aa, fogSun: 0xffb878, fogD: 1.15, exposure: 1.02, stars: 0.0, night: 0.02, moon: 0.0, cloudLit: 1.15, cloudAmb: 0.78 },
  { t: 19.05, zen: 0x2c4096, hor: 0xff9a68, warm: 0xff6c48, below: 0x6a5a86, sun: 0xff7e42, sunI: 1.9, glow: 0xff8a54, diskI: 28.0, ambSky: 0x706eb8, ambGnd: 0x4e3f52, fog: 0xde9e88, fogSun: 0xff8858, fogD: 1.25, exposure: 1.05, stars: 0.06, night: 0.14, moon: 0.02, cloudLit: 1.0, cloudAmb: 0.62 },
  { t: 19.85, zen: 0x1b256d, hor: 0xd87c96, warm: 0xc05e88, below: 0x3a3462, sun: 0xff6a54, sunI: 0.5, glow: 0xc86a8e, diskI: 5.0, ambSky: 0x444e9a, ambGnd: 0x262042, fog: 0x715e90, fogSun: 0xd8748a, fogD: 1.35, exposure: 1.1, stars: 0.5, night: 0.6, moon: 0.1, cloudLit: 0.55, cloudAmb: 0.36 },
  { t: 20.75, zen: 0x0b133a, hor: 0x2c3578, warm: 0x3c3c7a, below: 0x131a44, sun: 0xa0a8ff, sunI: 0.0, glow: 0x2a3672, diskI: 0.0, ambSky: 0x223068, ambGnd: 0x0c1024, fog: 0x1e2858, fogSun: 0x30387a, fogD: 1.25, exposure: 1.14, stars: 0.95, night: 0.94, moon: 0.28, cloudLit: 0.16, cloudAmb: 0.14 },
  { t: 24.0, zen: 0x060c24, hor: 0x101d46, warm: 0x14204a, below: 0x0a1330, sun: 0x8fb0ff, sunI: 0.0, glow: 0x1a2a5a, diskI: 0.0, ambSky: 0x1c2c5c, ambGnd: 0x080c18, fog: 0x0d1838, fogSun: 0x16244e, fogD: 1.15, exposure: 1.12, stars: 1.0, night: 1.0, moon: 0.30, cloudLit: 0.05, cloudAmb: 0.10 },
];
const COLOR_KEYS = ['zen', 'hor', 'warm', 'below', 'sun', 'glow', 'ambSky', 'ambGnd', 'fog', 'fogSun'];
for (const k of KF) for (const c of COLOR_KEYS) k[c] = new THREE.Color(k[c]);

export const WEATHERS = {
  clear: { cover: 0.26, fogMul: 0.92, sunMul: 1.0, ambMul: 1.0, dark: 0.0, wind: 0.6, rain: 0.0 },
  partly: { cover: 0.50, fogMul: 1.0, sunMul: 1.0, ambMul: 1.0, dark: 0.05, wind: 0.85, rain: 0.0 },
  overcast: { cover: 0.88, fogMul: 1.5, sunMul: 0.36, ambMul: 0.88, dark: 0.42, wind: 1.0, rain: 0.0 },
  rain: { cover: 0.98, fogMul: 2.2, sunMul: 0.16, ambMul: 0.7, dark: 0.62, wind: 1.35, rain: 1.0 },
};

const D2R = Math.PI / 180;
export function sunDirAt(t, out) {
  const H = ((t - 12.25) / 6.75) * (Math.PI / 2);
  const phi = 35 * D2R, delta = 10 * D2R;
  const east = -Math.cos(delta) * Math.sin(H);
  const north = Math.cos(phi) * Math.sin(delta) - Math.sin(phi) * Math.cos(delta) * Math.cos(H);
  const up = Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.cos(H);
  return out.set(east, up, -north).normalize();
}

const _a = new THREE.Color();

export class Environment {
  constructor() {
    this.time = 17.3;
    this.weatherName = 'partly';
    this.w = { ...WEATHERS.partly };
    this.target = { ...WEATHERS.partly };
    this.sunDir = new THREE.Vector3();
    this.exposure = 1;
    this.wind = 0.85;
    this.sunVis = 1;
    this.rain = 0;
  }
  setTime(t) { this.time = ((t % 24) + 24) % 24; }
  setWeather(name, instant = false) {
    if (!WEATHERS[name]) return;
    this.weatherName = name;
    this.target = { ...WEATHERS[name] };
    if (instant) Object.assign(this.w, this.target);
  }
  update(dt) {
    const w = this.w, tw = this.target;
    const kw = 1 - Math.exp(-dt * 1.4);
    for (const key in w) w[key] += (tw[key] - w[key]) * kw;

    const t = this.time;
    let i = 0;
    while (i < KF.length - 2 && KF[i + 1].t <= t) i++;
    const a = KF[i], b = KF[i + 1];
    const f = Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
    const L = (k) => a[k] + (b[k] - a[k]) * f;
    const mixC = (out, k) => out.copy(a[k]).lerp(b[k], f);
    const dark = w.dark;

    const dir = sunDirAt(t, this.sunDir);
    G.uSunDir.value.copy(dir);
    const hf = THREE.MathUtils.smoothstep(dir.y, -0.03, 0.045);
    this.sunVis = hf;

    mixC(G.uSunColor.value, 'sun').multiplyScalar(L('sunI') * hf * w.sunMul);
    mixC(_a, 'sun').multiplyScalar(L('diskI') * Math.max(hf, 0) * Math.pow(w.sunMul, 1.5));
    G.uSunDiskColor.value.copy(_a);
    mixC(G.uSunGlowColor.value, 'glow').multiplyScalar(0.45 + 0.75 * w.sunMul);

    const skyDim = 1 - 0.42 * dark;
    mixC(G.uSkyZenith.value, 'zen').multiplyScalar(skyDim);
    mixC(G.uSkyHorizon.value, 'hor').multiplyScalar(skyDim);
    mixC(G.uSkyHorizonWarm.value, 'warm').multiplyScalar(1 - 0.5 * dark);
    mixC(G.uSkyBelow.value, 'below').multiplyScalar(skyDim);
    if (dark > 0.001) {
      const grey = (c, amt) => {
        const l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
        c.r += (l * 0.92 - c.r) * amt; c.g += (l * 0.95 - c.g) * amt; c.b += (l * 1.02 - c.b) * amt;
      };
      grey(G.uSkyZenith.value, dark * 0.8);
      grey(G.uSkyHorizon.value, dark * 0.8);
      grey(G.uSkyHorizonWarm.value, dark * 0.8);
    }

    mixC(G.uAmbientSky.value, 'ambSky').multiplyScalar(w.ambMul);
    mixC(G.uAmbientGround.value, 'ambGnd').multiplyScalar(w.ambMul);
    G.uMoonColor.value.setRGB(0.55, 0.68, 1.0).multiplyScalar(L('moon') * (1 - dark * 0.7));

    mixC(G.uFogColor.value, 'fog').multiplyScalar(skyDim);
    mixC(G.uFogSunColor.value, 'fogSun').multiplyScalar(skyDim);
    G.uFogParams.value.set(0.000105 * L('fogD') * w.fogMul, 0.00105, 0.0, 6.0);

    G.uStarAmount.value = L('stars') * Math.max(0, 1 - dark * 1.3) * (1 - w.rain);
    G.uNightAmount.value = L('night');

    G.uCloudCover.value = w.cover;
    mixC(G.uCloudSun.value, 'sun').multiplyScalar(L('sunI') * w.sunMul * L('cloudLit') * 1.05);
    mixC(G.uCloudAmbient.value, 'ambSky').multiplyScalar(L('cloudAmb') * w.ambMul * 1.25);

    this.exposure = L('exposure') * (1 - 0.1 * dark);
    this.wind = w.wind;
    this.rain = w.rain;
  }
}
