import * as THREE from 'three';
import { G } from '../core/globals.js';
import { FOG_COMMON } from '../core/glsl.js';

// ---------------- JS 端值噪声（给有机体表面做起伏） ----------------
function hash3(x, y, z) {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967295;
}
export function vnoise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const h = (a, b, c) => hash3(xi + a, yi + b, zi + c);
  const x00 = h(0, 0, 0) + (h(1, 0, 0) - h(0, 0, 0)) * ux;
  const x10 = h(0, 1, 0) + (h(1, 1, 0) - h(0, 1, 0)) * ux;
  const x01 = h(0, 0, 1) + (h(1, 0, 1) - h(0, 0, 1)) * ux;
  const x11 = h(0, 1, 1) + (h(1, 1, 1) - h(0, 1, 1)) * ux;
  const y0 = x00 + (x10 - x00) * uy, y1 = x01 + (x11 - x01) * uy;
  return y0 + (y1 - y0) * uz;
}

const ICO_T = (1 + Math.sqrt(5)) / 2;
const ICO_V = [
  [-1, ICO_T, 0], [1, ICO_T, 0], [-1, -ICO_T, 0], [1, -ICO_T, 0], [0, -1, ICO_T], [0, 1, ICO_T], [0, -1, -ICO_T], [0, 1, -ICO_T],
  [ICO_T, 0, -1], [ICO_T, 0, 1], [-ICO_T, 0, -1], [-ICO_T, 0, 1],
];
const ICO_F = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
];

function faceN(a, b, c) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

// ---------------- 程序化几何构建器（顶点色） ----------------
export class GeoBuilder {
  constructor() {
    this.pos = []; this.nor = []; this.col = []; this.idx = [];
  }
  get count() { return this.pos.length / 3; }

