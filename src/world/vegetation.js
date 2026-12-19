import * as THREE from 'three';
import { GeoBuilder, C, makePropMaterial } from './kit.js';
import { buildLodCells, updateLodCells } from './lod.js';
import { ISLAND, WINDMILL, LAKE, VILLAGE, STATION, railwayPolyline, roadPolylines } from '../layout.js';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 针叶树：锯齿裙边的层叠树冠。detail 0/1/2 = 近/中/远
function makeConifer(detail) {
  const g = new GeoBuilder();
  const trunk = C(0x4e3c2e), trunkTop = C(0x6b5340);
  if (detail === 0) {
    g.cylinder(0, 0, 0, 0.44, 0.22, 6.0, 6, trunk, false, false, trunkTop);
    const tiers = [
      [2.3, 3.7, 4.7, 0x1f5442, 0x2f7450],
      [4.8, 3.15, 4.4, 0x225b44, 0x368055],
      [7.2, 2.6, 4.1, 0x276347, 0x3f8c5a],
      [9.5, 2.05, 3.8, 0x2d6c4c, 0x4a9860],
      [11.7, 1.5, 3.5, 0x347651, 0x58a567],
      [13.8, 0.98, 3.4, 0x3d8258, 0x6cb670],
    ];
    tiers.forEach(([y, r, h, ca, cb], i) => g.coneJag(0, y, 0, r, h, 8, C(ca), C(cb), 0.22, 0.32, i * 0.39));
  } else if (detail === 1) {
    g.cylinder(0, 0, 0, 0.44, 0.24, 5.0, 4, trunk, false, false, trunkTop);
    g.cone(0, 2.2, 0, 3.5, 6.8, 5, C(0x1f5442), null, [0, 0], C(0x30724f));
    g.cone(0, 7.0, 0, 2.4, 5.6, 5, C(0x276347), null, [0, 0], C(0x42905a));
    g.cone(0, 11.2, 0, 1.4, 6.0, 5, C(0x347651), null, [0, 0], C(0x66b26c));
  } else {
    g.coneVC(0, 1.6, 0, 3.2, 15.6, 4, C(0x225b44), C(0x5aa866), 0.4);
  }
  return g.toGeometry();
}

// 阔叶树：平滑着色的团块树冠（阔叶 / 樱花 / 红枫共用，颜色不同）
function makeBroadleaf(detail, cb, ct, trunkHex = 0x5a4434, trunkTopHex = 0x7a5c44) {
  const g = new GeoBuilder();
  const tA = C(trunkHex), tB = C(trunkTopHex);
  const B = (x, y, z, rx, ry, rz, det, seed) => g.blob(x, y, z, rx, ry, rz, cb, ct, { detail: det, jitter: 0.2, seed });
  if (detail === 0) {
    g.cylinder(0, 0, 0, 0.48, 0.30, 5.2, 6, tA, false, false, tB);
    g.beam([0.1, 3.5, 0], [2.3, 6.6, 0.7], 0.3, 0.3, tB);
    g.beam([-0.1, 3.9, 0], [-2.1, 6.9, -0.8], 0.3, 0.3, tB);
    B(0, 8.2, 0, 4.3, 3.5, 4.1, 1, 1);
    B(2.9, 7.3, 0.9, 3.0, 2.5, 2.8, 1, 2);
    B(-2.7, 7.6, -1.0, 3.1, 2.6, 2.9, 1, 3);
    B(0.3, 10.6, -0.5, 2.9, 2.4, 2.7, 1, 4);
    B(1.5, 9.5, 2.3, 2.0, 1.7, 2.0, 0, 5);
    B(-1.7, 9.2, 2.1, 1.9, 1.6, 1.9, 0, 6);
    B(0.2, 6.7, 3.1, 2.1, 1.6, 2.0, 0, 7);
  } else if (detail === 1) {
    g.cylinder(0, 0, 0, 0.48, 0.30, 5.2, 4, tA, false, false, tB);
    B(0, 8.2, 0, 4.7, 3.8, 4.4, 0, 1);
    B(0.5, 10.4, -0.3, 3.1, 2.5, 2.9, 0, 4);
  } else {
    B(0, 8.3, 0, 4.7, 4.3, 4.5, 0, 1);
  }
  return g.toGeometry();
}

function makeBush() {
  const g = new GeoBuilder();
  g.blob(0, 0.75, 0, 1.5, 1.15, 1.4, C(0x2c6e44), C(0x8ccf62), { detail: 0, jitter: 0.22, seed: 11, squash: 0.3 });
  g.blob(1.05, 0.5, 0.4, 1.0, 0.8, 0.95, C(0x30764a), C(0x9ad86a), { detail: 0, jitter: 0.22, seed: 12, squash: 0.3 });
  return g.toGeometry();
}

