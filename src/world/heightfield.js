import * as THREE from 'three';
import { NOISE } from '../core/glsl.js';
import { rawMat, FullscreenPass } from '../core/gfx.js';
import { WORLD, LAKE, ISLAND, TORII, WINDMILL, VILLAGE, STATION, railwayPolyline, roadPolylines, lakeRingPoint } from '../layout.js';

const n2 = (v) => Number(v).toFixed(3);

const BAKE_FRAG = /* glsl */`
in vec2 vUv;
out vec4 fragColor;
${NOISE}

const float WORLD_SIZE = 8192.0;
const vec2 LAKE_CENTER = vec2(${n2(LAKE.center[0])}, ${n2(LAKE.center[1])});
const vec2 LAKE_RADIUS = vec2(${n2(LAKE.radius[0])}, ${n2(LAKE.radius[1])});
const float LAKE_ANGLE = ${n2(LAKE.angle)};
const vec2 ISLAND = vec2(${n2(ISLAND.x)}, ${n2(ISLAND.z)});
const vec2 TORII = vec2(${n2(TORII.x)}, ${n2(TORII.z)});
const vec2 WINDMILL = vec2(${n2(WINDMILL.x)}, ${n2(WINDMILL.z)});
const vec2 VILLAGE = vec2(${n2(VILLAGE.x)}, ${n2(VILLAGE.z)});

float lakeDist(vec2 p) {
  vec2 d = p - LAKE_CENTER;
  float c = cos(LAKE_ANGLE), s = sin(LAKE_ANGLE);
  vec2 r = vec2(c * d.x + s * d.y, -s * d.x + c * d.y);
  // 岸线扭曲：打破规则椭圆
  vec2 warp = vec2(fbm2(p * 0.00085 + 21.3), fbm2(p * 0.00085 + 57.9)) - 0.5;
  r += warp * 520.0;
  return length(r / LAKE_RADIUS);
}

vec4 landBake(vec2 p) {
  float ld = lakeDist(p);
  float nLow = fbm2(p * 0.00090 + 3.7);
  float nMid = fbm2(p * 0.0026 + 11.1);
  float nHi = fbm2(p * 0.0110 + 5.2);
  float edge = ld + (nMid - 0.5) * 0.13 + (nHi - 0.5) * 0.03;
  float dEdge = edge - 1.0;

  // 湖床
  float bedH = -34.0 * pow(smoothstep(0.0, 0.80, -dEdge), 1.15) + (nHi - 0.5) * 1.4 + (nMid - 0.5) * 2.0;
  // 湖岸与盆地
  float shore = 0.10 + (nMid - 0.5) * 1.2 + (nHi - 0.5) * 0.5;
  float hills = 26.0 * smoothstep(0.0, 0.95, dEdge) * (0.30 + 0.70 * nLow)
              + 10.0 * (nMid - 0.5) * smoothstep(0.02, 0.4, dEdge)
              + 2.2 * (nHi - 0.5) * smoothstep(0.0, 0.10, dEdge);
  float landH = shore + hills;
  float h = mix(bedH, landH, smoothstep(-0.05, 0.05, dEdge));

  // 环湖山脉
  float enc = smoothstep(1.18, 2.75, ld);
  vec2 dir = normalize(p - LAKE_CENTER + vec2(1e-4));
  vec2 gapDir = normalize(vec2(0.38, 1.0));
  float gap = smoothstep(0.80, 0.995, dot(dir, gapDir));
  float north = smoothstep(0.05, 0.75, -dir.y);
  float east = smoothstep(0.15, 0.85, dir.x);
  float west = smoothstep(0.15, 0.85, -dir.x);
  float south = smoothstep(0.25, 0.95, dir.y);
  float amp = 0.60 + 0.58 * north + 0.10 * east + 0.26 * west - 0.14 * south;
  amp *= 1.0 - 0.72 * gap;
  vec2 q = p * 0.00030;
  vec2 w = vec2(fbm2(q * 1.6 + 13.7), fbm2(q * 1.6 + 71.3));
  vec2 qw = q + (w - 0.5) * 0.55;
  float r = clamp(ridged2(qw * 1.15 + 4.0), 0.0, 1.0);
  float rl = fbm2(q * 0.70 + 29.0);
  float body = smoothstep(0.30, 0.72, rl * 0.75 + 0.25 * r);
  float m = pow(r, 1.25) * (0.35 + 0.65 * body);
  float mount = 2100.0 * amp * m;
  float foot = (fbm2(p * 0.0016 + 41.0) * 88.0 + fbm2(p * 0.004 + 17.0) * 24.0) * smoothstep(1.02, 1.75, ld) * (1.0 - 0.3 * gap);
  h += enc * mount + foot;

  // 风车丘
  float wm = exp(-dot(p - WINDMILL, p - WINDMILL) / (2.0 * 160.0 * 160.0));
  h += 24.0 * wm;

  // 湖心小岛
  vec2 di = (p - ISLAND) / vec2(${n2(ISLAND.rx)}, ${n2(ISLAND.rz)});
  di += vec2(fbm2(p * 0.012 + 2.0) - 0.5, fbm2(p * 0.012 + 9.0) - 0.5) * 0.35;
  float id = length(di);
  float isl = 1.0 - smoothstep(0.55, 1.15, id);
  float islH = -36.0 + 52.0 * pow(isl, 1.2) + (nHi - 0.5) * 3.0 * isl;
  h = max(h, islH);

  // 鸟居浅滩
  float tb = 1.0 - smoothstep(0.0, 85.0, length(p - TORII));
  float tb2 = tb * tb * (3.0 - 2.0 * tb);
  h = max(h, -40.0 + 39.2 * tb2);

  // 遮罩：r=森林 g=野花/作物 b=田野
  float altGate = smoothstep(2.5, 10.0, h) * (1.0 - smoothstep(700.0, 980.0, h + (nLow - 0.5) * 220.0));
  float fn = 0.52 * fbm2(p * 0.0013 + 31.0) + 0.48 * fbm2(p * 0.0046 + 7.0);
  float forest = smoothstep(0.42, 0.56, fn) * altGate;
  float flower = smoothstep(0.50, 0.68, fbm2(p * 0.0030 + 51.0)) * altGate * (1.0 - forest) * smoothstep(1.2, 4.0, h);
  float vd = length(p - VILLAGE);
  float fieldRaw = smoothstep(0.50, 0.62, fbm2(p * 0.0060 + 77.0)) * (1.0 - smoothstep(300.0, 460.0, vd));
  forest *= 1.0 - smoothstep(0.2, 0.6, fieldRaw);
  // 湖心岛上的小树林
  forest = max(forest, smoothstep(0.35, 0.75, isl) * 0.85);
  return vec4(h, forest, flower, fieldRaw);
}

void main() {
  vec2 p = (vUv - 0.5) * WORLD_SIZE;
  fragColor = landBake(p);
}
`;