  tri(a, b, c, color) {
    const i = this.count;
    let [nx, ny, nz] = faceN(a, b, c);
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) { nx = 0; ny = 1; nz = 0; } else { nx /= l; ny /= l; nz /= l; }
    for (const p of [a, b, c]) { this.pos.push(p[0], p[1], p[2]); this.nor.push(nx, ny, nz); this.col.push(color.r, color.g, color.b); }
    this.idx.push(i, i + 1, i + 2);
  }
  quad(a, b, c, d, color) { this.tri(a, b, c, color); this.tri(a, c, d, color); }
  // 逐顶点着色的四边形：a,b,c,d 按外向缠绕顺序给出，各自带颜色
  quadC(a, ca, b, cb, c, cc, d, cd) {
    let [nx, ny, nz] = faceN(a, b, c);
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) { nx = 0; ny = 1; nz = 0; } else { nx /= l; ny /= l; nz /= l; }
    const i = this.count;
    for (const [pt, pc] of [[a, ca], [b, cb], [c, cc], [d, cd]]) {
      this.pos.push(pt[0], pt[1], pt[2]); this.nor.push(nx, ny, nz); this.col.push(pc.r, pc.g, pc.b);
    }
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  // 带渐变色的四边形（a,b 底部色 colA；c,d 顶部色 colB）
  quadGrad(a, b, c, d, colA, colB) {
    let [nx, ny, nz] = faceN(a, b, c);
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const i = this.count;
    for (const [p, col] of [[a, colA], [b, colA], [c, colB], [d, colB]]) {
      this.pos.push(p[0], p[1], p[2]); this.nor.push(nx, ny, nz); this.col.push(col.r, col.g, col.b);
    }
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  // 任意六面体：p000…p111 的角点顺序与 box 一致
  hexa(p000, p100, p110, p010, p001, p101, p111, p011, color, colorTop = null) {
    const ct = colorTop || color;
    this.quad(p001, p101, p111, p011, color);
    this.quad(p100, p000, p010, p110, color);
    this.quad(p101, p100, p110, p111, color);
    this.quad(p000, p001, p011, p010, color);
    this.quad(p011, p111, p110, p010, ct);
    this.quad(p000, p100, p101, p001, color);
  }
  box(cx, cy, cz, sx, sy, sz, color, rotY = 0, colorTop = null) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const P = (x, y, z) => [cx + c * x + s * z, cy + y, cz - s * x + c * z];
    this.hexa(P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(-hx, hy, -hz),
      P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz), color, colorTop);
  }
  // 两点之间的方梁（截面 w × h）
  beam(a, b, w, h, color, colorTop = null) {
    const A = new THREE.Vector3(a[0], a[1], a[2]), B = new THREE.Vector3(b[0], b[1], b[2]);
    const d = B.clone().sub(A).normalize();
    const ref = Math.abs(d.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const s = new THREE.Vector3().crossVectors(d, ref).normalize().multiplyScalar(w / 2);
    const u = new THREE.Vector3().crossVectors(d, s).normalize().multiplyScalar(h / 2);
    const P = (base, i, j) => {
      const x = i ? s.x : -s.x, y = j ? u.x : -u.x, z = i ? s.y : -s.y, yy = j ? u.y : -u.y, zz = i ? s.z : -s.z, yz = j ? u.z : -u.z;
      return [base.x + x + y, base.y + z + yy, base.z + zz + yz];
    };
    // s × u = d：与 box 的局部轴同手性
    this.hexa(P(A, 0, 0), P(A, 1, 0), P(A, 1, 1), P(A, 0, 1), P(B, 0, 0), P(B, 1, 0), P(B, 1, 1), P(B, 0, 1), color, colorTop);
  }
  cylinder(x, y0, z, r0, r1, h, segs, color, capTop = true, capBottom = false, colorTop = null) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const A = [x + c0 * r0, y0, z + s0 * r0], B = [x + c1 * r0, y0, z + s1 * r0];
      const C = [x + c1 * r1, y0 + h, z + s1 * r1], D = [x + c0 * r1, y0 + h, z + s0 * r1];
      if (colorTop) this.quadC(A, color, D, colorTop, C, colorTop, B, color); else this.quad(A, D, C, B, color);
    }
    if (capTop && r1 > 0.001) {
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
        const D = [x + Math.cos(a0) * r1, y0 + h, z + Math.sin(a0) * r1];
        const C = [x + Math.cos(a1) * r1, y0 + h, z + Math.sin(a1) * r1];
        this.tri([x, y0 + h, z], C, D, colorTop || color);
      }
    }
    if (capBottom && r0 > 0.001) {
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
        const A = [x + Math.cos(a0) * r0, y0, z + Math.sin(a0) * r0];
        const B = [x + Math.cos(a1) * r0, y0, z + Math.sin(a1) * r0];
        this.tri([x, y0, z], A, B, color);
      }
    }
  }
  cone(x, y0, z, r, h, segs, color, tipColor = null, tipOffset = [0, 0], colorTop = null) {
    const apex = [x + tipOffset[0], y0 + h, z + tipOffset[1]];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const A = [x + Math.cos(a0) * r, y0, z + Math.sin(a0) * r];
      const B = [x + Math.cos(a1) * r, y0, z + Math.sin(a1) * r];
      if (colorTop) {
        const m = 0.45;
        const A2 = [x + (A[0] - x) * (1 - m), y0 + h * m, z + (A[2] - z) * (1 - m)];
        const B2 = [x + (B[0] - x) * (1 - m), y0 + h * m, z + (B[2] - z) * (1 - m)];
        this.quad(A, A2, B2, B, color);
        this.tri(A2, apex, B2, colorTop);
      } else {
        this.tri(A, apex, B, color);
      }
    }
  }
  // 锯齿裙边的树冠层：底圈半径交替（外尖内凹），外尖下垂；平滑法线
  coneJag(x, y0, z, r, h, segs, color, colorTop, jag = 0.2, droop = 0.3, rot = 0) {
    const base = this.count;
    const m = 0.4;
    const mid = color.clone().lerp(colorTop, 0.55);
    const nl = Math.hypot(h, r), nr = h / nl, nu = r / nl;
    for (let i = 0; i <= segs; i++) {
      const a = rot + (i / segs) * Math.PI * 2;
      const out = i % 2 === 0;
      const rr = r * (out ? 1 : 1 - jag);
      const yy = y0 - (out ? droop * r * 0.28 : 0);
      const c = Math.cos(a), s = Math.sin(a);
      this.pos.push(x + c * rr, yy, z + s * rr); this.nor.push(c * nr, nu, s * nr); this.col.push(color.r, color.g, color.b);
      const rm = r * (1 - m) * 0.94;
      this.pos.push(x + c * rm, y0 + h * m, z + s * rm); this.nor.push(c * nr, nu, s * nr); this.col.push(mid.r, mid.g, mid.b);
    }
    const apex = base + 2 * (segs + 1);
    this.pos.push(x, y0 + h, z); this.nor.push(0, 1, 0); this.col.push(colorTop.r, colorTop.g, colorTop.b);
    for (let i = 0; i < segs; i++) {
      const b0 = base + i * 2, m0 = b0 + 1, b1 = b0 + 2, m1 = b0 + 3;
      this.idx.push(b0, m0, b1, b1, m0, m1, m0, apex, m1);
    }
  }
  // 远景用的极简锥体：底部与顶部顶点色渐变，平滑法线
  coneVC(x, y0, z, r, h, segs, colBase, colApex, rot = 0) {
    const base = this.count;
    const nl = Math.hypot(h, r), nr = h / nl, nu = r / nl;
    for (let i = 0; i <= segs; i++) {
      const a = rot + (i / segs) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      this.pos.push(x + c * r, y0, z + s * r); this.nor.push(c * nr, nu, s * nr); this.col.push(colBase.r, colBase.g, colBase.b);
    }
    const apex = base + segs + 1;
    this.pos.push(x, y0 + h, z); this.nor.push(0, 1, 0); this.col.push(colApex.r, colApex.g, colApex.b);
    for (let i = 0; i < segs; i++) this.idx.push(base + i, apex, base + i + 1);
  }
  // 平直着色的二十面体（岩石等硬朗形体）
  icosa(cx, cy, cz, rx, ry, rz, color, colorTop = null, jitter = 0, seed = 1) {
    const rh = (n) => { const x = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return x - Math.floor(x); };
    const P = ICO_V.map((v, i) => {
      const l = Math.hypot(v[0], v[1], v[2]);
      const j = 1 + (rh(i + seed * 13) - 0.5) * jitter;
      return [cx + (v[0] / l) * rx * j, cy + (v[1] / l) * ry * j, cz + (v[2] / l) * rz * j];
    });
    for (const f of ICO_F) {
      const a = P[f[0]], b = P[f[1]], c = P[f[2]];
      const my = ((a[1] + b[1] + c[1]) / 3 - (cy - ry)) / (2 * ry);
      const col = colorTop ? color.clone().lerp(colorTop, Math.min(1, Math.max(0, my))) : color;
      const n = faceN(a, b, c);
      const mx = (a[0] + b[0] + c[0]) / 3 - cx, mz = (a[2] + b[2] + c[2]) / 3 - cz, myy = (a[1] + b[1] + c[1]) / 3 - cy;
      if (n[0] * mx + n[1] * myy + n[2] * mz >= 0) this.tri(a, b, c, col); else this.tri(a, c, b, col);
    }
  }
  // 平滑着色的有机团块（树冠、灌木、头发、岩石）：可细分、可起伏、可压平底部
  blob(cx, cy, cz, rx, ry, rz, color, colorTop = null, o = {}) {
    const { detail = 1, jitter = 0, seed = 1, freq = 1.7, squash = 0, flat = false } = o;
    let verts = ICO_V.map((v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; });
    let faces = ICO_F.map((f) => f.slice());
    for (let d = 0; d < detail; d++) {
      const cache = new Map();
      const mid = (a, b) => {
        const key = a < b ? a * 100000 + b : b * 100000 + a;
        let m = cache.get(key);
        if (m === undefined) {
          const p = [verts[a][0] + verts[b][0], verts[a][1] + verts[b][1], verts[a][2] + verts[b][2]];
          const l = Math.hypot(p[0], p[1], p[2]);
          m = verts.length; verts.push([p[0] / l, p[1] / l, p[2] / l]);
          cache.set(key, m);
        }
        return m;
      };
      const nf = [];
      for (const [a, b, c] of faces) {
        const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
        nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
      }
      faces = nf;
    }
    const P = verts.map((v) => {
      const k = jitter > 0 ? 1 + (vnoise3(v[0] * freq + seed * 7.31, v[1] * freq + seed * 3.17, v[2] * freq - seed * 5.71) - 0.5) * 2 * jitter : 1;
      let y = v[1];
      if (squash > 0 && y < -squash) y = -squash + (y + squash) * 0.25;
      return [cx + v[0] * rx * k, cy + y * ry * k, cz + v[2] * rz * k];
    });
    const base = this.count;
    const acc = P.map(() => [0, 0, 0]);
    const tris = [];
    for (const [a, b, c] of faces) {
      let n = faceN(P[a], P[b], P[c]);
      const mx = (P[a][0] + P[b][0] + P[c][0]) / 3 - cx, my = (P[a][1] + P[b][1] + P[c][1]) / 3 - cy, mz = (P[a][2] + P[b][2] + P[c][2]) / 3 - cz;
      let f = [a, b, c];
      if (n[0] * mx + n[1] * my + n[2] * mz < 0) { f = [a, c, b]; n = [-n[0], -n[1], -n[2]]; }
      for (const i of f) { acc[i][0] += n[0]; acc[i][1] += n[1]; acc[i][2] += n[2]; }
      tris.push(f);
    }
    const cTop = colorTop || color;
    const tmp = new THREE.Color();
    if (flat) {
      for (const f of tris) {
        const A = P[f[0]], B = P[f[1]], Cc = P[f[2]];
        const n = faceN(A, B, Cc);
        const l = Math.hypot(n[0], n[1], n[2]) || 1;
        for (const p of [A, B, Cc]) {
          const t = Math.min(1, Math.max(0, (p[1] - (cy - ry)) / (2 * ry)));
          tmp.copy(color).lerp(cTop, t);
          this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0] / l, n[1] / l, n[2] / l); this.col.push(tmp.r, tmp.g, tmp.b);
        }
        this.idx.push(this.count - 3, this.count - 2, this.count - 1);
      }
      return;
    }
    for (let i = 0; i < P.length; i++) {
      const n = acc[i]; const l = Math.hypot(n[0], n[1], n[2]) || 1;
      const t = Math.min(1, Math.max(0, (P[i][1] - (cy - ry)) / (2 * ry)));
      tmp.copy(color).lerp(cTop, t);
      this.pos.push(P[i][0], P[i][1], P[i][2]); this.nor.push(n[0] / l, n[1] / l, n[2] / l); this.col.push(tmp.r, tmp.g, tmp.b);
    }
    for (const f of tris) this.idx.push(base + f[0], base + f[1], base + f[2]);
  }
  // 旋转体：profile 为自下而上的 [半径, 高度] 列表，平滑法线
  lathe(x, y, z, profile, segs, color, colorTop = null, o = {}) {
    const { capTop = false, capBottom = false, rot = 0 } = o;
    const base = this.count;
    const n = profile.length;
    const cTop = colorTop || color;
    let yMin = Infinity, yMax = -Infinity;
    for (const p of profile) { yMin = Math.min(yMin, p[1]); yMax = Math.max(yMax, p[1]); }
    const tmp = new THREE.Color();
    for (let j = 0; j < n; j++) {
      const [r, py] = profile[j];
      const a = profile[Math.max(0, j - 1)], b = profile[Math.min(n - 1, j + 1)];
      let dr = b[0] - a[0], dy = b[1] - a[1];
      const l = Math.hypot(dr, dy) || 1; dr /= l; dy /= l;
      const nr = dy, ny = -dr;
      const t = (py - yMin) / Math.max(1e-6, yMax - yMin);
      tmp.copy(color).lerp(cTop, t);
      for (let i = 0; i <= segs; i++) {
        const ang = rot + (i / segs) * Math.PI * 2;
        const c = Math.cos(ang), s = Math.sin(ang);
        this.pos.push(x + c * r, y + py, z + s * r);
        this.nor.push(c * nr, ny, s * nr);
        this.col.push(tmp.r, tmp.g, tmp.b);
      }
    }
    const row = segs + 1;
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < segs; i++) {
      const a = base + j * row + i, b = a + 1, c = a + row, d = c + 1;
      this.idx.push(a, c, b, b, c, d);
    }
    const cap = (j, up) => {
      const [r, py] = profile[j];
      if (r < 0.001) return;
      const ci = this.count;
      tmp.copy(color).lerp(cTop, up ? 1 : 0);
      this.pos.push(x, y + py, z); this.nor.push(0, up ? 1 : -1, 0); this.col.push(tmp.r, tmp.g, tmp.b);
      for (let i = 0; i < segs; i++) {
        const p0 = base + j * row + i, p1 = p0 + 1;
        if (up) this.idx.push(ci, p1, p0); else this.idx.push(ci, p0, p1);
      }
    };
    if (capTop) cap(n - 1, true);
    if (capBottom) cap(0, false);
  }
  // 两点之间的锥形胶囊（肢体、枝干），平滑法线
  limb(a, b, r0, r1, segs, color, color2 = null) {
    const A = new THREE.Vector3(a[0], a[1], a[2]), B = new THREE.Vector3(b[0], b[1], b[2]);
    const w = B.clone().sub(A);
    const len = w.length() || 1e-6;
    w.normalize();
    const ref = Math.abs(w.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(ref, w).normalize();
    const v = new THREE.Vector3().crossVectors(u, w);
    const rings = [];
    for (let k = 0; k <= 2; k++) { const th = (Math.PI / 2) * (1 - k / 3); rings.push([-Math.sin(th) * r0, Math.cos(th) * r0, -Math.sin(th), Math.cos(th)]); }
    rings.push([0, r0, 0, 1], [len, r1, 0, 1]);
    for (let k = 1; k <= 3; k++) { const th = (Math.PI / 2) * (k / 3); rings.push([len + Math.sin(th) * r1, Math.cos(th) * r1, Math.sin(th), Math.cos(th)]); }
    const base = this.count;
    const c2 = color2 || color;
    const tmp = new THREE.Color();
    const row = segs + 1;
    for (const [off, rad, nAx, nRad] of rings) {
      tmp.copy(color).lerp(c2, Math.min(1, Math.max(0, off / len)));
      for (let i = 0; i <= segs; i++) {
        const ph = (i / segs) * Math.PI * 2;
        const cu = Math.cos(ph), sv = Math.sin(ph);
        const dx = u.x * cu + v.x * sv, dy = u.y * cu + v.y * sv, dz = u.z * cu + v.z * sv;
        this.pos.push(A.x + w.x * off + dx * rad, A.y + w.y * off + dy * rad, A.z + w.z * off + dz * rad);
        this.nor.push(w.x * nAx + dx * nRad, w.y * nAx + dy * nRad, w.z * nAx + dz * nRad);
        this.col.push(tmp.r, tmp.g, tmp.b);
      }
    }
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < segs; i++) {
      const a = base + j * row + i, b = a + 1, c = a + row, d = c + 1;
      this.idx.push(a, c, b, b, c, d);
    }
  }
  // 沿折线生成带状面（道路/轨道），pts: [x,z]，yFn(x,z) 给高度
  ribbon(pts, halfW, yOff, yFn, color) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
      let dx = x1 - x0, dz = z1 - z0;
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const nx = -dz, nz = dx;
      const y0 = yFn(x0, z0) + yOff, y1 = yFn(x1, z1) + yOff;
      const A = [x0 - nx * halfW, y0, z0 - nz * halfW], B = [x1 - nx * halfW, y1, z1 - nz * halfW];
      const C = [x1 + nx * halfW, y1, z1 + nz * halfW], D = [x0 + nx * halfW, y0, z0 + nz * halfW];
      this.tri(A, D, C, color);
      this.tri(A, C, B, color);
    }
  }
  toGeometry(o = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    if (o.smooth !== false) g.setAttribute('aSmooth', new THREE.Float32BufferAttribute(smoothNormals(this.pos, this.idx), 3));
    g.computeBoundingSphere();
    return g;
  }
}

