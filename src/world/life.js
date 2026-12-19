import * as THREE from 'three';
import { GeoBuilder, C, makePropMaterial } from './kit.js';
import { LAKE, WINDMILL } from '../layout.js';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildLife(world) {
  const group = new THREE.Group();
  const rnd = mulberry32(5150);

  // ============ 热气球 ============
  const balloon = new THREE.Group();
  {
    const gb = new GeoBuilder();
    const coral = C(0xe0634a), coralD = C(0xc44a36), cream = C(0xf6efdc), creamD = C(0xe3d9c0), teal = C(0x2f7f8c), brown = C(0x7a4a3a), dark = C(0x3a3a40);
    const profile = [[-11.0, 2.7], [-9.2, 5.2], [-6.2, 7.3], [-2.6, 8.5], [1.2, 8.6], [4.8, 7.5], [7.8, 5.4], [9.9, 2.8], [11.2, 0.3]];
    const gores = 12;
    for (let r = 0; r < profile.length - 1; r++) {
      const [y0, r0] = profile[r], [y1, r1] = profile[r + 1];
      for (let k = 0; k < gores; k++) {
        const a0 = (k / gores) * Math.PI * 2, a1 = ((k + 1) / gores) * Math.PI * 2;
        const A = [Math.cos(a0) * r0, y0, Math.sin(a0) * r0];
        const B = [Math.cos(a1) * r0, y0, Math.sin(a1) * r0];
        const Cc = [Math.cos(a1) * r1, y1, Math.sin(a1) * r1];
        const D = [Math.cos(a0) * r1, y1, Math.sin(a0) * r1];
        let col;
        const even = k % 2 === 0;
        if (r === 0 || r === profile.length - 2) col = brown; // 上下口加深
        else if (r === 2 || r === 5) col = even ? teal : creamD; // 色带
        else col = even ? (r === 1 ? coralD : coral) : (r === 1 ? creamD : cream);
        if (r === 1 && !even) col = creamD;
        gb.quad(A, D, Cc, B, col);
      }
    }
    // 吊篮
    gb.box(0, -18.2, 0, 1.7, 1.25, 1.7, C(0x8a5a34), 0, C(0x9c6c40));
    gb.box(0, -17.52, 0, 1.85, 0.16, 1.85, C(0x6a4326));
    for (const [rx, rz] of [[-0.78, -0.78], [0.78, -0.78], [-0.78, 0.78], [0.78, 0.78]]) {
      gb.box(rx, -14.2, rz, 0.06, 6.2, 0.06, dark);
    }
    const body = new THREE.Mesh(gb.toGeometry(), makePropMaterial());
    body.castShadow = true;
    body.frustumCulled = false;
    balloon.add(body);
    // 燃烧器火光
    const g = new GeoBuilder();
    g.icosa(0, -16.4, 0, 0.42, 0.55, 0.42, C(0xffb050), C(0xffe9a8), 0.15, 3);
    const glow = new THREE.Mesh(g.toGeometry(), makePropMaterial({ emissive: 1.0 }));
    balloon.add(glow);
    const burnMat = glow.material;
    group.add(balloon);
    balloon.userData.glowMat = burnMat;
  }

  // ============ 飞鸟群 ============
  const BIRDS = 46;
  let birdGeo = (() => {
    const pos = [], nor = [], col = [], idx = [];
    const c = new THREE.Color(0x3a4050);
    const add = (x, y, z) => { pos.push(x, y, z); nor.push(0, 1, 0); col.push(c.r, c.g, c.b); return pos.length / 3 - 1; };
    const nose = add(0, 0, -0.34), tail = add(0, 0.04, 0.2);
    const lt = add(-1.25, 0.22, 0.16), lm = add(-0.5, 0.06, -0.14), lb = add(-0.28, 0, 0.14);
    const rt = add(1.25, 0.22, 0.16), rm = add(0.5, 0.06, -0.14), rb = add(0.28, 0, 0.14);
    idx.push(nose, lt, lm, nose, lm, lb, nose, lb, tail, nose, rc(rm), rc(rt), nose, rb, rm, nose, tail, rb);
    function rc(i) { return i; }
    // 修正右翼绕序（朝上）
    idx.length = 0;
    idx.push(nose, lm, lt, nose, lb, lm, nose, tail, lb, nose, rt, rm, nose, rm, rb, nose, rb, tail);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  })();
  const birdMat = makePropMaterial({ side: THREE.DoubleSide });
  const birdMesh = new THREE.InstancedMesh(birdGeo, birdMat, BIRDS);
  birdMesh.frustumCulled = false;
  group.add(birdMesh);
  const birds = [];
  for (let i = 0; i < BIRDS; i++) {
    const flock = i < 28 ? 0 : 1;
    const cx = flock === 0 ? LAKE.center[0] + 80 : WINDMILL.x - 500;
    const cz = flock === 0 ? LAKE.center[1] - 40 : WINDMILL.z - 350;
    const R = flock === 0 ? 240 + rnd() * 360 : 140 + rnd() * 140;
    birds.push({
      cx, cz, R,
      alt: (flock === 0 ? 70 : 150) + rnd() * 90,
      ang0: rnd() * Math.PI * 2,
      w: (flock === 0 ? 0.055 : 0.08) + rnd() * 0.03,
      dirSign: flock === 0 ? 1 : -1,
      phase: rnd() * 6.28,
      wob: 0.5 + rnd() * 0.9,
      scale: 1.6 + rnd() * 1.1,
    });
  }

  const dummy = new THREE.Object3D();
  let pathAng = 0.3;

  return {
    group,
    update(dt, t) {
      // 热气球：绕湖盘旋
      pathAng += dt * 0.014;
      const bx = LAKE.center[0] + Math.cos(pathAng) * 760;
      const bz = LAKE.center[1] + Math.sin(pathAng) * 470 - 60;
      const by = 235 + Math.sin(t * 0.21) * 14;
      balloon.position.set(bx, by, bz);
      balloon.rotation.y = t * 0.02;
      balloon.rotation.z = Math.sin(t * 0.33) * 0.025;
      balloon.userData.glowMat.uniforms.uEmissive.value = 1.6 + Math.sin(t * 7.0) * 0.5;

      // 鸟群
      for (let i = 0; i < BIRDS; i++) {
        const b = birds[i];
        const a = b.ang0 + t * b.w * b.dirSign;
        const r = b.R * (1 + 0.08 * Math.sin(t * 0.2 * b.wob + b.phase));
        const x = b.cx + Math.cos(a) * r * 1.25;
        const z = b.cz + Math.sin(a) * r * 0.8;
        const y = b.alt + Math.sin(t * 0.5 * b.wob + b.phase) * 7;
        dummy.position.set(x, y, z);
        // 朝向切线方向
        const tx = -Math.sin(a) * 1.25 * b.dirSign, tz = Math.cos(a) * 0.8 * b.dirSign;
        dummy.rotation.set(0, Math.atan2(-tz, tx), 0);
        dummy.rotateZ(Math.sin(t * 5.5 * b.wob + b.phase) * 0.28);
        dummy.rotateX(-0.12);
        dummy.scale.setScalar(b.scale);
        dummy.updateMatrix();
        birdMesh.setMatrixAt(i, dummy.matrix);
      }
      birdMesh.instanceMatrix.needsUpdate = true;
    },
  };
}
