import * as THREE from 'three';
import { GeoBuilder, C, makePropMaterial, addOutline } from './kit.js';
import { REFLECT_LAYER } from './lod.js';
import { LAKE, ISLAND, TORII, WINDMILL, VILLAGE, STATION, lakeRingPoint, railwayPolyline, roadPolylines } from '../layout.js';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 局部坐标系放置器：局部 +x → (cos r, -sin r)，局部 +z → (sin r, cos r)
function placer(gb, ox, oy, oz, rot = 0) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const X = (x, z) => ox + c * x + s * z;
  const Z = (x, z) => oz - s * x + c * z;
  const P = (x, y, z) => [X(x, z), oy + y, Z(x, z)];
  return {
    P, X, Z, oy, rot, gb,
    box: (x, y, z, sx, sy, sz, col, ry = 0, top = null) => gb.box(X(x, z), oy + y, Z(x, z), sx, sy, sz, col, ry + rot, top),
    cyl: (x, y0, z, r0, r1, h, segs, col, capTop = true, capBot = false, top = null) => gb.cylinder(X(x, z), oy + y0, Z(x, z), r0, r1, h, segs, col, capTop, capBot, top),
    cone: (x, y0, z, r, h, segs, col, tipCol = null, tipOff = [0, 0], top = null) => gb.cone(X(x, z), oy + y0, Z(x, z), r, h, segs, col, tipCol, [c * tipOff[0] + s * tipOff[1], -s * tipOff[0] + c * tipOff[1]], top),
    icosa: (x, y, z, rx, ry, rz, col, top = null, jit = 0, seed = 1) => gb.icosa(X(x, z), oy + y, Z(x, z), rx, ry, rz, col, top, jit, seed),
  };
}

// 带厚度的屋面板：A,B,C,D 为屋面四角（局部坐标，俯视逆时针），rows > 0 时屋面分成瓦垄色带
function slab(gb, pl, A, B, Cc, D, thick, colTop, colUnder, colEdge, rows = 0, colAlt = null) {
  const map = (p, dy = 0) => pl.P(p[0], p[1] + dy, p[2]);
  const A2 = map(A, -thick), B2 = map(B, -thick), C2 = map(Cc, -thick), D2 = map(D, -thick);
  if (rows > 1) {
    const L = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
    for (let r = 0; r < rows; r++) {
      const t0 = r / rows, t1 = (r + 1) / rows;
      gb.quad(map(L(A, D, t0)), map(L(B, Cc, t0)), map(L(B, Cc, t1)), map(L(A, D, t1)), r % 2 ? colTop : colAlt);
    }
  } else gb.quad(map(A), map(B), map(Cc), map(D), colTop);
  gb.quad(D2, C2, B2, A2, colUnder);
  gb.quad(A2, B2, map(B), map(A), colEdge);
  gb.quad(B2, C2, map(Cc), map(B), colEdge);
  gb.quad(C2, D2, map(D), map(Cc), colEdge);
  gb.quad(D2, A2, map(A), map(D), colEdge);
}

// 人字屋顶：两面带厚度的坡板 + 山墙 + 屋脊
function roofGable(gb, pl, y, w, d, h, colRoof, colGable, overhang = 0.45, thick = 0.16, rows = 0, colTrim = null) {
  const W = w / 2 + overhang, D = d / 2 + overhang;
  const alt = colRoof.clone().multiplyScalar(0.86);
  const under = colRoof.clone().multiplyScalar(0.5);
  const edge = colTrim || under;
  slab(gb, pl, [-W, y, D], [W, y, D], [W, y + h, 0], [-W, y + h, 0], thick, colRoof, under, edge, rows, alt);
  slab(gb, pl, [W, y, -D], [-W, y, -D], [-W, y + h, 0], [W, y + h, 0], thick, colRoof, under, edge, rows, alt);
  const w2 = w / 2, d2 = d / 2;
  const yE = y + h * (1 - d2 / D) - thick, yR = y + h - thick;
  for (const s of [1, -1]) {
    const x = s * w2;
    const a = pl.P(x, y, d2), b = pl.P(x, y, -d2), c = pl.P(x, yR, 0);
    const e = pl.P(x, yE, d2), f = pl.P(x, yE, -d2);
    if (s > 0) { gb.tri(a, b, c, colGable); gb.tri(a, c, e, colGable); gb.tri(b, f, c, colGable); }
    else { gb.tri(b, a, c, colGable); gb.tri(c, a, e, colGable); gb.tri(f, b, c, colGable); }
  }
  gb.box(pl.X(0, 0), pl.oy + y + h + 0.03, pl.Z(0, 0), w + overhang * 2 + 0.12, 0.22, 0.36, colRoof.clone().multiplyScalar(0.7), pl.rot || 0);
}

function rotZBox(gb, cx, cy, cz, sx, sy, sz, ang, color) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  const P = (x, y, z) => [cx + c * x - s * y, cy + s * x + c * y, cz + z];
  gb.hexa(P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(-hx, hy, -hz),
    P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz), color);
}

function polylineSampler(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[cum.length - 1];
  return {
    total,
    at(d) {
      d = Math.max(0, Math.min(total, d));
      let i = 0;
      while (i < cum.length - 2 && cum[i + 1] < d) i++;
      const seg = cum[i + 1] - cum[i] || 1;
      const t = (d - cum[i]) / seg;
      const x0 = pts[i][0], z0 = pts[i][1], x1 = pts[i + 1][0], z1 = pts[i + 1][1];
      return { x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, tx: (x1 - x0) / seg, tz: (z1 - z0) / seg };
    },
  };
}