// 描边用：按位置合并顶点后的平均法线（硬边模型的外扩壳才不会在棱处裂开）
function smoothNormals(pos, idx) {
  const n = pos.length / 3;
  const acc = new Float32Array(n * 3);
  const rep = new Int32Array(n);
  const key = new Map();
  for (let i = 0; i < n; i++) {
    const k = Math.round(pos[i * 3] * 400) + '_' + Math.round(pos[i * 3 + 1] * 400) + '_' + Math.round(pos[i * 3 + 2] * 400);
    let r = key.get(k);
    if (r === undefined) { r = i; key.set(k, i); }
    rep[i] = r;
  }
  for (let t = 0; t < idx.length; t += 3) {
    const ia = idx[t], ib = idx[t + 1], ic = idx[t + 2];
    const a = ia * 3, b = ib * 3, c = ic * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const i of [ia, ib, ic]) { const r = rep[i] * 3; acc[r] += nx; acc[r + 1] += ny; acc[r + 2] += nz; }
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = rep[i] * 3;
    const l = Math.hypot(acc[r], acc[r + 1], acc[r + 2]);
    if (l > 1e-12) { out[i * 3] = acc[r] / l; out[i * 3 + 1] = acc[r + 1] / l; out[i * 3 + 2] = acc[r + 2] / l; }
    else { out[i * 3] = 0; out[i * 3 + 1] = 1; out[i * 3 + 2] = 0; }
  }
  return out;
}