export async function buildWorld(renderer, onStatus = () => {}, onProgress = () => {}) {
  const RES = WORLD.res, N = WORLD.size, texel = N / RES, half = N / 2;
  const count = RES * RES;
  const t0 = performance.now();
  onStatus('正在塑造山川与湖泊…', 0.12);

  const rt = new THREE.WebGLRenderTarget(RES, RES, {
    type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    depthBuffer: false, generateMipmaps: false,
  });
  const mat = rawMat(BAKE_FRAG, {});
  const pass = new FullscreenPass(mat);
  pass.render(renderer, rt);

  const heights = new Float32Array(count);
  const forest = new Float32Array(count);
  const flower = new Float32Array(count);
  const field = new Float32Array(count);
  const bareMask = new Float32Array(count);
  const CH = 128;
  const buf = new Float32Array(RES * CH * 4);
  for (let y = 0; y < RES; y += CH) {
    renderer.readRenderTargetPixels(rt, 0, y, RES, CH, buf);
    for (let r = 0; r < CH; r++) {
      const row = (y + r) * RES;
      let j = r * RES * 4;
      for (let c = 0; c < RES; c++, j += 4) {
        const i = row + c;
        heights[i] = buf[j]; forest[i] = buf[j + 1]; flower[i] = buf[j + 2]; field[i] = buf[j + 3];
      }
    }
  }
  rt.dispose();
  mat.dispose();
  console.log(`[world] GPU bake + readback: ${(performance.now() - t0).toFixed(0)} ms`);

  const smooth01 = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
  function sampleH(x, z) {
    let fc = (x + half) / texel - 0.5, fr = (z + half) / texel - 0.5;
    fc = Math.min(RES - 1.001, Math.max(0, fc)); fr = Math.min(RES - 1.001, Math.max(0, fr));
    const c0 = Math.floor(fc), r0 = Math.floor(fr), tx = fc - c0, tz = fr - r0;
    const i = r0 * RES + c0;
    const a = heights[i], b = heights[i + 1], c = heights[i + RES], d = heights[i + RES + 1];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  }

  function stamp(cx, cz, rx, rz, rot, targetH, softRatio, opts = {}) {
    const { clearForest = true, clearFlower = true, setField = -1, bare = false } = opts;
    const R = Math.max(rx, rz) * (1 + softRatio) + texel;
    const c0 = Math.max(0, Math.floor((cx - R + half) / texel));
    const c1 = Math.min(RES - 1, Math.ceil((cx + R + half) / texel));
    const r0 = Math.max(0, Math.floor((cz - R + half) / texel));
    const r1 = Math.min(RES - 1, Math.ceil((cz + R + half) / texel));
    const cr = Math.cos(rot), sr = Math.sin(rot);
    for (let r = r0; r <= r1; r++) {
      const z = (r + 0.5) * texel - half;
      for (let c = c0; c <= c1; c++) {
        const x = (c + 0.5) * texel - half;
        const dx = x - cx, dz = z - cz;
        const lx = cr * dx + sr * dz, lz = -sr * dx + cr * dz;
        const dd = (lx / rx) * (lx / rx) + (lz / rz) * (lz / rz);
        if (dd >= (1 + softRatio) * (1 + softRatio)) continue;
        const d = Math.sqrt(dd);
        const w = 1 - smooth01((d - 1) / softRatio);
        const i = r * RES + c;
        heights[i] += (targetH - heights[i]) * w;
        if (clearForest) forest[i] *= 1 - w;
        if (clearFlower) flower[i] *= 1 - w;
        if (setField >= 0) field[i] = Math.max(field[i] * (1 - w), setField * w);
        if (bare) bareMask[i] = Math.max(bareMask[i], w);
      }
    }
  }

  // ---------- 村庄台地 ----------
  onStatus('正在规划村庄与田野…', 0.25);
  const vx = VILLAGE.x, vz = VILLAGE.z;
  let vSum = 0, vN = 0;
  for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) { vSum += sampleH(vx + (a - 2) * 30, vz + (b - 2) * 30); vN++; }
  const vH = Math.max(3.0, vSum / vN);
  const vRot = -0.45;
  stamp(vx, vz, 108, 84, vRot, vH, 0.65, { setField: 0 });
  stamp(vx, vz, 30, 24, vRot, vH, 0.45, { setField: 0, bare: true });   // 村庄中心小广场

  // ---------- 田野拼布 ----------
  {
    const cr = Math.cos(vRot), sr = Math.sin(vRot);
    const cellW = 60, cellH = 44;
    for (let r = 0; r < RES; r++) {
      const z = (r + 0.5) * texel - half;
      for (let c = 0; c < RES; c++) {
        const x = (c + 0.5) * texel - half;
        const dx = x - vx, dz = z - vz;
        if (Math.abs(dx) > 720 || Math.abs(dz) > 720) continue;
        const lx = cr * dx + sr * dz, lz = -sr * dx + cr * dz;
        const rad = Math.hypot(lx / 1.25, lz);
        if (rad > 560) continue;
        const gx = Math.floor(lx / cellW) + 1000, gz = Math.floor(lz / cellH) + 1000;
        let n = Math.imul(gx, 374761393) + Math.imul(gz, 668265263) + 911;
        n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16;
        const hv = (n >>> 0) / 4294967295;
        if (hv >= 0.74) continue;
        const fall = 1 - smooth01((rad - 380) / 170);
        if (fall <= 0) continue;
        if (Math.hypot(lx, lz) < 62) continue; // 村庄中心留给房屋
        const i = r * RES + c;
        field[i] = Math.max(field[i], fall);
        flower[i] = (hv / 0.74) * fall; // 作物品种编码进 g 通道
        forest[i] *= 1 - 0.95 * fall;
      }
    }
  }

  // ---------- 湖畔车站台地 ----------
  onStatus('正在铺设铁道与乡间小路…', 0.35);
  {
    const pA = lakeRingPoint(58.5, 1.108), pB = lakeRingPoint(60.5, 1.108);
    const ang = Math.atan2(-(pB[1] - pA[1]), pB[0] - pA[0]);   // 与站房朝向一致：长轴沿轨道
    const sh = Math.max(3.0, sampleH(STATION.x, STATION.z));
    stamp(STATION.x, STATION.z, 36, 27, ang, sh, 0.6, { setField: 0 });
    {
      // 只有站台与站房占地是裸土，其余台地照常长草
      let ox = STATION.x - LAKE.center[0], oz = STATION.z - LAKE.center[1];
      const ol = Math.hypot(ox, oz); ox /= ol; oz /= ol;
      stamp(STATION.x + ox * 14.5, STATION.z + oz * 14.5, 30, 9.5, ang, sh, 0.35, { setField: 0, bare: true });
    }
  }

  // ---------- 铁道 / 道路走廊压平 ----------
  // anchor(x,z) → 0..1：在该处保留压平前的台地高度（用于村庄街道：道路贴着台地走，不再因平滑被拉低成沟槽）
  function flattenCorridor(pts, halfW, softW, minH, opts = {}) {
    const n = pts.length;
    const orig = new Float32Array(n);
    let src = new Float32Array(n);
    for (let i = 0; i < n; i++) { orig[i] = Math.max(minH, sampleH(pts[i][0], pts[i][1])); src[i] = orig[i]; }
    for (let pass = 0; pass < 12; pass++) {
      const s2 = new Float32Array(src);
      for (let i = 1; i < n - 1; i++) s2[i] = src[i - 1] * 0.25 + src[i] * 0.5 + src[i + 1] * 0.25;
      src = s2;
    }
    if (opts.anchor) {
      for (let i = 0; i < n; i++) {
        const w = opts.anchor(pts[i][0], pts[i][1]);
        src[i] += (orig[i] - src[i]) * w;
      }
    }
    const softRatio = softW / halfW;
    for (let i = 0; i < n - 1; i++) {
      const x0 = pts[i][0], z0 = pts[i][1], x1 = pts[i + 1][0], z1 = pts[i + 1][1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const steps = Math.max(1, Math.ceil(len / (texel * 0.8)));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
        const th = src[i] * (1 - t) + src[i + 1] * t;
        stamp(x, z, halfW, halfW, 0, th, softRatio, opts);
      }
    }
  }
  flattenCorridor(railwayPolyline(), 4.0, 9.0, 2.2, { setField: 0, bare: true });
  // 村庄台地权重（与上方 stamp(…, 108, 84, vRot, …) 同一椭圆），道路进入台地后保持台地高度
  const vPadWeight = (x, z) => {
    const dx = x - vx, dz = z - vz;
    const lx = Math.cos(vRot) * dx + Math.sin(vRot) * dz, lz = -Math.sin(vRot) * dx + Math.cos(vRot) * dz;
    const d = Math.hypot(lx / 108, lz / 84);
    return 1 - smooth01((d - 1) / 0.65);
  };
  {
    const roads = roadPolylines();
    flattenCorridor(roads[0], 2.6, 5.5, 1.6, { setField: 0, bare: true, anchor: vPadWeight });
    for (let i = 1; i < roads.length; i++) flattenCorridor(roads[i], 2.6, 5.5, 1.6, { setField: 0, bare: true });
  }

  // ---------- 法线坡度 ----------
  onStatus('正在计算山体走势…', 0.5);
  const slopes = new Float32Array(count * 2);
  for (let r = 0; r < RES; r++) {
    const rm = Math.max(0, r - 1), rp = Math.min(RES - 1, r + 1);
    const rz = (rp - rm) * texel;
    for (let c = 0; c < RES; c++) {
      const cm = Math.max(0, c - 1), cp = Math.min(RES - 1, c + 1);
      const rx = (cp - cm) * texel;
      const sx = (heights[r * RES + cp] - heights[r * RES + cm]) / rx;
      const sz = (heights[rp * RES + c] - heights[rm * RES + c]) / rz;
      const k = (r * RES + c) * 2;
      slopes[k] = sx; slopes[k + 1] = sz;
    }
  }

  // ---------- 上传贴图 ----------
  const maskData = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    const j = i * 4;
    maskData[j] = Math.min(255, Math.max(0, Math.round(forest[i] * 255)));
    maskData[j + 1] = Math.min(255, Math.max(0, Math.round(flower[i] * 255)));
    maskData[j + 2] = Math.min(255, Math.max(0, Math.round(field[i] * 255)));
    maskData[j + 3] = Math.min(255, Math.round(bareMask[i] * 255));
  }
  const heightTex = new THREE.DataTexture(heights, RES, RES, THREE.RedFormat, THREE.FloatType);
  heightTex.wrapS = heightTex.wrapT = THREE.ClampToEdgeWrapping;
  heightTex.minFilter = heightTex.magFilter = THREE.LinearFilter;
  heightTex.generateMipmaps = false;
  heightTex.needsUpdate = true;

  const normalTex = new THREE.DataTexture(slopes, RES, RES, THREE.RGFormat, THREE.FloatType);
  normalTex.wrapS = normalTex.wrapT = THREE.ClampToEdgeWrapping;
  normalTex.minFilter = normalTex.magFilter = THREE.LinearFilter;
  normalTex.generateMipmaps = false;
  normalTex.needsUpdate = true;

  const maskTex = new THREE.DataTexture(maskData, RES, RES, THREE.RGBAFormat, THREE.UnsignedByteType);
  maskTex.wrapS = maskTex.wrapT = THREE.ClampToEdgeWrapping;
  maskTex.minFilter = THREE.LinearMipmapLinearFilter;
  maskTex.magFilter = THREE.LinearFilter;
  maskTex.generateMipmaps = true;
  maskTex.needsUpdate = true;

  console.log(`[world] total ${(performance.now() - t0).toFixed(0)} ms`);
  return { RES, N, texel, half, heightTex, normalTex, maskTex, heights, heightAt: sampleH, forest, flower, field, bare: bareMask, villageH: vH, villageRot: vRot };
}