// 小舟：参数化船体（龙骨→舭→舷缘的曲面外壳 + 内壳 + 艉板 + 座板），船头指向本地 +x
function makeBoatGeometry(hullHex, trimHex, woodHex) {
  const hull = C(hullHex), hullD = C(hullHex).multiplyScalar(0.6), trim = C(trimHex), wood = C(woodHex);
  const inner = C(0xc9a97a), innerD = C(0xa7875c), inside = C(0xb39268);
  const gb = new GeoBuilder();
  const N = 10, L = 4.2, x0 = -2.1;
  const sec = (t) => {
    const x = x0 + L * t;
    const s = Math.sin(Math.PI * (0.10 + 0.90 * t));
    const w = 0.66 * Math.pow(Math.max(s, 0), 0.62) * (0.66 + 0.34 * t);
    const yg = 0.40 + 0.26 * Math.pow(t, 2.2);
    const yk = -0.20 * Math.pow(Math.max(Math.sin(Math.PI * (0.16 + 0.84 * t)), 0), 0.7) + 0.09 * Math.pow(t, 3.0);
    const ym = yk + (yg - yk) * 0.32;
    return { x, w, yg, yk, ym };
  };
  const S = [];
  for (let i = 0; i <= N; i++) S.push(sec(i / N));
  const side = (a, b, y) => {
    const K0 = [a.x, a.yk, 0], K1 = [b.x, b.yk, 0];
    const B0 = [a.x, a.ym, y * a.w * 0.76], B1 = [b.x, b.ym, y * b.w * 0.76];
    const G0 = [a.x, a.yg, y * a.w], G1 = [b.x, b.yg, y * b.w];
    const I0 = [a.x, a.yg, y * Math.max(a.w - 0.075, 0)], I1 = [b.x, b.yg, y * Math.max(b.w - 0.075, 0)];
    const C0 = [a.x, a.ym + 0.045, y * Math.max(a.w * 0.76 - 0.065, 0)], C1 = [b.x, b.ym + 0.045, y * Math.max(b.w * 0.76 - 0.065, 0)];
    const F0 = [a.x, a.yk + 0.085, 0], F1 = [b.x, b.yk + 0.085, 0];
    gb.quad(K0, K1, B1, B0, hullD);
    gb.quad(B0, B1, G1, G0, hull);
    gb.quad(G0, G1, I1, I0, trim);
    gb.quad(I0, I1, C1, C0, inner);
    gb.quad(C0, C1, F1, F0, innerD);
  };
  for (let i = 0; i < N; i++) { side(S[i], S[i + 1], 1); side(S[i], S[i + 1], -1); }
  const a = S[0];
  gb.quad([a.x, a.yk, 0], [a.x, a.ym, a.w * 0.76], [a.x, a.ym, -a.w * 0.76], [a.x, a.yk, 0], hullD);
  gb.quad([a.x, a.ym, a.w * 0.76], [a.x, a.yg, a.w], [a.x, a.yg, -a.w], [a.x, a.ym, -a.w * 0.76], hull);
  gb.quad([a.x, a.yg, a.w], [a.x, a.yg, a.w - 0.075], [a.x, a.yg, -(a.w - 0.075)], [a.x, a.yg, -a.w], trim);
  gb.quad([a.x + 0.03, a.yg, a.w - 0.075], [a.x + 0.03, a.ym + 0.045, a.w * 0.76 - 0.065], [a.x + 0.03, a.ym + 0.045, -(a.w * 0.76 - 0.065)], [a.x + 0.03, a.yg, -(a.w - 0.075)], inside);
  const e = S[N];
  gb.box(e.x - 0.03, (e.yg + e.yk) / 2 + 0.02, 0, 0.13, e.yg - e.yk + 0.06, 0.13, trim);
  const seat = (t, wMul, dep) => { const q = sec(t); gb.box(q.x, q.yg - dep, 0, 0.28, 0.05, q.w * wMul, wood, 0, inner); };
  seat(0.36, 1.9, 0.13); seat(0.66, 1.86, 0.13);
  { const q = sec(0.10); gb.box(q.x, q.yg - 0.09, 0, 0.44, 0.05, q.w * 1.88, wood, 0, inner); }
  { const q = sec(0.87); gb.box(q.x, q.yg - 0.11, 0, 0.36, 0.05, q.w * 1.7, wood, 0, inner); }
  // 船桨
  gb.beam([-0.4, 0.62, 0.3], [1.5, 0.52, 0.42], 0.05, 0.05, wood);
  gb.box(1.62, 0.51, 0.43, 0.5, 0.03, 0.16, wood);
  return gb.toGeometry();
}

// 民居：石基 + 木构架白墙 + 瓦垄屋顶 + 门窗（正立面朝本地 +z）
function buildHouse(p, g, w, d, floors, wallC, roofC, shutterC, rnd) {
  const H = floors === 2 ? 5.4 : 3.0;
  const y0 = 0.2;
  const wallD = wallC.clone().multiplyScalar(0.86);
  const timber = C(0x6b4a34), trim = C(0xf2ecde), stone = C(0x9a958c), stoneT = C(0xb0aba1);
  const glass = C(0x8fb8de), glowC = C(0xfff0c8);
  const fz = d / 2, fx = w / 2;
  p.box(0, -0.5, 0, w + 0.5, 1.4, d + 0.5, stone, 0, stoneT);
  p.box(0, y0 + H / 2, 0, w, H, d, wallC, 0, wallD);
  // 木构架：角柱 + 腰枋
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box(sx * fx, y0 + H / 2, sz * fz, 0.26, H, 0.26, timber);
  const rails = floors === 2 ? [y0 + 0.1, y0 + 2.85, y0 + H - 0.1] : [y0 + 0.1, y0 + H - 0.1];
  for (const yy of rails) {
    for (const sz of [-1, 1]) p.box(0, yy, sz * (fz + 0.02), w + 0.26, 0.2, 0.1, timber);
    for (const sx of [-1, 1]) p.box(sx * (fx + 0.02), yy, 0, 0.1, 0.2, d + 0.26, timber);
  }
  roofGable(p.gb, p, y0 + H, w, d, 1.5 + w * 0.12, roofC, wallD, 0.62, 0.18, 6, trim);
  // 烟囱
  if (rnd() < 0.65) {
    const cx = w * 0.24, cz = -d * 0.14, top = y0 + H + 2.7;
    p.box(cx, y0 + H + 1.3, cz, 0.6, 2.6, 0.6, C(0x8f867e));
    p.box(cx, top + 0.06, cz, 0.8, 0.16, 0.8, C(0x6f6862));
    p.cyl(cx, top + 0.14, cz, 0.16, 0.14, 0.3, 6, C(0xa8583c));
  }
  const win = (ox, yy, box) => {
    const zz = fz + 0.02;
    p.box(ox, yy, zz, 1.34, 1.44, 0.08, trim);
    p.box(ox, yy, zz + 0.03, 1.1, 1.2, 0.08, glass);
    g.box(ox, yy, zz + 0.055, 1.04, 1.14, 0.04, glowC);
    p.box(ox, yy, zz + 0.07, 0.07, 1.2, 0.08, trim);
    p.box(ox, yy, zz + 0.07, 1.1, 0.07, 0.08, trim);
    p.box(ox, yy - 0.78, zz + 0.1, 1.52, 0.1, 0.26, trim);
    if (box) {
      p.box(ox, yy - 0.6, zz + 0.24, 1.34, 0.24, 0.3, C(0x8a5a3c));
      const fc = [0xff8fa8, 0xffd45e, 0xffffff, 0xc79bff][Math.floor(rnd() * 4)];
      for (const k of [-0.42, 0, 0.42]) p.icosa(ox + k, yy - 0.42, zz + 0.24, 0.2, 0.16, 0.18, C(0x3f8a4a), C(fc), 0.2, 3);
    } else {
      for (const k of [-0.82, 0.82]) p.box(ox + k, yy, zz + 0.03, 0.3, 1.4, 0.06, shutterC);
    }
  };
  const nW = Math.max(2, Math.floor(w / 3.4));
  const doorK = Math.floor(nW / 2);
  for (let k = 0; k < nW; k++) {
    const ox = -w / 2 + (k + 0.5) * (w / nW);
    if (k === doorK) {
      p.box(ox, y0 + 1.15, fz + 0.03, 1.36, 2.3, 0.1, timber);
      p.box(ox, y0 + 1.1, fz + 0.06, 1.06, 2.1, 0.1, C(0x7a5236));
      p.box(ox + 0.36, y0 + 1.05, fz + 0.13, 0.08, 0.08, 0.06, C(0xe8c86a));
      p.box(ox, y0 + 0.02, fz + 0.45, 1.8, 0.2, 0.8, stoneT);
      p.box(ox, y0 + 2.45, fz + 0.36, 1.9, 0.1, 0.8, roofC.clone().multiplyScalar(0.7));
      p.box(ox - 0.88, y0 + 2.08, fz + 0.2, 0.24, 0.06, 0.24, C(0x2e333a));
      g.box(ox - 0.88, y0 + 1.9, fz + 0.2, 0.16, 0.26, 0.16, glowC);
    } else {
      win(ox, y0 + 1.55, rnd() < 0.45);
      if (floors === 2) win(ox, y0 + 4.1, false);
    }
  }
  for (const sx of [-1, 1]) {
    const xx = sx * (fx + 0.02);
    p.box(xx, y0 + 1.6, 0, 0.08, 1.3, 1.2, trim);
    p.box(xx + sx * 0.03, y0 + 1.6, 0, 0.08, 1.08, 0.98, glass);
    g.box(xx + sx * 0.055, y0 + 1.6, 0, 0.04, 1.0, 0.9, glowC);
    p.box(xx + sx * 0.07, y0 + 1.6, 0, 0.08, 1.08, 0.07, trim);
  }
}