export const C = (hex) => new THREE.Color(hex);

// ---------------- 卡通色阶材质（顶点色 + 阳光 + 阴影 + 雾） ----------------
const PROP_VS = /* glsl */`
#include <common>
#include <shadowmap_pars_vertex>
uniform float uTime;
uniform float uWind;
uniform float uSway;
uniform float uSwayScale;
varying vec3 vWorldPos;
varying vec3 vColor;
varying vec3 vNormalW;

void main() {
  vec3 p = position;
  vec3 n = normal;
  #ifdef USE_COLOR
  vColor = color;
  #else
  vColor = vec3(1.0);
  #endif
  #ifdef USE_INSTANCING_COLOR
  vColor *= instanceColor;
  #endif
  vec4 wp = vec4(p, 1.0);
  #ifdef USE_INSTANCING
  wp = instanceMatrix * wp;
  n = mat3(instanceMatrix) * n;
  #endif
  wp = modelMatrix * wp;
  if (uSway > 0.0) {
    float ph = wp.x * 0.06 + wp.z * 0.045;
    float w = (sin(uTime * 1.25 + ph) * 0.6 + sin(uTime * 2.3 + ph * 1.7) * 0.4) * (0.45 + 0.55 * uWind);
    float bend = uSway * uSwayScale * (p.y * p.y + p.y * 4.0) * w;
    wp.x += bend;
    wp.z += bend * 0.55;
  }
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * n);
  vec4 worldPosition = wp;
  vec4 mvPosition = viewMatrix * worldPosition;
  gl_Position = projectionMatrix * mvPosition;
  vec3 transformedNormal = normalize(mat3(viewMatrix) * vNormalW);
  #include <shadowmap_vertex>
}
`;