export function buildVegetation(world, opts = {}) {
  const { blockers = [] } = opts;
  const RES = world.RES, half = world.half, texel = world.texel;
  const forest = world.forest;
  const heightAt = world.heightAt;
  const maskAt = (x, z) => {
    const c = Math.floor((x + half) / texel), r = Math.floor((z + half) / texel);
    if (c < 0 || r < 0 || c >= RES || r >= RES) return 0;
    return forest[r * RES + c];
  };
  const slopeAt = (x, z) => {
    const e = 4;
    const dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
    const dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
    return Math.hypot(dx, dz);
  };
  const polyDist2 = (pts, x, z) => {
    let m = 1e18;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0], az = pts[i][1];
      const dx = pts[i + 1][0] - ax, dz = pts[i + 1][1] - az;
      let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - (ax + dx * t), ez = z - (az + dz * t);
      const d = ex * ex + ez * ez;
      if (d < m) m = d;
    }
    return m;
  };
  const railPts = railwayPolyline();
  const roads = roadPolylines();
  const inBlocker = (x, z, margin) => {
    for (const b of blockers) {
      const dx = x - b.x, dz = z - b.z;
      const c = Math.cos(b.rot), s = Math.sin(b.rot);
      const lx = c * dx - s * dz, lz = s * dx + c * dz;
      if (Math.abs(lx) < b.hx + margin && Math.abs(lz) < b.hz + margin) return true;
    }
    return false;
  };

  const group = new THREE.Group();
  const rnd = mulberry32(20240518);

  // ---------- 针叶林 / 阔叶林 / 灌木 ----------
  const conifers = [], broads = [], bushes = [];
  const RAIL_CLEAR2 = 30 * 30;
  const CAP_C = 56000, CAP_B = 15000, CAP_S = 6000;
  const N_TRY = 900000;
  const sm01 = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
  for (let i = 0; i < N_TRY && (conifers.length < CAP_C || broads.length < CAP_B || bushes.length < CAP_S); i++) {
    const x = (rnd() * 2 - 1) * 3350, z = (rnd() * 2 - 1) * 3350;
    const f = maskAt(x, z);
    if (f < 0.08) continue;
    if (Math.hypot(x - ISLAND.x, z - ISLAND.z) < 22.0) continue;
    {
      const dxw = x - WINDMILL.x, dzw = z - WINDMILL.z;
      const dw = Math.hypot(dxw, dzw);
      if (dw < 30) continue;
      if (dw < 86) {
        const lx = LAKE.center[0] - WINDMILL.x, lz = LAKE.center[1] - WINDMILL.z;
        const ll = Math.hypot(lx, lz);
        const along = (dxw * lx + dzw * lz) / ll;
        const perp = Math.abs(dxw * lz - dzw * lx) / ll;
        if (along > 0 && perp < 9.0) continue;
      }
    }
    if (polyDist2(railPts, x, z) < RAIL_CLEAR2) continue;
    const distL = Math.hypot(x - (-60), z - 260);
    const fall = 1 - 0.58 * sm01((distL - 1300) / 2100);
    if (rnd() > Math.pow(f, 0.5) * 1.3 * fall) continue;
    const h = heightAt(x, z);
    if (h < 2.6 || h > 920) continue;
    const sl = slopeAt(x, z);
    if (sl > 1.3) continue;
    const pBroad = Math.min(0.58, Math.max(0.05, 0.55 - h / 420 + (rnd() - 0.5) * 0.2));
    if (rnd() < 0.06 && bushes.length < CAP_S && h < 520 && sl < 0.95) {
      bushes.push([x, h, z, 0.7 + rnd() * 1.2, rnd() * 6.283]);
    } else if (rnd() < pBroad) {
      if (broads.length < CAP_B) broads.push([x, h, z, 0.75 + rnd() * 0.75, rnd() * 6.283]);
    } else {
      if (conifers.length < CAP_C) conifers.push([x, h, z, 0.75 + rnd() * 0.85, rnd() * 6.283]);
    }
  }

  // ---------- 花树与红枫：点缀在村庄、车站、风车丘与湖心岛 ----------
  const blossoms = [], maples = [];
  const accentSpots = [
    { x: VILLAGE.x, z: VILLAGE.z, r: 230, n: 110, pink: 0.5 },
    { x: STATION.x, z: STATION.z, r: 120, n: 36, pink: 0.6 },
    { x: WINDMILL.x, z: WINDMILL.z, r: 170, n: 56, pink: 0.45 },
    { x: ISLAND.x, z: ISLAND.z, r: 80, n: 30, pink: 0.85 },
  ];
  for (const sp of accentSpots) {
    let placed = 0;
    for (let i = 0; i < sp.n * 14 && placed < sp.n; i++) {
      const ang = rnd() * Math.PI * 2, rad = (0.12 + 0.88 * Math.sqrt(rnd())) * sp.r;
      const x = sp.x + Math.cos(ang) * rad, z = sp.z + Math.sin(ang) * rad;
      const h = heightAt(x, z);
      if (h < 2.8 || h > 420) continue;
      if (slopeAt(x, z) > 0.55) continue;
      if (maskAt(x, z) > 0.45) continue;
      if (polyDist2(railPts, x, z) < 9 * 9) continue;
      if (roads.some((r) => polyDist2(r, x, z) < 5 * 5)) continue;
      if (inBlocker(x, z, 3.2)) continue;
      if (Math.hypot(x - ISLAND.x, z - ISLAND.z) < 15) continue;
      if (Math.hypot(x - WINDMILL.x, z - WINDMILL.z) < 22) continue;
      if (Math.hypot(x - STATION.x, z - STATION.z) < 30) continue;   // 车站周边留空
      (rnd() < sp.pink ? blossoms : maples).push([x, h, z, 0.7 + rnd() * 0.55, rnd() * 6.283]);
      placed++;
    }
  }
  console.log('[veg] conifers', conifers.length, 'broads', broads.length, 'bushes', bushes.length, 'blossoms', blossoms.length, 'maples', maples.length);

  // ---------- 实例化（分块 + 多级细节） ----------
  const treeMat = makePropMaterial({ sway: 1, swayScale: 0.0016, translucency: 0.14, rim: 0.3, sunScale: 0.5 });
  const bushMat = makePropMaterial({ sway: 1, swayScale: 0.004, translucency: 0.1, rim: 0.2, sunScale: 0.5 });
  const treeOutline = { width: 1.3, dist: 200, color: 0x142a22, mix: 0.6, sway: 1, swayScale: 0.0016 };
  const sets = [];
  const add = (geos, mat, list, o) => {
    if (!list.length) return;
    sets.push({ cells: buildLodCells(group, geos, mat, list, { rnd, ySink: 0.15, ...o }), d0: o.d0, d1: o.d1, hide: !!o.hideFar });
  };
  const TREE = { d0: 360, d1: 1300, shadow: [true, true, false], outline: treeOutline };
  add([0, 1, 2].map(makeConifer), treeMat, conifers, TREE);
  add([0, 1, 2].map((d) => makeBroadleaf(d, C(0x2c7442), C(0x84bc52))), treeMat, broads, TREE);
  add([0, 1, 2].map((d) => makeBroadleaf(d, C(0xcf6a9e), C(0xffe0ee), 0x5a3a3c, 0x7a5050)), treeMat, blossoms, TREE);
  add([0, 1, 2].map((d) => makeBroadleaf(d, C(0xc8502a), C(0xffb84a), 0x4e362c, 0x6c4a3a)), treeMat, maples, TREE);
  add([makeBush()], bushMat, bushes, { d0: 320, d1: 620, hideFar: true, shadow: [false], outline: { width: 1.2, dist: 140, color: 0x142a22, mix: 0.6, sway: 1, swayScale: 0.004 } });

  // ---------- 树干碰撞（角色用） ----------
  const hash = new Map();
  const HC = 8;
  const put = (x, z, r) => {
    const k = Math.floor(x / HC) + '_' + Math.floor(z / HC);
    let a = hash.get(k);
    if (!a) hash.set(k, (a = []));
    a.push(x, z, r);
  };
  for (const t of conifers) put(t[0], t[2], 0.42 * t[3]);
  for (const t of broads) put(t[0], t[2], 0.46 * t[3]);
  for (const t of blossoms) put(t[0], t[2], 0.46 * t[3]);
  for (const t of maples) put(t[0], t[2], 0.46 * t[3]);
  function collide(pos, radius) {
    const cx = Math.floor(pos.x / HC), cz = Math.floor(pos.z / HC);
    let hit = false;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const a = hash.get((cx + i) + '_' + (cz + j));
      if (!a) continue;
      for (let k = 0; k < a.length; k += 3) {
        const dx = pos.x - a[k], dz = pos.z - a[k + 1], rr = a[k + 2] + radius;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          pos.x = a[k] + (dx / d) * rr; pos.z = a[k + 1] + (dz / d) * rr;
          hit = true;
        }
      }
    }
    return hit;
  }

  return {
    group,
    collide,
    update(camera) {
      for (const s of sets) updateLodCells(s.cells, camera.position, s.d0, s.d1, s.hide);
    },
    stats: { conifers: conifers.length, broads: broads.length, bushes: bushes.length, blossoms: blossoms.length, maples: maples.length },
  };
}