export function buildProps(world) {
  const heightAt = world.heightAt;
  const group = new THREE.Group();
  const rnd = mulberry32(90210);

  const staticGB = new GeoBuilder();   // 建筑与立体道具（带描边）
  const flatGB = new GeoBuilder();     // 贴地的道路/轨道（不描边）
  const glowGB = new GeoBuilder();     // 玻璃与灯
  const blockers = [];                 // 植被避让：{x, z, hx, hz, rot}
  const colliders = [];                // 角色碰撞（盒）：{x, z, hx, hz, rot}
  const platforms = [];                // 可行走平台：{x, z, hx, hz, rot, top}
  const circles = [];                  // 角色碰撞（圆柱）：{x, z, r}

  const railLine = railwayPolyline();
  const railSampler = polylineSampler(railLine);
  const roads = roadPolylines();
  const glowC = C(0xfff0c8);

  // ============ 湖中鸟居 ============
  {
    const h0 = heightAt(TORII.x, TORII.z);
    const rot = -0.38;
    const pl = placer(staticGB, TORII.x, h0 + 0.6, TORII.z, rot);
    const verm = C(0xd6452a), vermD = C(0xb0321c), black = C(0x2b2a32);
    for (const px of [-3.3, 3.3]) {
      pl.cyl(px, -4.5, 0, 0.78, 0.70, 1.9, 10, black, true);
      pl.cyl(px, -2.8, 0, 0.62, 0.52, 12.2, 10, vermD, true, false, verm);
      circles.push({ x: pl.X(px, 0), z: pl.Z(px, 0), r: 0.75 });
    }
    pl.box(0, 7.6, 0, 10.4, 0.65, 0.5, verm);
    pl.box(0, 10.15, 0, 12.4, 0.75, 0.85, verm);
    pl.box(0, 11.05, 0, 13.6, 0.72, 1.15, black);
    pl.box(0, 11.75, 0, 11.0, 0.5, 1.0, black);
    pl.box(0, 12.25, 0, 4.2, 0.55, 1.05, black);
    pl.box(0, 9.1, 0, 1.3, 1.5, 0.3, C(0x2b2a32));
    pl.box(0, 9.1, 0.17, 1.0, 1.15, 0.06, C(0xe8c86a));
    // 注连绳与纸垂
    pl.box(0, 7.15, 0.3, 6.4, 0.14, 0.14, C(0xe9e2c8));
    for (const px of [-2.2, -0.75, 0.75, 2.2]) pl.box(px, 6.8, 0.32, 0.26, 0.6, 0.03, C(0xfafafa));
  }

  // ============ 湖心岛神社 ============
  {
    const ih = heightAt(ISLAND.x, ISLAND.z);
    const pl = placer(staticGB, ISLAND.x, ih, ISLAND.z, 0.5);
    const stone = C(0xa8a49c), stoneD = C(0x8a8780), wood = C(0x8a4a30), woodD = C(0x6e3826), roofC = C(0x3b4450);
    pl.box(0, 0.25, 0, 5.6, 0.5, 4.8, stoneD);
    pl.box(0, 0.75, 0, 4.4, 0.5, 3.8, stone);
    pl.box(0, 2.0, 0, 2.6, 2.0, 2.4, wood, 0, woodD);
    pl.box(0, 3.05, 0, 2.9, 0.25, 2.7, woodD);
    roofGable(staticGB, pl, 3.55, 3.4, 3.2, 1.25, roofC, woodD, 0.55);
    pl.box(0, 1.35, 1.24, 0.8, 1.2, 0.08, C(0x3a2a22));
    // 赛钱箱
    pl.box(0, 0.9, 2.0, 1.0, 0.5, 0.6, woodD, 0, wood);
    for (const px of [-2.6, 2.6]) {
      pl.cyl(px, 0.5, 2.3, 0.22, 0.18, 1.1, 6, stone, true);
      pl.box(px, 1.85, 2.3, 0.52, 0.5, 0.52, stone);
      pl.cone(px, 2.1, 2.3, 0.46, 0.42, 4, stoneD);
    }
    const gl = placer(glowGB, ISLAND.x, ih, ISLAND.z, 0.5);
    for (const px of [-2.6, 2.6]) gl.box(px, 1.85, 2.58, 0.26, 0.3, 0.06, C(0xffd890));
    // 小码头
    pl.box(0, 0.9, -4.2, 1.6, 0.14, 5.4, C(0x8b6a48));
    for (const pz of [-2.2, -4.2, -6.2]) for (const px of [-0.72, 0.72]) pl.cyl(px, -2.0, pz, 0.11, 0.11, 2.95, 5, C(0x6a4e36), true);
    platforms.push({ x: pl.X(0, -4.2), z: pl.Z(0, -4.2), hx: 0.8, hz: 2.7, rot: 0.5, top: ih + 0.97 });
    blockers.push({ x: ISLAND.x, z: ISLAND.z, hx: 2.9, hz: 2.5, rot: 0.5 });
    colliders.push({ x: ISLAND.x, z: ISLAND.z, hx: 2.9, hz: 2.5, rot: 0.5 });
  }

  // ============ 湖畔车站 ============
  let stRot = 0, stY = 0;
  {
    const stA = lakeRingPoint(57.5, 1.102), stB = lakeRingPoint(61.5, 1.102);
    let tx = stB[0] - stA[0], tz = stB[1] - stA[1];
    const l = Math.hypot(tx, tz); tx /= l; tz /= l;
    let rot = Math.atan2(-tz, tx);
    const s = Math.sin(rot), c = Math.cos(rot);
    const zDir = [s, c];
    const toLake = [LAKE.center[0] - STATION.x, LAKE.center[1] - STATION.z];
    if (zDir[0] * toLake[0] + zDir[1] * toLake[1] < 0) rot += Math.PI;
    const sy = Math.max(2.6, heightAt(STATION.x, STATION.z));
    stRot = rot; stY = sy;
    const pl = placer(staticGB, STATION.x, sy, STATION.z, rot);
    const gl = placer(glowGB, STATION.x, sy, STATION.z, rot);
    const wall = C(0xe6dcc6), wallD = C(0xcfc4ac), roofC = C(0x37606e), roofD = C(0x2c4f5a), wood = C(0x8a6142), plat = C(0xb4ac9c), platD = C(0x9c9586);
    const timber = C(0x6b4a34), trim = C(0xf2ecde), glass = C(0x8fb8de);
    // 站台贴着轨道（轨道在本地 z≈-5.3），站房在站台的陆侧
    const PZ = -10.3, BZ = -17.1;
    const bp = placer(staticGB, pl.X(0, BZ), sy, pl.Z(0, BZ), rot);
    const bg = placer(glowGB, pl.X(0, BZ), sy, pl.Z(0, BZ), rot);
    pl.box(0, 0.45, PZ, 50, 0.9, 5.4, platD, 0, plat);
    pl.box(0, 0.92, PZ + 2.3, 50, 0.04, 0.35, C(0xe8c24a));
    pl.box(0, 0.92, PZ - 2.6, 50, 0.04, 0.12, C(0xf2ecde));
    // 站房
    bp.box(0, 2.4, 0, 15, 4.8, 7.4, wall, 0, wallD);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bp.box(sx * 7.5, 2.4, sz * 3.7, 0.28, 4.8, 0.28, timber);
    bp.box(0, 4.7, 3.72, 15.3, 0.22, 0.1, timber);
    bp.box(0, 0.3, 3.72, 15.3, 0.22, 0.1, timber);
    roofGable(staticGB, bp, 4.8, 15.4, 8.0, 2.6, roofC, wood, 0.7, 0.18, 7, trim);
    bp.box(0, 1.5, 3.75, 2.2, 3.0, 0.12, timber);
    bp.box(0, 1.45, 3.80, 1.8, 2.8, 0.12, C(0x7a5236));
    bp.box(0, 3.2, 3.8, 3.6, 0.4, 0.16, wood);
    for (const wx of [-4.6, 4.6]) {
      bp.box(wx, 2.7, 3.73, 2.0, 1.7, 0.08, trim);
      bp.box(wx, 2.7, 3.76, 1.76, 1.46, 0.08, glass);
      bg.box(wx, 2.7, 3.81, 1.7, 1.4, 0.04, glowC);
      bp.box(wx, 2.7, 3.84, 0.08, 1.46, 0.08, trim);
      bp.box(wx, 2.7, 3.84, 1.76, 0.08, 0.08, trim);
      bp.box(wx, 1.78, 3.84, 2.2, 0.1, 0.26, trim);
    }
    // 站牌
    pl.box(-9.5, 2.2, PZ - 2.2, 0.14, 2.6, 0.14, wood);
    pl.box(-9.5, 3.2, PZ - 2.2, 2.6, 0.7, 0.1, C(0xf2ecde));
    pl.box(-9.5, 3.42, PZ - 2.2, 2.6, 0.1, 0.12, C(0x37606e));
    // 钟楼小塔
    {
      const tp = placer(staticGB, bp.X(5.2, 0), sy, bp.Z(5.2, 0), rot);
      tp.box(0, 6.2, 0, 2.6, 2.6, 2.6, wall, 0, wallD);
      roofGable(staticGB, tp, 7.5, 2.8, 2.8, 1.4, roofD, wood, 0.35);
      tp.box(0, 6.2, 1.33, 1.2, 1.2, 0.08, C(0xf5f2e8));
      tp.box(0, 6.2, 1.38, 0.08, 0.7, 0.04, C(0x2e333a));
      tp.box(0.16, 6.3, 1.38, 0.4, 0.08, 0.04, C(0x2e333a));
    }
    // 站台雨棚
    for (const px of [-17, -5, 7, 19]) {
      pl.cyl(px, 0.9, PZ - 0.5, 0.16, 0.14, 3.6, 6, wood, true);
      pl.box(px, 4.3, PZ - 0.5, 0.5, 0.5, 0.5, timber);
    }
    pl.box(1, 4.55, PZ + 0.1, 42, 0.22, 5.0, roofC, 0, roofD);
    pl.box(1, 4.72, PZ + 0.1, 42, 0.12, 1.2, roofD);
    // 长椅
    for (const bx of [-10, 3, 14]) {
      pl.box(bx, 1.35, PZ - 1.7, 2.4, 0.12, 0.55, wood);
      pl.box(bx, 1.65, PZ - 1.94, 2.4, 0.5, 0.1, wood);
      for (const k of [-1.0, 1.0]) pl.box(bx + k, 1.1, PZ - 1.7, 0.1, 0.5, 0.5, timber);
    }
    // 站台灯
    for (const lx of [-14, 0, 14]) {
      pl.cyl(lx, 0.9, PZ + 2.1, 0.09, 0.07, 3.4, 5, C(0x3a3f46), true);
      pl.box(lx, 4.35, PZ + 2.1, 0.42, 0.5, 0.42, C(0x2e333a));
      gl.box(lx, 4.32, PZ + 2.1, 0.34, 0.36, 0.34, glowC);
    }
    platforms.push({ x: pl.X(0, PZ), z: pl.Z(0, PZ), hx: 25, hz: 2.7, rot, top: sy + 0.9 });
    blockers.push({ x: bp.X(0, 0), z: bp.Z(0, 0), hx: 7.9, hz: 4.1, rot });
    colliders.push({ x: bp.X(0, 0), z: bp.Z(0, 0), hx: 7.9, hz: 4.1, rot });
  }

  // ============ 铁道 ============
  {
    const raw = railLine;
    const pts = [];
    for (let i = 0; i < raw.length - 1; i++) {
      const [x0, z0] = raw[i], [x1, z1] = raw[i + 1];
      const l = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.ceil(l / 10));
      for (let k = 0; k < n; k++) pts.push([x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n]);
    }
    pts.push(raw[raw.length - 1]);
    const yFn = (x, z) => heightAt(x, z);
    flatGB.ribbon(pts, 2.9, 0.12, yFn, C(0x89827a));
    flatGB.ribbon(pts, 1.45, 0.17, yFn, C(0x54443a));
    for (const off of [-0.72, 0.72]) {
      const rp = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        let tx = b[0] - a[0], tz = b[1] - a[1];
        const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
        rp.push([pts[i][0] - tz * off, pts[i][1] + tx * off]);
      }
      flatGB.ribbon(rp, 0.075, 0.26, yFn, C(0x9aa2ac));
    }
    // 电线杆与下垂的电线
    const poleC = C(0x5a4636), wireC = C(0x23262b);
    let prev = null;
    for (let s = 30; s < railSampler.total - 20; s += 46) {
      const q = railSampler.at(s);
      let nx = -q.tz, nz = q.tx;
      if ((q.x - LAKE.center[0]) * nx + (q.z - LAKE.center[1]) * nz < 0) { nx = -nx; nz = -nz; }
      const px = q.x + nx * 7.2, pz = q.z + nz * 7.2, py = heightAt(px, pz);
      if (Math.hypot(px - STATION.x, pz - STATION.z) < 30) { prev = null; continue; }
      staticGB.cylinder(px, py - 0.3, pz, 0.16, 0.11, 9.6, 6, poleC, true);
      staticGB.beam([px - q.tx * 1.0, py + 8.6, pz - q.tz * 1.0], [px + q.tx * 1.0, py + 8.6, pz + q.tz * 1.0], 0.12, 0.12, poleC);
      circles.push({ x: px, z: pz, r: 0.22 });
      const cur = [[px - q.tx * 0.9, py + 8.55, pz - q.tz * 0.9], [px + q.tx * 0.9, py + 8.55, pz + q.tz * 0.9]];
      if (prev) {
        for (let w = 0; w < 2; w++) {
          const a = prev[w], b = cur[w];
          const segs = 6;
          for (let k = 0; k < segs; k++) {
            const t0 = k / segs, t1 = (k + 1) / segs;
            const pt = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 1.1 * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
            staticGB.beam(pt(t0), pt(t1), 0.035, 0.035, wireC);
          }
        }
      }
      prev = cur;
    }
  }

  // ============ 道路 ============
  for (const road of roads) {
    const pts = [];
    for (let i = 0; i < road.length - 1; i++) {
      const [x0, z0] = road[i], [x1, z1] = road[i + 1];
      const l = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.ceil(l / 9));
      for (let k = 0; k < n; k++) pts.push([x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n]);
    }
    pts.push(road[road.length - 1]);
    flatGB.ribbon(pts, 2.1, 0.09, (x, z) => heightAt(x, z), C(0xb3a288));
  }

  // ============ 村庄 ============
  {
    const VH = world.villageH;
    const rs = polylineSampler(roads[0]);
    let sMid = 0, best = 1e9;
    for (let s = 0; s <= rs.total; s += 2) {
      const q = rs.at(s);
      const d = Math.hypot(q.x - VILLAGE.x, q.z - VILLAGE.z);
      if (d < best) { best = d; sMid = s; }
    }
    const roadAt = (s) => {
      const q = rs.at(s);
      let nx = q.tz, nz = -q.tx;
      if ((q.x - LAKE.center[0]) * nx + (q.z - LAKE.center[1]) * nz < 0) { nx = -nx; nz = -nz; }
      return { x: q.x, z: q.z, nx, nz, tx: q.tx, tz: q.tz };
    };
    const distLine = (x, z, line) => {
      let m = 1e9;
      for (let i = 0; i < line.length - 1; i++) {
        const ax = line[i][0], az = line[i][1];
        const dx = line[i + 1][0] - ax, dz = line[i + 1][1] - az;
        let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = x - (ax + dx * t), ez = z - (az + dz * t);
        const d = ex * ex + ez * ez;
        if (d < m) m = d;
      }
      return Math.sqrt(m);
    };
    const placed = [];
    const inPlaced = (x, z, m) => {
      for (const b of placed) {
        const dx = x - b.x, dz = z - b.z;
        const c = Math.cos(b.rot), s = Math.sin(b.rot);
        if (Math.abs(c * dx - s * dz) < b.w / 2 + m && Math.abs(s * dx + c * dz) < b.d / 2 + m) return true;
      }
      return false;
    };
    const overlap = (a, b, pad) => {
      const ca = Math.cos(a.rot), sa = Math.sin(a.rot), cb = Math.cos(b.rot), sb = Math.sin(b.rot);
      const ahx = a.w / 2 + 0.55, ahz = a.d / 2 + 0.55, bhx = b.w / 2 + 0.55, bhz = b.d / 2 + 0.55;
      const dx = b.x - a.x, dz = b.z - a.z;
      for (const [ux, uz] of [[ca, -sa], [sa, ca], [cb, -sb], [sb, cb]]) {
        const ra = ahx * Math.abs(ca * ux - sa * uz) + ahz * Math.abs(sa * ux + ca * uz);
        const rb = bhx * Math.abs(cb * ux - sb * uz) + bhz * Math.abs(sb * ux + cb * uz);
        if (Math.abs(dx * ux + dz * uz) > ra + rb + pad) return false;
      }
      return true;
    };
    const siteOK = (wx, wz, rot, w, d) => {
      if (Math.hypot(wx - STATION.x, wz - STATION.z) < 68) return false;   // 车站周边留空
      const c = Math.cos(rot), s = Math.sin(rot);
      const px = w / 2 + 0.7, pz = d / 2 + 0.7;
      let hMin = 1e9, hMax = -1e9;
      for (const [u, v] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = wx + c * u * px + s * v * pz, z = wz - s * u * px + c * v * pz;
        const h = heightAt(x, z);
        if (h < hMin) hMin = h;
        if (h > hMax) hMax = h;
        for (const rd of roads) if (distLine(x, z, rd) < 2.1 + 1.2) return false;
        if (distLine(x, z, railLine) < 6.5) return false;
      }
      if (hMax - hMin > 0.45 || Math.abs(hMax - VH) > 0.4) return false;
      const cand = { x: wx, z: wz, rot, w, d };
      for (const b of placed) if (overlap(cand, b, 0.6)) return false;
      return true;
    };
    const houses = [];
    const addRow = (o) => {
      let s = sMid + o.from + rnd() * 2.5;
      const sEnd = sMid + o.to;
      while (true) {
        const w = o.wA + rnd() * (o.wB - o.wA);
        const half = w / 2 + 0.8;
        const cs = s + half;
        if (cs + half > sEnd) break;
        s += w + 1.5 + o.gapA + rnd() * (o.gapB - o.gapA);
        if (rnd() < o.skip) continue;
        if (o.plaza && Math.abs(cs - sMid) < o.plaza) continue;
        const d = 5.4 + rnd() * 2.0;
        const floors = rnd() < 0.28 ? 2 : 1;
        const jit = (rnd() - 0.5) * 0.07;
        const q = roadAt(cs);
        const lat = o.latA + rnd() * (o.latB - o.latA);
        const wx = q.x + q.nx * lat, wz = q.z + q.nz * lat;
        const rot = (lat > 0 ? Math.atan2(-q.nx, -q.nz) : Math.atan2(q.nx, q.nz)) + jit;
        if (!siteOK(wx, wz, rot, w, d)) continue;
        const h = { x: wx, z: wz, rot, w, d, floors };
        houses.push(h); placed.push(h);
      }
    };
    addRow({ from: -98, to: 101, latA: 8.7, latB: 10.2, wA: 8.2, wB: 12.0, gapA: 2.8, gapB: 4.6, skip: 0.0, plaza: 12.5 });
    addRow({ from: -92, to: 100, latA: 22.5, latB: 25.5, wA: 7.6, wB: 11.4, gapA: 2.8, gapB: 5.0, skip: 0.10 });
    addRow({ from: -96, to: 93, latA: 39.0, latB: 43.0, wA: 7.2, wB: 10.4, gapA: 3.5, gapB: 6.5, skip: 0.50 });
    addRow({ from: -86, to: 98, latA: -10.3, latB: -8.9, wA: 7.8, wB: 11.2, gapA: 3.0, gapB: 5.2, skip: 0.20 });
    addRow({ from: -74, to: 90, latA: -27.0, latB: -24.0, wA: 7.4, wB: 10.2, gapA: 3.5, gapB: 6.0, skip: 0.60 });

    // 小广场钟塔
    {
      const q = roadAt(sMid);
      const twx = q.x + q.nx * 12.8, twz = q.z + q.nz * 12.8, trot = Math.atan2(-q.nx, -q.nz);
      placed.push({ x: twx, z: twz, rot: trot, w: 3.0, d: 3.0 });
      const gy = heightAt(twx, twz);
      const p = placer(staticGB, twx, gy, twz, trot);
      const g = placer(glowGB, twx, gy, twz, trot);
      const stone = C(0x9a958c), stoneT = C(0xa8a39a), timber = C(0x6b4a34);
      p.box(0, 0.15, 0, 3.9, 0.5, 3.9, stone, 0, stoneT);
      p.box(0, 4.0, 0, 3.0, 8.0, 3.0, C(0xefe6d2), 0, C(0xdcd2bc));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box(sx * 1.5, 4.0, sz * 1.5, 0.24, 8.0, 0.24, timber);
      for (const yy of [0.5, 3.3, 5.2, 7.9]) for (const s of [-1, 1]) { p.box(0, yy, s * 1.52, 3.2, 0.2, 0.1, timber); p.box(s * 1.52, yy, 0, 0.1, 0.2, 3.2, timber); }
      roofGable(staticGB, p, 8.0, 3.0, 3.0, 1.9, C(0x3a5670), C(0x8a6142), 0.35, 0.16, 4, C(0xf2ecde));
      p.box(0, 6.3, 1.52, 1.25, 1.25, 0.08, C(0xf7f4ea));
      p.box(0, 6.3, 1.56, 0.16, 0.9, 0.04, C(0x2e333a));
      p.box(0.22, 6.3, 1.56, 0.5, 0.14, 0.04, C(0x2e333a));
      p.box(0, 1.3, 1.53, 1.4, 2.3, 0.1, timber);
      p.box(0, 1.25, 1.56, 1.1, 2.1, 0.1, C(0x7a5236));
      g.box(0, 3.9, 1.53, 0.8, 0.9, 0.06, glowC);
      blockers.push({ x: twx, z: twz, hx: 1.9, hz: 1.9, rot: trot });
      colliders.push({ x: twx, z: twz, hx: 1.9, hz: 1.9, rot: trot });
    }

    const walls = [0xf2ead8, 0xf6f2e8, 0xe8dcc2, 0xdfe4e6, 0xe0caa6];
    const roofs = [0x3a5f7c, 0xb85a40, 0x2f6a70, 0x5c6070, 0x96443a, 0x4c7088];
    const shutters = [0x4c7a6a, 0x8a4a3a, 0x3c5f80, 0x7a6a3a];
    for (const { x: wx, z: wz, rot: hrot, w, d, floors } of houses) {
      const gy = heightAt(wx, wz);
      const p = placer(staticGB, wx, gy, wz, hrot);
      const g = placer(glowGB, wx, gy, wz, hrot);
      buildHouse(p, g, w, d, floors, C(walls[Math.floor(rnd() * walls.length)]), C(roofs[Math.floor(rnd() * roofs.length)]), C(shutters[Math.floor(rnd() * shutters.length)]), rnd);
      blockers.push({ x: wx, z: wz, hx: w / 2 + 0.3, hz: d / 2 + 0.3, rot: hrot });
      colliders.push({ x: wx, z: wz, hx: w / 2 + 0.25, hz: d / 2 + 0.25, rot: hrot });
    }
    console.log('[village] houses', houses.length);

    // 路灯
    for (let s = sMid - 100; s <= sMid + 100; s += 25) {
      if (Math.abs(s - sMid) < 9) continue;
      const q = roadAt(s);
      for (const side of [1, -1]) {
        const lx = q.x + q.nx * 4.3 * side, lz = q.z + q.nz * 4.3 * side;
        if (distLine(lx, lz, railLine) < 5.5 || inPlaced(lx, lz, 1.0)) continue;
        const ly = heightAt(lx, lz);
        const lp = placer(staticGB, lx, ly, lz, 0), lg = placer(glowGB, lx, ly, lz, 0);
        lp.cyl(0, -0.2, 0, 0.1, 0.07, 3.6, 6, C(0x3a3f46));
        lp.box(0, 3.38, 0, 0.34, 0.08, 0.34, C(0x2e333a));
        lp.cone(0, 3.6, 0, 0.36, 0.26, 4, C(0x2e333a));
        lg.box(0, 3.2, 0, 0.26, 0.3, 0.26, glowC);
      }
    }

    // 水井
    {
      const q = roadAt(sMid + 9);
      const wx = q.x + q.nx * 21, wz = q.z + q.nz * 21;
      if (!inPlaced(wx, wz, 2.6)) {
        const wy = heightAt(wx, wz);
        const p = placer(staticGB, wx, wy, wz, 0.3);
        const stone = C(0x9a958c), stoneT = C(0xb0aba1), wood = C(0x7a5a3c);
        p.cyl(0, -0.2, 0, 1.15, 1.1, 1.1, 10, stone, false, false, stoneT);
        p.cyl(0, 0.86, 0, 1.25, 1.25, 0.14, 10, stoneT, true);
        p.cyl(0, 0.6, 0, 0.9, 0.9, 0.3, 10, C(0x2f4a5a), true);
        for (const sx of [-1, 1]) p.box(sx * 1.0, 1.7, 0, 0.14, 2.6, 0.14, wood);
        p.box(0, 2.9, 0, 2.5, 0.12, 0.12, wood);
        roofGable(staticGB, p, 2.9, 2.3, 1.5, 0.7, C(0x96443a), wood, 0.3, 0.1, 3, C(0xf2ecde));
        circles.push({ x: wx, z: wz, r: 1.3 });
      }
    }

    // 田间的草垛
    for (let i = 0, n = 0; i < 5000 && n < 16; i++) {
      const ang = rnd() * 6.283, rad = 110 + rnd() * 230;
      const x = VILLAGE.x + Math.cos(ang) * rad, z = VILLAGE.z + Math.sin(ang) * rad;
      const c = Math.floor((x + world.half) / world.texel), r = Math.floor((z + world.half) / world.texel);
      if (world.field[r * world.RES + c] < 0.75) continue;
      if (roads.some((rd) => distLine(x, z, rd) < 5) || inPlaced(x, z, 3)) continue;
      staticGB.blob(x, heightAt(x, z) + 0.9, z, 1.9, 1.5, 1.9, C(0xb8903c), C(0xe6c56a), { detail: 1, jitter: 0.12, seed: n + 3, squash: 0.45 });
      circles.push({ x, z, r: 1.7 });
      n++;
    }
  }

  // ============ 风车 ============
  const windmillRotor = { x: WINDMILL.x, y: 0, z: WINDMILL.z, mesh: null };
  {
    const gy = heightAt(WINDMILL.x, WINDMILL.z);
    const pl = placer(staticGB, WINDMILL.x, gy, WINDMILL.z, 0);
    const gl = placer(glowGB, WINDMILL.x, gy, WINDMILL.z, 0);
    const body = C(0xe2d8c4), bodyD = C(0xcbc0a8), cap = C(0x47505e), wood = C(0x7a5a3c), trim = C(0xf2ecde);
    pl.cyl(0, -1.5, 0, 5.2, 4.9, 2.6, 10, C(0x9a958c), true, false, C(0xa8a39a));
    pl.cyl(0, 1.0, 0, 4.4, 2.9, 13.5, 10, bodyD, true, false, body);
    pl.cyl(0, 8.0, 0, 3.72, 3.6, 0.3, 10, wood, false);
    pl.cyl(0, 14.3, 0, 3.3, 3.3, 0.5, 10, wood, true);
    pl.cone(0, 14.8, 0, 3.35, 3.6, 10, cap, null, [0, 0], C(0x5a6474));
    pl.box(0, 2.3, 4.25, 1.7, 2.8, 0.3, wood);
    pl.box(0, 2.2, 4.38, 1.3, 2.4, 0.12, C(0x7a5236));
    pl.box(0, 0.05, 5.0, 2.4, 0.25, 1.4, C(0xb0aba1));
    for (const [wy, wz] of [[7.5, 3.72], [12.0, 3.12]]) {
      pl.box(0, wy, wz, 1.4, 1.6, 0.2, trim);
      pl.box(0, wy, wz + 0.08, 1.1, 1.3, 0.1, C(0x8fb8de));
      gl.box(0, wy, wz + 0.15, 1.0, 1.2, 0.06, glowC);
      pl.box(0, wy, wz + 0.17, 0.08, 1.3, 0.08, trim);
      pl.box(0, wy, wz + 0.17, 1.1, 0.08, 0.08, trim);
    }
    circles.push({ x: WINDMILL.x, z: WINDMILL.z, r: 5.3 });
    // 叶片（本地 XY 平面，绕 Z 旋转）
    const rb = new GeoBuilder();
    rb.cylinder(0, 0, 0, 1.1, 1.1, 1.4, 8, wood);
    rb.icosa(0, 0, 0.4, 0.85, 0.85, 1.0, wood, C(0x8a6a48), 0, 3);
    const sail = C(0xe4ddcd), spar = C(0x6a4e36);
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + 0.25;
      rotZBox(rb, 0, 0, 0.7, 0.34, 11.5, 0.22, a, spar);
      const c = Math.cos(a), s = Math.sin(a);
      const off = 0.95;
      rotZBox(rb, -s * off, c * off, 0.90, 1.6, 8.4, 0.14, a, sail);
      for (let r = 0; r < 5; r++) {
        const d = 4.0 + r * 1.75;
        rotZBox(rb, c * d - s * off * 0.6, s * d + c * off * 0.6, 0.74, 1.85, 0.14, 0.16, a, spar);
      }
    }
    const rgeo = rb.toGeometry();
    const rmat = makePropMaterial({ sunScale: 0.46 });
    const rmesh = new THREE.Mesh(rgeo, rmat);
    const dirToLake = [LAKE.center[0] - WINDMILL.x, LAKE.center[1] - WINDMILL.z];
    const dl = Math.hypot(dirToLake[0], dirToLake[1]);
    windmillRotor.mesh = rmesh;
    windmillRotor.x = WINDMILL.x + (dirToLake[0] / dl) * 3.4;
    windmillRotor.y = gy + 14.9;
    windmillRotor.z = WINDMILL.z + (dirToLake[1] / dl) * 3.4;
    rmesh.position.set(windmillRotor.x, windmillRotor.y, windmillRotor.z);
    rmesh.rotation.order = 'YXZ';
    rmesh.rotation.y = Math.atan2(dirToLake[0] / dl, dirToLake[1] / dl);
    rmesh.castShadow = true;
    rmesh.layers.enable(REFLECT_LAYER);
    addOutline(rmesh, { width: 1.4, dist: 260, color: 0x241c2c, mix: 0.5 });
    group.add(rmesh);
  }

  // ============ 栈桥与小舟 ============
  const boats = [];
  {
    const start = lakeRingPoint(63, 1.168);
    let dx = LAKE.center[0] - start[0], dz = LAKE.center[1] - start[1];
    const dl = Math.hypot(dx, dz); dx /= dl; dz /= dl;
    let sx = start[0], sz = start[1];
    for (let i = 0; i < 400; i++) {
      if (heightAt(sx, sz) < 0.5) break;
      sx += dx * 1.5; sz += dz * 1.5;
    }
    const rot = Math.atan2(-dz, dx);
    const sy = 1.15;
    const pl = placer(staticGB, sx, sy, sz, rot);
    const wood = C(0x8f6c48), woodD = C(0x74543a), woodL = C(0xa8845c);
    for (let i = 0; i < 10; i++) pl.box(1.6 + i * 3.0, 0.0, 0, 2.85, 0.16, 3.1, i % 2 ? wood : woodL);
    pl.box(15.6, 0.22, -1.45, 30.6, 0.14, 0.16, woodD);
    pl.box(15.6, 0.22, 1.45, 30.6, 0.14, 0.16, woodD);
    for (let i = 0; i < 6; i++) {
      const px = 2.6 + i * 5.4;
      for (const pz of [-1.42, 1.42]) {
        pl.cyl(px, -7.0, pz, 0.17, 0.15, 8.2, 6, woodD, true);
        pl.cyl(px, 0.2, pz, 0.09, 0.08, 1.05, 5, woodD, true);
      }
      pl.box(px, 1.22, -1.42, 0.14, 0.1, 3.0, woodD);
      pl.box(px, 1.22, 1.42, 0.14, 0.1, 3.0, woodD);
    }
    pl.box(31.2, 0.6, -1.3, 0.16, 1.5, 0.16, woodD);
    pl.box(31.2, 1.45, -1.3, 0.4, 0.45, 0.4, C(0x2e333a));
    const gl = placer(glowGB, sx, sy, sz, rot);
    gl.box(31.2, 1.42, -1.3, 0.32, 0.34, 0.32, glowC);
    // 码头上的木桶与货箱
    pl.cyl(4.2, 0.08, 1.0, 0.34, 0.34, 0.8, 8, C(0x8a5a3c), true, false, C(0x9c6c48));
    pl.cyl(5.0, 0.08, 0.9, 0.34, 0.34, 0.8, 8, C(0x7a4e34), true, false, C(0x8c5e40));
    pl.box(6.4, 0.38, 1.0, 0.7, 0.6, 0.7, C(0xa8845c), 0.3, C(0xb89468));
    pl.box(6.5, 0.92, 1.05, 0.5, 0.48, 0.5, C(0x9a7650), 0.7, C(0xac885e));
    platforms.push({ x: pl.X(15.6, 0), z: pl.Z(15.6, 0), hx: 15.4, hz: 1.6, rot, top: sy + 0.09 });

    const boatMat = makePropMaterial({ sunScale: 0.46, side: THREE.DoubleSide });
    const hulls = [0xe9e2ce, 0x3f8088, 0xc9523c];
    const trims = [0x8a6a48, 0xe6dcc4, 0xf0e6d2];
    const spots = [
      { d: 44, lat: 6.4, br: 0.30, drift: 0, depth: -0.55 },
      { d: 100, lat: -24, br: 1.25, drift: 0.6, depth: -0.9 },
      { d: 150, lat: 38, br: 2.15, drift: 1.2, depth: -1.5 },
    ];
    for (let b = 0; b < spots.length; b++) {
      const sp = spots[b];
      let d = sp.d, wx = 0, wz = 0;
      for (let k = 0; k < 46; k++) {
        wx = sx + dx * d + (-dz) * sp.lat; wz = sz + dz * d + dx * sp.lat;
        if (heightAt(wx, wz) < sp.depth) break;
        d += 6;
      }
      const geo = makeBoatGeometry(hulls[b], trims[b], 0x8a6a4a);
      const mesh = new THREE.Mesh(geo, boatMat);
      const baseRot = Math.atan2(-dz, dx) + sp.br;
      mesh.position.set(wx, 0.0, wz);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = baseRot;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.layers.enable(REFLECT_LAYER);
      group.add(mesh);
      boats.push({ mesh, baseY: 0.0, phase: rnd() * 6.28, rot: baseRot, drift: sp.drift });
    }
  }

  // ============ 生成静态网格 ============
  const staticMat = makePropMaterial({ sunScale: 0.46 });
  const flatMat = makePropMaterial({ sunScale: 0.5 });
  const glowMat = makePropMaterial({ sunScale: 0.46, glow: true });
  const staticMesh = new THREE.Mesh(staticGB.toGeometry(), staticMat);
  staticMesh.castShadow = true;
  staticMesh.receiveShadow = true;
  staticMesh.frustumCulled = false;
  staticMesh.layers.enable(REFLECT_LAYER);
  addOutline(staticMesh, { width: 1.4, dist: 240, color: 0x241c2c, mix: 0.5 });
  group.add(staticMesh);
  const flatMesh = new THREE.Mesh(flatGB.toGeometry({ smooth: false }), flatMat);
  flatMesh.receiveShadow = true;
  flatMesh.frustumCulled = false;
  flatMesh.layers.enable(REFLECT_LAYER);
  group.add(flatMesh);
  const glowMesh = new THREE.Mesh(glowGB.toGeometry({ smooth: false }), glowMat);
  glowMesh.frustumCulled = false;
  group.add(glowMesh);

  // ============ 列车 ============
  let stationS = 0, stationD = 1e9;
  for (let s = 0; s <= railSampler.total; s += 2) {
    const q = railSampler.at(s);
    const d = Math.hypot(q.x - STATION.x, q.z - STATION.z);
    if (d < stationD) { stationD = d; stationS = s; }
  }
  const train = { mesh: null, s: -25, dir: 1, speed: 15.5, wait: 0, hidden: true, stationS, pause: 0, holdDone: false };
  {
    const gb = new GeoBuilder();
    const cream = C(0xf1e7cf), creamD = C(0xe0d4b8), green = C(0x3c7a58), greenD = C(0x2f6448), roof = C(0x7e858e), dark = C(0x2e333a), gold = C(0xe8c24a);
    for (let car = 0; car < 2; car++) {
      const ox = car === 0 ? 7.6 : -7.6;
      const front = car === 0 ? 1 : -1;
      gb.box(ox, 2.35, 0, 14.4, 2.5, 2.72, cream, 0, creamD);
      gb.box(ox, 1.35, 0, 14.5, 0.55, 2.76, green, 0, green);
      gb.box(ox, 1.66, 0, 14.52, 0.08, 2.78, gold);
      gb.box(ox, 3.72, 0, 14.2, 0.36, 2.5, roof, 0, C(0x8d949c));
      gb.box(ox, 0.75, 0, 13.0, 0.5, 2.2, dark);
      for (const bx of [ox - 4.4, ox + 4.4]) {
        gb.box(bx, 0.42, 0, 3.2, 0.42, 1.9, C(0x23262b));
        for (const wz of [-0.78, 0.78]) {
          gb.box(bx - 1.0, 0.34, wz, 0.72, 0.72, 0.12, C(0x15171a));
          gb.box(bx + 1.0, 0.34, wz, 0.72, 0.72, 0.12, C(0x15171a));
        }
      }
      // 车头：下部保险杠 + 略后倾的驾驶台
      gb.box(ox + front * 7.25, 1.5, 0, 0.5, 1.3, 2.5, greenD);
      gb.hexa(
        [ox + front * 7.2, 2.15, -1.3], [ox + front * 7.2, 2.15, 1.3], [ox + front * 6.55, 3.6, 1.2], [ox + front * 6.55, 3.6, -1.2],
        [ox + front * 7.2, 2.15, -1.3], [ox + front * 7.2, 2.15, 1.3], [ox + front * 6.55, 3.6, 1.2], [ox + front * 6.55, 3.6, -1.2], creamD);
      gb.box(ox - 2.2, 4.05, 0, 2.2, 0.34, 1.5, C(0x6d747d), 0, C(0x7d848d));
      gb.box(ox + 2.2, 4.05, 0, 2.2, 0.34, 1.5, C(0x6d747d), 0, C(0x7d848d));
      // 车门
      for (const dz of [-1.39, 1.39]) for (const dx of [ox - 5.9, ox + 5.9]) gb.box(dx, 2.3, dz, 0.9, 1.9, 0.08, greenD);
    }
    gb.box(0, 2.0, 0, 1.2, 2.0, 2.0, dark);
    const body = new THREE.Mesh(gb.toGeometry(), makePropMaterial({ sunScale: 0.46 }));
    body.castShadow = true;
    body.receiveShadow = true;
    body.layers.enable(REFLECT_LAYER);
    addOutline(body, { width: 1.4, dist: 200, color: 0x241c2c, mix: 0.5 });
    const wb = new GeoBuilder();
    const glassC = C(0x9cc4e8);
    for (let car = 0; car < 2; car++) {
      const ox = car === 0 ? 7.6 : -7.6;
      const front = car === 0 ? 1 : -1;
      for (let k = 0; k < 6; k++) {
        const wx = ox - 4.5 + k * 1.8;
        for (const wz of [1.37, -1.37]) wb.box(wx, 2.65, wz, 1.32, 1.02, 0.05, glassC);
      }
      wb.box(ox + front * 6.9, 2.95, 0, 0.5, 0.7, 1.9, glassC);
      wb.box(ox + front * 7.5, 1.6, 0.8, 0.08, 0.26, 0.4, C(0xfff6d8));
      wb.box(ox + front * 7.5, 1.6, -0.8, 0.08, 0.26, 0.4, C(0xfff6d8));
    }
    const wins = new THREE.Mesh(wb.toGeometry({ smooth: false }), glowMat);
    body.add(wins);
    body.frustumCulled = false;
    group.add(body);
    train.mesh = body;
    train.mesh.visible = false;
  }

  function updateTrain(dt) {
    const tr = train;
    if (tr.hidden) {
      tr.wait -= dt;
      if (tr.wait <= 0) {
        tr.hidden = false; tr.mesh.visible = true;
        tr.s = tr.dir > 0 ? -16 : railSampler.total + 16;
        tr.pause = 0; tr.holdDone = false;
      }
      return;
    }
    if (tr.pause > 0) { tr.pause -= dt; return; }
    const prev = tr.s;
    tr.s += tr.dir * tr.speed * dt;
    if (!tr.holdDone && ((tr.dir > 0 && prev < tr.stationS && tr.s >= tr.stationS) || (tr.dir < 0 && prev > tr.stationS && tr.s <= tr.stationS))) {
      tr.s = tr.stationS;
      tr.pause = 3.4;
      tr.holdDone = true;
    }
    if ((tr.dir > 0 && tr.s > railSampler.total + 18) || (tr.dir < 0 && tr.s < -18)) {
      tr.hidden = true; tr.mesh.visible = false; tr.dir *= -1; tr.wait = 4.0;
      return;
    }
    const p = railSampler.at(tr.s);
    const y = heightAt(p.x, p.z) + 0.3;
    tr.mesh.position.set(p.x, y, p.z);
    tr.mesh.rotation.y = Math.atan2(-p.tz, p.tx) + (tr.dir < 0 ? Math.PI : 0);
  }

  let spin = 0;
  return {
    group,
    update(dt, t, nightAmount) {
      updateTrain(dt);
      spin += dt * 0.55;
      if (windmillRotor.mesh) windmillRotor.mesh.rotation.z = -spin;
      for (const b of boats) {
        b.mesh.position.y = b.baseY + Math.sin(t * 1.05 + b.phase) * 0.045;
        b.mesh.rotation.z = Math.sin(t * 0.9 + b.phase) * 0.05;
        b.mesh.rotation.x = Math.sin(t * 0.7 + b.phase * 1.3) * 0.03;
        b.mesh.rotation.y = b.rot + Math.sin(t * 0.22 + b.phase) * 0.06 * (0.5 + b.drift);
      }
      glowMat.uniforms.uGlow.value = THREE.MathUtils.smoothstep(nightAmount, 0.2, 0.7);
    },
    train,
    railTotal: railSampler.total,
    glowMat,
    blockers, colliders, platforms, circles,
  };
}