const PROP_FS = /* glsl */`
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
uniform float uMirrorClip;
uniform float uEmissive;
uniform float uTranslucency;
uniform float uSunScale;
uniform float uRim;
uniform float uBand;
uniform float uSpec;
uniform vec3 uGlowColor;
uniform float uGlow;
${FOG_COMMON}
varying vec3 vWorldPos;
varying vec3 vColor;
varying vec3 vNormalW;

void main() {
  if (uMirrorClip > 0.5 && vWorldPos.y < 0.02) discard;
  vec3 N = normalize(vNormalW);
  if (!gl_FrontFacing) N = -N;
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(uCamPos - vWorldPos);
  float ndl = dot(N, L);
  float shadow = getShadowMask();
  float sh = smoothstep(0.20, 0.60, shadow);
  float hl = ndl * 0.5 + 0.5;
  // 两段色阶 + 一段亮部色阶
  float lit = smoothstep(uBand - 0.035, uBand + 0.035, hl) * sh;
  float hi = smoothstep(0.82, 0.86, hl) * sh;
  // 人造物（建筑/列车/道具）浅色漆面多：uSunScale < 1 时压低直射光并做高光滚降
  float propK = step(uSunScale, 0.9);
  vec3 sunL = uSunColor * uSunScale;
  vec3 direct = sunL * (lit * 0.80 + hi * 0.20);
  // 叶片透光
  float back = max(dot(-V, L), 0.0);
  direct += sunL * uTranslucency * back * back * 0.45 * sh * vec3(0.9, 1.0, 0.72);
  float mdl = dot(N, uMoonDir) * 0.5 + 0.5;
  vec3 moon = uMoonColor * smoothstep(0.42, 0.58, mdl) * 0.8;
  float hemi = N.y * 0.5 + 0.5;
  vec3 amb = mix(uAmbientGround, uAmbientSky, hemi) * mix(1.05, 0.92, propK);
  // 暗部偏冷、保留饱和度
  vec3 albedo = vColor * mix(vec3(0.80, 0.84, 1.08), vec3(1.0), lit);
  vec3 c = albedo * (direct + moon + amb);
  // 边缘光
  float fres = 1.0 - max(dot(N, V), 0.0);
  float rim = smoothstep(0.62, 0.78, fres) * smoothstep(-0.1, 0.5, ndl) * sh;
  c += sunL * rim * uRim * 0.30;
  // 卡通高光
  float nh = max(dot(N, normalize(L + V)), 0.0);
  c += sunL * smoothstep(0.93, 0.95, nh) * uSpec * sh;
  // 自发光（窗灯、灯笼）不受日光缩放影响
  c += vColor * uEmissive;
  c = c / (1.0 + max(c - mix(10.0, 0.8, propK), 0.0) * 0.5 * propK);
  // 夜间灯光：玻璃/灯笼在夜里换成暖色发光（白天保持本色）
  c = mix(c, uGlowColor * (0.55 + 0.9 * vColor), uGlow);
  gl_FragColor = vec4(applyFog(c, vWorldPos, uCamPos), 1.0);
}
`;

