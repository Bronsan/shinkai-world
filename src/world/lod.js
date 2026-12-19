import * as THREE from 'three';
import { addOutline } from './kit.js';

// 反射通道（平面反射相机）使用的图层
export const REFLECT_LAYER = 2;

// 按空间分块实例化，并为每块建立多级细节；同一块的各级共享实例矩阵。
// list 元素：[x, y, z, 缩放, 绕Y旋转, 俯仰X, 俯仰Z]
export function buildLodCells(group, geos, mat, list, o = {}) {
  const {
    cell = 450, shadow = [true, true, false], outline = null, reflect = [true, true, true],
    rnd = Math.random, tint = null, ySink = 0,
  } = o;
  const buckets = new Map();
  for (const it of list) {
    const kx = Math.floor(it[0] / cell), kz = Math.floor(it[2] / cell);
    const key = kx + '_' + kz;
    let b = buckets.get(key);
    if (!b) { b = { kx, kz, items: [] }; buckets.set(key, b); }
    b.items.push(it);
  }
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const cells = [];
  for (const { kx, kz, items } of buckets.values()) {
    const m0 = new THREE.InstancedMesh(geos[0], mat, items.length);
    for (let i = 0; i < items.length; i++) {
      const [x, y, z, s, ry, rx = 0, rz = 0] = items[i];
      dummy.position.set(x, y - ySink * s, z);
      dummy.rotation.set(rx, ry, rz, 'YXZ');
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      m0.setMatrixAt(i, dummy.matrix);
      if (tint) tint(items[i], color);
      else {
        const v = 0.86 + rnd() * 0.28;
        color.setRGB(v * (0.94 + rnd() * 0.12), v, v * (0.88 + rnd() * 0.16));
      }
      m0.setColorAt(i, color);
    }
    m0.instanceMatrix.needsUpdate = true;
    if (m0.instanceColor) m0.instanceColor.needsUpdate = true;
    m0.computeBoundingSphere();
    const meshes = [m0];
    for (let l = 1; l < geos.length; l++) {
      const m = new THREE.InstancedMesh(geos[l], mat, items.length);
      m.instanceMatrix = m0.instanceMatrix;
      m.instanceColor = m0.instanceColor;
      m.boundingSphere = m0.boundingSphere;
      meshes.push(m);
    }
    meshes.forEach((m, l) => {
      m.castShadow = !!shadow[l];
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      m.visible = false;
      if (reflect[l]) m.layers.enable(REFLECT_LAYER);
      if (l === 0 && outline) addOutline(m, outline);
      group.add(m);
    });
    cells.push({ cx: (kx + 0.5) * cell, cz: (kz + 0.5) * cell, R: cell * 0.7072, meshes, st: -1 });
  }
  return cells;
}

// 按相机到分块的距离切换细节级（带 25 m 回差，避免边界闪烁）
export function updateLodCells(cells, cam, d0, d1, hideFar = false) {
  const top = cells.length ? cells[0].meshes.length - 1 : 0;
  for (const c of cells) {
    const d = Math.max(0, Math.hypot(cam.x - c.cx, cam.z - c.cz) - c.R);
    const st = c.st;
    let s;
    if (st < 0) s = d < d0 ? 0 : d < d1 ? 1 : 2;
    else if (st === 0) s = d < d0 + 25 ? 0 : d < d1 + 25 ? 1 : 2;
    else if (st === 1) s = d < d0 - 25 ? 0 : d < d1 + 25 ? 1 : 2;
    else s = d < d0 - 25 ? 0 : d < d1 - 25 ? 1 : 2;
    if (s > top && !hideFar) s = top;
    if (s !== st) {
      c.st = s;
      for (let l = 0; l <= top; l++) c.meshes[l].visible = l === s;
    }
  }
}
