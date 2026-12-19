import * as THREE from 'three';
import { GeoBuilder, C, makePropMaterial } from './kit.js';
import { buildLodCells, updateLodCells } from './lod.js';
import { railwayPolyline, roadPolylines } from '../layout.js';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeRock(detail, rx, ry, rz, seed) {
  const g = new GeoBuilder();
  g.blob(0, ry * 0.55, 0, rx, ry, rz, C(0x5d6470), C(0x9aa0aa), { detail, jitter: 0.34, seed, freq: 1.35, squash: 0.35, flat: true });
  return g.toGeometry();
}

export function buildRocks(world) {
  const heightAt = world.heightAt;
  const forest = world.forest;
  const RES = world.RES, half = world.half, texel = world.texel;
  const slopeAt = (x, z) => {
    const e = 4;
    const dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
    const dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
    return Math.hypot(dx, dz);
  };
  const forestAt = (x, z) => {
    const c = Math.floor((x + half) / texel), r = Math.floor((z + half) / texel);
    if (c < 0 || r < 0 || c >= RES || r >= RES) return 0;
    return forest[r * RES + c];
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
  const nearPath = (x, z) => polyDist2(railPts, x, z) < 9 * 9 || roads.some((r) => polyDist2(r, x, z) < 6 * 6);

  const group = new THREE.Group();
  const rnd = mulberry32(8848);
  const shapes = [[1.0, 0.72, 0.9], [1.35, 0.42, 1.0], [0.7, 1.05, 0.78]];
  const lists = [[], [], []];
  const push = (x, z, s) => {
    const h = heightAt(x, z);
    lists[Math.floor(rnd() * 3)].push([x, h - 0.05, z, s, rnd() * 6.283, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3]);
  };

  // 湖岸卵石
  for (let i = 0, n = 0; i < 80000 && n < 460; i++) {
    const x = (rnd() * 2 - 1) * 2600, z = (rnd() * 2 - 1) * 2600;
    const h = heightAt(x, z);
    if (h < -0.35 || h > 2.0) continue;
    if (slopeAt(x, z) > 0.7 || nearPath(x, z)) continue;
    if (rnd() > 0.5) continue;
    push(x, z, 0.5 + rnd() * rnd() * 2.4); n++;
  }
  // 山坡岩块（成簇）
  for (let i = 0, n = 0; i < 260000 && n < 1500; i++) {
    const x = (rnd() * 2 - 1) * 3600, z = (rnd() * 2 - 1) * 3600;
    const h = heightAt(x, z);
    if (h < 14 || h > 760) continue;
    const sl = slopeAt(x, z);
    if (sl < 0.45 || sl > 1.25) continue;
    if (Math.sin(x * 0.013 + 1.7) * Math.cos(z * 0.017 - 0.6) < 0.25) continue;
    if (nearPath(x, z)) continue;
    push(x, z, 0.8 + rnd() * rnd() * 3.6); n++;
  }
  // 草甸散石
  for (let i = 0, n = 0; i < 60000 && n < 240; i++) {
    const x = (rnd() * 2 - 1) * 2600, z = (rnd() * 2 - 1) * 2600;
    const h = heightAt(x, z);
    if (h < 6 || h > 120) continue;
    if (slopeAt(x, z) > 0.3 || forestAt(x, z) > 0.3 || nearPath(x, z)) continue;
    push(x, z, 0.6 + rnd() * 1.8); n++;
  }
  // 高山碎石
  for (let i = 0, n = 0; i < 120000 && n < 700; i++) {
    const x = (rnd() * 2 - 1) * 3800, z = (rnd() * 2 - 1) * 3800;
    const h = heightAt(x, z);
    if (h < 700 || h > 1150) continue;
    if (slopeAt(x, z) > 1.0) continue;
    push(x, z, 1.0 + rnd() * 3.5); n++;
  }

  const mat = makePropMaterial({ rim: 0.12, sunScale: 0.55 });
  const outline = { width: 1.4, dist: 150, color: 0x232838, mix: 0.5 };
  const tint = (it, c) => {
    const v = 0.86 + rnd() * 0.26;
    const warm = rnd();
    const moss = rnd() < 0.14 ? 1 : 0;
    c.setRGB(v * (0.96 + warm * 0.1 - moss * 0.16), v * (0.98 + moss * 0.06), v * (1.06 - warm * 0.12 - moss * 0.2));
  };
  const sets = [];
  for (let i = 0; i < 3; i++) {
    const [rx, ry, rz] = shapes[i];
    const geos = [makeRock(1, rx, ry, rz, 3 + i * 7), makeRock(0, rx, ry, rz, 3 + i * 7)];
    sets.push({ cells: buildLodCells(group, geos, mat, lists[i], { rnd, tint, ySink: 0.12, shadow: [true, false], outline }), d0: 200, d1: 900 });
  }
  console.log('[rocks]', lists.map((l) => l.length).join(' / '));
  return {
    group,
    update(camera) {
      for (const s of sets) updateLodCells(s.cells, camera.position, s.d0, s.d1, true);
    },
  };
}