export function makePropMaterial(opts = {}) {
  const { sway = 0, swayScale = 0.0018, emissive = 0, translucency = 0, side = THREE.FrontSide, sunScale = 1, rim = 0, band = 0.5, spec = 0, glow = false } = opts;
  return new THREE.ShaderMaterial({
    lights: true,
    vertexColors: true,
    side,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      ...G,
      uSway: { value: sway },
      uSwayScale: { value: swayScale },
      uEmissive: { value: emissive },
      uTranslucency: { value: translucency },
      uSunScale: { value: sunScale },
      uRim: { value: rim },
      uBand: { value: band },
      uSpec: { value: spec },
      uGlowColor: { value: new THREE.Color(1.0, 0.72, 0.38).multiplyScalar(glow ? 2.6 : 0) },
      uGlow: { value: 0 },
    },
    vertexShader: PROP_VS,
    fragmentShader: PROP_FS,
  });
}

// ---------------- 描边（反向外扩壳） ----------------
const OUTLINE_VS = /* glsl */`
uniform float uTime;
uniform float uWind;
uniform float uSway;
uniform float uSwayScale;
uniform vec2 uViewport;
uniform float uOutlineWidth;
uniform float uOutlineDist;
attribute vec3 aSmooth;
varying vec3 vWorldPos;
varying vec3 vColor;

void main() {
  vec3 p = position;
  vec3 sn = aSmooth;
  #ifdef USE_COLOR
  vColor = color;
  #else
  vColor = vec3(1.0);
  #endif
  #ifdef USE_INSTANCING_COLOR
  vColor *= instanceColor;
  #endif
  vec4 wp = vec4(p, 1.0);
  #ifdef USE_INSTANCING
  wp = instanceMatrix * wp;
  sn = mat3(instanceMatrix) * sn;
  #endif
  wp = modelMatrix * wp;
  if (uSway > 0.0) {
    float ph = wp.x * 0.06 + wp.z * 0.045;
    float w = (sin(uTime * 1.25 + ph) * 0.6 + sin(uTime * 2.3 + ph * 1.7) * 0.4) * (0.45 + 0.55 * uWind);
    float bend = uSway * uSwayScale * (p.y * p.y + p.y * 4.0) * w;
    wp.x += bend;
    wp.z += bend * 0.55;
  }
  vWorldPos = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  vec3 snW = normalize(mat3(modelMatrix) * sn);
  vec4 cn = projectionMatrix * viewMatrix * vec4(snW, 0.0);
  vec2 dir = cn.xy * uViewport;
  float dl = length(dir);
  dir = dl > 1e-5 ? dir / dl : vec2(0.0);
  float dist = length(mvPosition.xyz);
  // 屏幕空间等宽（近处不粗、远处变细，超出距离后消失）
  float px = uOutlineWidth * (uViewport.y / 720.0) * min(1.0, 26.0 / max(dist, 1.0));
  px *= 1.0 - smoothstep(uOutlineDist * 0.7, uOutlineDist, dist);
  gl_Position.xy += dir / uViewport * 2.0 * px * gl_Position.w * smoothstep(0.0, 0.25, dl);
}
`;

const OUTLINE_FS = /* glsl */`
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbientSky;
uniform vec3 uCamPos;
uniform vec3 uOutlineColor;
uniform float uOutlineMix;
${FOG_COMMON}
varying vec3 vWorldPos;
varying vec3 vColor;
void main() {
  vec3 base = mix(uOutlineColor, vColor * 0.30, uOutlineMix);
  vec3 c = base * (uAmbientSky * 1.25 + uSunColor * 0.22 + 0.02);
  gl_FragColor = vec4(applyFog(c, vWorldPos, uCamPos), 1.0);
}
`;

export function makeOutlineMaterial(opts = {}) {
  const { width = 1.5, dist = 240, color = 0x1a1630, mix = 0.55, sway = 0, swayScale = 0.0018 } = opts;
  return new THREE.ShaderMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    uniforms: {
      uTime: G.uTime, uWind: G.uWind, uSway: { value: sway }, uSwayScale: { value: swayScale },
      uViewport: G.uViewport, uCamPos: G.uCamPos, uSunDir: G.uSunDir, uSunColor: G.uSunColor, uAmbientSky: G.uAmbientSky,
      uFogColor: G.uFogColor, uFogSunColor: G.uFogSunColor, uFogParams: G.uFogParams,
      uOutlineWidth: { value: width }, uOutlineDist: { value: dist },
      uOutlineColor: { value: new THREE.Color(color) }, uOutlineMix: { value: mix },
    },
    vertexShader: OUTLINE_VS,
    fragmentShader: OUTLINE_FS,
  });
}

// 给网格挂一层描边子网格（共享几何与实例矩阵，父网格隐藏时描边一并隐藏）
export function addOutline(mesh, opts = {}) {
  if (!mesh.geometry.getAttribute('aSmooth')) return null;
  const mat = opts.material || makeOutlineMaterial(opts);
  let o;
  if (mesh.isInstancedMesh) {
    o = new THREE.InstancedMesh(mesh.geometry, mat, mesh.count);
    o.instanceMatrix = mesh.instanceMatrix;
    o.instanceColor = mesh.instanceColor;
    o.boundingSphere = mesh.boundingSphere;
  } else {
    o = new THREE.Mesh(mesh.geometry, mat);
  }
  o.frustumCulled = mesh.frustumCulled;
  o.matrixAutoUpdate = false;
  o.userData.isOutline = true;
  mesh.add(o);
  return o;
}
