import * as THREE from 'three';
import { GeoBuilder, C, makePropMaterial, addOutline } from './world/kit.js';

// 程序化二次元旅者：刚性分件 + 关节层级 + 程序动画（待机/奔跑/冲刺/跳跃/滑翔/游泳）
function part(parent, gb, mat, outline, pos) {
  const m = new THREE.Mesh(gb.toGeometry(), mat);
  m.castShadow = true;
  if (outline) addOutline(m, outline);
  if (pos) m.position.set(pos[0], pos[1], pos[2]);
  parent.add(m);
  return m;
}

function buildModel() {
  const skin = C(0xffe0cc), skinD = C(0xf4c6b2);
  const hair = C(0x2c3870), hairT = C(0x6c8ee0);
  const coat = C(0xf4efe4), coatD = C(0xd8d0c0);
  const teal = C(0x2f9c95), gold = C(0xe8b84a), navy = C(0x2b3350), boot = C(0x6b4a34), bootT = C(0x8a6248);
  const scarf = C(0xe8553a), scarfD = C(0xc23e2a);
  const white = C(0xffffff);
  const mat = makePropMaterial({ sunScale: 0.62, rim: 0.9 });
  const hairMat = makePropMaterial({ sunScale: 0.62, rim: 1.0, spec: 0.5, band: 0.46 });
  const wingMat = makePropMaterial({ sunScale: 0.62, side: THREE.DoubleSide, rim: 0.4 });
  const out = { width: 1.7, dist: 70, color: 0x2a1f33, mix: 0.35 };
  const J = {};
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const hips = new THREE.Group(); hips.position.y = 0.80; body.add(hips);
  const torso = new THREE.Group(); hips.add(torso);
  J.body = body; J.hips = hips; J.torso = torso;

  // ---- 躯干 ----
  const tg = new GeoBuilder();
  tg.lathe(0, 0, 0, [[0.098, -0.02], [0.112, 0.05], [0.096, 0.17], [0.108, 0.29], [0.124, 0.37], [0.10, 0.42], [0.05, 0.445]], 12, coatD, coat);
  const tm = part(torso, tg, mat, out);
  tm.scale.z = 0.74;
  const ag = new GeoBuilder();
  ag.lathe(0, 0, 0, [[0.152, -0.21], [0.134, -0.08], [0.112, 0.02]], 12, teal, coat);     // 衣摆
  const skirt = part(torso, ag, mat, out);
  skirt.scale.z = 0.8;
  const bg = new GeoBuilder();
  bg.cylinder(0, 0.015, 0, 0.117, 0.117, 0.045, 12, teal, false);                        // 腰带
  bg.box(0, 0.038, 0.118, 0.05, 0.05, 0.02, gold);
  bg.icosa(0.075, 0.04, 0.105, 0.022, 0.022, 0.022, C(0x9ff5ea));                          // 宝石
  bg.limb([0, 0.40, 0], [0, 0.50, 0], 0.04, 0.036, 8, skinD, skin);                       // 脖子
  bg.blob(0, 0.425, 0.005, 0.125, 0.055, 0.112, scarfD, scarf, { detail: 1, jitter: 0.06 }); // 围巾
  bg.box(0, 0.30, 0.098, 0.05, 0.05, 0.012, gold);
  part(torso, bg, mat, out);

  // ---- 头 ----
  const head = new THREE.Group(); head.position.set(0, 0.50, 0); torso.add(head);
  J.head = head;
  const hg = new GeoBuilder();
  hg.blob(0, 0.125, 0.01, 0.135, 0.15, 0.14, skinD, skin, { detail: 2 });
  for (const s of [-1, 1]) hg.blob(s * 0.132, 0.11, 0.0, 0.02, 0.035, 0.03, skinD, skin, { detail: 0 });
  part(head, hg, mat, out);
  const fg = new GeoBuilder();
  for (const s of [-1, 1]) {
    fg.blob(s * 0.052, 0.113, 0.133, 0.03, 0.036, 0.012, white, white, { detail: 1 });
    fg.blob(s * 0.052, 0.110, 0.141, 0.021, 0.028, 0.008, C(0x2a8fb8), C(0x7fe0ee), { detail: 1 });
    fg.blob(s * 0.052, 0.108, 0.147, 0.009, 0.014, 0.004, C(0x1a2440), C(0x1a2440), { detail: 0 });
    fg.blob(s * 0.052 + 0.009, 0.123, 0.150, 0.006, 0.007, 0.003, white, white, { detail: 0 });
    fg.box(s * 0.052, 0.166, 0.130, 0.046, 0.008, 0.012, hair);
    fg.blob(s * 0.088, 0.082, 0.102, 0.022, 0.012, 0.01, C(0xffb4ac), C(0xffb4ac), { detail: 0 });
  }
  fg.box(0, 0.060, 0.137, 0.022, 0.005, 0.008, C(0xc86a5a));
  const face = part(head, fg, mat, null);
  face.castShadow = false;
  const hr = new GeoBuilder();
  hr.blob(0, 0.165, -0.035, 0.156, 0.14, 0.16, hair, hairT, { detail: 2, jitter: 0.03 });
  hr.blob(0, 0.07, -0.075, 0.14, 0.14, 0.10, hair, hair, { detail: 1, jitter: 0.04 });
  for (let i = -2; i <= 2; i++) {
    hr.limb([i * 0.046, 0.238, 0.10], [i * 0.054 + 0.008, 0.148 + Math.abs(i) * 0.01, 0.152 - Math.abs(i) * 0.012], 0.042, 0.008, 6, hair, hairT);
  }
  for (const s of [-1, 1]) hr.limb([s * 0.128, 0.21, 0.045], [s * 0.146, 0.02, 0.07], 0.036, 0.01, 6, hair, hairT);
  hr.limb([0, 0.30, 0.0], [0.03, 0.365, 0.035], 0.012, 0.008, 5, hair, hairT);
  hr.limb([0.03, 0.365, 0.035], [0.075, 0.38, 0.075], 0.008, 0.003, 5, hairT, hairT);
  part(head, hr, hairMat, out);
  const tail = new THREE.Group(); tail.position.set(0, 0.2, -0.16); head.add(tail);
  J.tail = tail;
  const pg = new GeoBuilder();
  pg.cylinder(0, -0.02, 0, 0.03, 0.03, 0.04, 6, gold, true);
  pg.limb([0, 0, 0], [0, -0.32, -0.13], 0.052, 0.04, 7, hair, hairT);
  pg.limb([0, -0.32, -0.13], [0, -0.56, -0.07], 0.04, 0.008, 7, hair, hairT);
  part(tail, pg, hairMat, out);

  // ---- 手臂 ----
  const mkArm = (s) => {
    const sh = new THREE.Group(); sh.position.set(s * 0.165, 0.375, 0); torso.add(sh);
    const ug = new GeoBuilder();
    ug.blob(0, -0.01, 0, 0.062, 0.06, 0.062, coat, coat, { detail: 1 });
    ug.limb([0, 0, 0], [0, -0.24, 0], 0.052, 0.046, 8, coat, coatD);
    part(sh, ug, mat, out);
    const el = new THREE.Group(); el.position.set(0, -0.24, 0); sh.add(el);
    const fg2 = new GeoBuilder();
    fg2.limb([0, 0, 0], [0, -0.22, 0], 0.043, 0.036, 8, teal, navy);
    fg2.cylinder(0, -0.21, 0, 0.042, 0.042, 0.03, 8, gold, true);
    fg2.blob(0, -0.258, 0, 0.034, 0.045, 0.03, skinD, skin, { detail: 1 });
    part(el, fg2, mat, out);
    return { sh, el };
  };
  J.armL = mkArm(1); J.armR = mkArm(-1);

  // ---- 腿 ----
  const mkLeg = (s) => {
    const hip = new THREE.Group(); hip.position.set(s * 0.082, -0.02, 0); hips.add(hip);
    const tg2 = new GeoBuilder();
    tg2.limb([0, 0, 0], [0, -0.36, 0], 0.068, 0.052, 8, skin, skinD);
    tg2.cylinder(0, -0.15, 0, 0.079, 0.073, 0.16, 8, navy, false, false);
    part(hip, tg2, mat, out);
    const kn = new THREE.Group(); kn.position.set(0, -0.36, 0); hip.add(kn);
    const sg = new GeoBuilder();
    sg.limb([0, 0, 0], [0, -0.34, 0], 0.05, 0.04, 8, navy, navy);
    sg.cylinder(0, -0.3, 0, 0.056, 0.06, 0.17, 8, boot, true, false, bootT);
    sg.cylinder(0, -0.145, 0, 0.062, 0.062, 0.025, 8, gold, false);
    sg.blob(0, -0.37, 0.035, 0.052, 0.045, 0.105, boot, bootT, { detail: 1, squash: 0.4 });
    part(kn, sg, mat, out);
    return { hip, kn };
  };
  J.legL = mkLeg(1); J.legR = mkLeg(-1);

  // ---- 围巾飘带 ----
  J.scarf = [];
  for (const s of [-1, 1]) {
    const a = new THREE.Group(); a.position.set(s * 0.05, 0.43, -0.105); torso.add(a);
    const g1 = new GeoBuilder(); g1.box(0, -0.13, 0, 0.085, 0.26, 0.018, scarf);
    part(a, g1, mat, out);
    const b = new THREE.Group(); b.position.set(0, -0.26, 0); a.add(b);
    const g2 = new GeoBuilder(); g2.box(0, -0.12, 0, 0.075, 0.24, 0.016, scarfD);
    part(b, g2, mat, out);
    J.scarf.push({ a, b, ph: s * 0.9 });
  }

  // ---- 风之翼（滑翔时展开） ----
  const glider = new THREE.Group(); glider.position.set(0, 0.36, -0.11); torso.add(glider);
  J.glider = glider;
  const wg = new GeoBuilder();
  const tips = [-10, 10, 30, 52].map((d) => (d * Math.PI) / 180);
  const mA = C(0xc6f6ee), mB = C(0x8fe0d6), rib = C(0xe8b84a);
  for (const s of [1, -1]) {
    const T = tips.map((a) => [s * 1.3 * Math.cos(a), 1.3 * Math.sin(a), 0]);
    for (let i = 0; i < T.length - 1; i++) {
      if (s > 0) wg.tri([0, 0, 0], T[i], T[i + 1], i % 2 ? mA : mB);
      else wg.tri([0, 0, 0], T[i + 1], T[i], i % 2 ? mA : mB);
    }
    for (const t of T) wg.beam([0, 0, 0], t, 0.035, 0.035, rib);
  }
  wg.blob(0, 0, 0.02, 0.09, 0.09, 0.05, gold, C(0x9ff5ea), { detail: 1 });
  const wing = new THREE.Mesh(wg.toGeometry(), wingMat);
  glider.add(wing);
  glider.scale.setScalar(0.001);
  glider.visible = false;
  return { root, J };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function turnToward(cur, target, maxStep) {
  let d = target - cur;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return cur + clamp(d, -maxStep, maxStep);
}

export class Player {
  constructor({ world, veg, props }) {
    this.world = world; this.veg = veg; this.props = props;
    const { root, J } = buildModel();
    this.group = root; this.J = J;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.state = 'ground';
    this.stamina = 100;
    this.rest = 0;
    this.exhausted = false;
    this.sprinting = false;
    this.speedH = 0;
    this.phase = 0;
    this.coyote = 0;
    this.gliderK = 0;
    this.active = false;       // 是否由玩家操控（飞行模式下只播放待机）
    this.cur = {
      bodyPitch: 0, bodyY: 0, bodyRoll: 0, torsoLean: 0, torsoTwist: 0, headPitch: 0,
      shLs: 0, shLr: 0.12, elL: 0.15, shRs: 0, shRr: 0.12, elR: 0.15,
      hipL: 0, hipLo: 0, kneeL: 0, hipR: 0, hipRo: 0, kneeR: 0,
    };
    this.T = { ...this.cur };
    this.headWorld = new THREE.Vector3();
  }

  teleport(x, z, yaw = this.yaw, y = null) {
    const ter = this.world.heightAt(x, z);
    this.pos.set(x, y != null ? y : Math.max(ter, -0.4), z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.state = ter < -1.15 ? 'swim' : 'ground';
    this.group.position.copy(this.pos);
    this.group.rotation.y = yaw;
  }

  groundAt(x, z, y) {
    let g = this.world.heightAt(x, z);
    const ps = this.props.platforms;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      const dx = x - p.x, dz = z - p.z, c = Math.cos(p.rot), s = Math.sin(p.rot);
      const lx = c * dx - s * dz, lz = s * dx + c * dz;
      if (Math.abs(lx) < p.hx && Math.abs(lz) < p.hz && y > p.top - 0.75) g = Math.max(g, p.top);
    }
    return g;
  }

  resolve() {
    const p = this.pos, R = 0.34;
    const bs = this.props.colliders;
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i];
      const dx = p.x - b.x, dz = p.z - b.z, c = Math.cos(b.rot), s = Math.sin(b.rot);
      const lx = c * dx - s * dz, lz = s * dx + c * dz;
      const qx = clamp(lx, -b.hx, b.hx), qz = clamp(lz, -b.hz, b.hz);
      const ex = lx - qx, ez = lz - qz;
      const d2 = ex * ex + ez * ez;
      if (d2 > R * R) continue;
      let nx, nz, pen;
      if (d2 > 1e-8) { const d = Math.sqrt(d2); nx = ex / d; nz = ez / d; pen = R - d; }
      else {
        const px = b.hx - Math.abs(lx), pz = b.hz - Math.abs(lz);
        if (px < pz) { nx = lx >= 0 ? 1 : -1; nz = 0; pen = px + R; } else { nx = 0; nz = lz >= 0 ? 1 : -1; pen = pz + R; }
      }
      p.x += (c * nx + s * nz) * pen; p.z += (-s * nx + c * nz) * pen;
    }
    const cs = this.props.circles;
    for (let i = 0; i < cs.length; i++) {
      const k = cs[i];
      const dx = p.x - k.x, dz = p.z - k.z, rr = k.r + R;
      const d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-8) { const d = Math.sqrt(d2); p.x = k.x + (dx / d) * rr; p.z = k.z + (dz / d) * rr; }
    }
    if (this.veg) this.veg.collide(p, R);
    p.x = clamp(p.x, -3900, 3900); p.z = clamp(p.z, -3900, 3900);
  }

  update(dt, t, camYaw, keys, pressed) {
    const p = this.pos, v = this.vel, K = keys;
    let mx = 0, mz = 0;
    if (this.active) {
      if (K.has('KeyW') || K.has('ArrowUp')) mz += 1;
      if (K.has('KeyS') || K.has('ArrowDown')) mz -= 1;
      if (K.has('KeyD') || K.has('ArrowRight')) mx += 1;
      if (K.has('KeyA') || K.has('ArrowLeft')) mx -= 1;
    }
    const moving = mx !== 0 || mz !== 0;
    let dx = 0, dz = 0;
    if (moving) {
      const fx = Math.sin(camYaw), fz = -Math.cos(camYaw);
      dx = fx * mz + Math.cos(camYaw) * mx; dz = fz * mz + Math.sin(camYaw) * mx;
      const l = Math.hypot(dx, dz); dx /= l; dz /= l;
    }
    const shift = this.active && (K.has('ShiftLeft') || K.has('ShiftRight'));
    if (!shift) this.exhausted = false;
    else if (this.stamina <= 0) this.exhausted = true;
    if (this.stamina > 25) this.exhausted = false;
    const wantSprint = shift && moving && !this.exhausted && this.state !== 'swim';
    const jump = this.active && pressed.has('Space');
    let sprint = false;

    if (this.state === 'swim') {
      this.accel(dx * 3.0, dz * 3.0, dt, 5);
      p.x += v.x * dt; p.z += v.z * dt;
      this.resolve();
      const ter = this.world.heightAt(p.x, p.z);
      if (ter > -1.05) { this.state = 'ground'; p.y = ter; v.y = 0; }
      else p.y += (-0.40 - p.y) * Math.min(1, dt * 8);
      this.stamina = Math.min(100, this.stamina + 14 * dt);
    } else {
      const grounded = this.state === 'ground';
      sprint = wantSprint && grounded;
      const sp = this.state === 'glide' ? 9.5 : sprint ? 10.5 : 6.2;
      this.accel(dx * sp, dz * sp, dt, grounded ? 11 : this.state === 'glide' ? 2.4 : 3.2);
      if (jump) {
        if (grounded || this.coyote > 0) { v.y = 9.4; this.state = 'air'; this.coyote = 0; }
        else if (this.state === 'air' && this.stamina > 4) this.state = 'glide';
        else if (this.state === 'glide') this.state = 'air';
      }
      if (this.state === 'glide') {
        v.y += (-2.1 - v.y) * Math.min(1, dt * 6);
        this.stamina -= 6.5 * dt;
        if (this.stamina <= 0) { this.stamina = 0; this.state = 'air'; }
      } else if (this.state === 'air') {
        v.y = Math.max(-42, v.y - 27 * dt);
      }
      let nx = p.x + v.x * dt, nz = p.z + v.z * dt;
      if (this.state === 'ground') {
        // 陡坡：去掉上坡分量并顺坡下滑
        const H = this.world.heightAt, e = 0.6;
        const gx = (H(nx + e, nz) - H(nx - e, nz)) / (2 * e), gz = (H(nx, nz + e) - H(nx, nz - e)) / (2 * e);
        const gl = Math.hypot(gx, gz);
        if (gl > 1.15 && H(nx, nz) > -0.5) {
          const ux = gx / gl, uz = gz / gl;
          const up = (nx - p.x) * ux + (nz - p.z) * uz;
          if (up > 0) { nx -= ux * up; nz -= uz * up; }
          nx -= ux * 4.5 * dt; nz -= uz * 4.5 * dt;
        }
      }
      p.x = nx; p.z = nz;
      this.resolve();
      const gy = this.groundAt(p.x, p.z, p.y);
      const ter = this.world.heightAt(p.x, p.z);
      if (this.state === 'ground') {
        if (ter < -1.15 && gy === ter) { this.state = 'swim'; v.y = 0; }
        else if (p.y > gy + 0.6) { this.state = 'air'; this.coyote = 0.12; }
        else { p.y += (gy - p.y) * Math.min(1, dt * 18); v.y = 0; }
      } else {
        p.y += v.y * dt;
        if (p.y <= gy) {
          if (ter < -1.15 && gy === ter) { this.state = 'swim'; p.y = -0.4; v.y = 0; }
          else { p.y = gy; v.y = 0; this.state = 'ground'; }
        }
      }
      this.coyote -= dt;
      if (sprint) { this.stamina = Math.max(0, this.stamina - 9 * dt); this.rest = 0.8; }
      else if (this.state === 'ground') { this.rest -= dt; if (this.rest <= 0) this.stamina = Math.min(100, this.stamina + 28 * dt); }
    }
    const sp = Math.hypot(v.x, v.z);
    if (moving && sp > 0.3) this.yaw = turnToward(this.yaw, Math.atan2(v.x, v.z), 13 * dt);
    this.sprinting = sprint && sp > 7;
    this.speedH = sp;
    this.phase += (dt * 6.283 * sp) / (1.3 + 0.14 * sp);
    this.pose(dt, t);
    this.group.position.copy(p);
    this.group.rotation.y = this.yaw;
    this.headWorld.set(p.x, p.y + 1.72, p.z);
  }

  accel(tx, tz, dt, rate) {
    const k = 1 - Math.exp(-dt * rate);
    this.vel.x += (tx - this.vel.x) * k;
    this.vel.z += (tz - this.vel.z) * k;
  }

  pose(dt, t) {
    const T = this.T, c = this.cur, s = this.state, sp = this.speedH;
    const run = Math.min(1, sp / 6.2);
    const ph = this.phase;
    const breathe = Math.sin(t * 1.7);
    T.bodyPitch = 0; T.bodyY = breathe * 0.004; T.bodyRoll = 0;
    T.torsoLean = 0.02 + breathe * 0.01; T.torsoTwist = 0; T.headPitch = 0;
    T.shLs = 0; T.shRs = 0; T.shLr = 0.12 + breathe * 0.01; T.shRr = 0.12 + breathe * 0.01; T.elL = 0.15; T.elR = 0.15;
    T.hipL = 0; T.hipR = 0; T.hipLo = 0; T.hipRo = 0; T.kneeL = 0; T.kneeR = 0;
    if (s === 'ground' && run > 0.05) {
      const sprint = this.sprinting;
      const A = sprint ? 1.15 : 0.85;
      const sL = Math.sin(ph), cL = Math.cos(ph);
      T.hipL = A * sL * run; T.hipR = -A * sL * run;
      T.kneeL = (0.2 + 1.25 * Math.pow(Math.max(0, cL), 1.3)) * run + 0.05;
      T.kneeR = (0.2 + 1.25 * Math.pow(Math.max(0, -cL), 1.3)) * run + 0.05;
      T.bodyY = Math.abs(sL) * 0.045 * run - 0.02 * run;
      T.torsoLean = (sprint ? 0.36 : 0.14) * run;
      T.torsoTwist = 0.14 * sL * run;
      if (sprint) { T.shLs = 1.0; T.shRs = 1.0; T.shLr = 0.3; T.shRr = 0.3; T.elL = 0.35; T.elR = 0.35; T.headPitch = -0.25; }
      else { T.shLs = -0.75 * sL * run; T.shRs = 0.75 * sL * run; T.elL = 0.9 * run + 0.2; T.elR = 0.9 * run + 0.2; T.shLr = 0.14; T.shRr = 0.14; }
    } else if (s === 'air') {
      const up = this.vel.y > 0;
      T.hipL = up ? 0.75 : 0.3; T.kneeL = up ? 1.1 : 0.5; T.hipR = up ? -0.25 : -0.1; T.kneeR = up ? 0.5 : 0.35;
      T.shLs = up ? 0.9 : 0.2; T.shRs = up ? 0.5 : 0.2; T.shLr = up ? 0.5 : 1.1; T.shRr = up ? 0.5 : 1.1; T.elL = 0.4; T.elR = 0.4;
      T.torsoLean = up ? 0.1 : -0.05; T.headPitch = up ? -0.15 : 0.1;
    } else if (s === 'glide') {
      T.bodyPitch = 1.05; T.torsoLean = 0.05; T.headPitch = -0.85;
      T.shLs = -0.2; T.shRs = -0.2; T.shLr = 1.25; T.shRr = 1.25; T.elL = 0.1; T.elR = 0.1;
      T.hipL = -0.15 + Math.sin(t * 1.3) * 0.05; T.hipR = -0.15 - Math.sin(t * 1.3) * 0.05; T.kneeL = 0.2; T.kneeR = 0.3;
      T.bodyRoll = Math.sin(t * 0.9) * 0.04;
    } else if (s === 'swim') {
      const w = Math.sin(t * 3.2);
      T.bodyPitch = 1.2 * run + 0.25 * (1 - run); T.headPitch = -0.9 * run - 0.2 * (1 - run);
      T.shLs = 1.2 + 1.1 * w; T.shRs = 1.2 - 1.1 * w; T.shLr = 0.5; T.shRr = 0.5; T.elL = 0.3; T.elR = 0.3;
      T.hipL = 0.25 * w; T.hipR = -0.25 * w; T.kneeL = 0.25; T.kneeR = 0.25;
      T.bodyY = Math.sin(t * 2.1) * 0.03;
    }
    const k = 1 - Math.exp(-dt * 16);
    for (const key in c) c[key] += (T[key] - c[key]) * k;
    const J = this.J;
    J.body.position.y = c.bodyY; J.body.rotation.set(c.bodyPitch, 0, c.bodyRoll);
    J.torso.rotation.set(c.torsoLean, c.torsoTwist, 0);
    J.head.rotation.set(c.headPitch, -c.torsoTwist * 0.7, 0);
    J.armL.sh.rotation.set(-c.shLs, 0, c.shLr); J.armL.el.rotation.x = -c.elL;
    J.armR.sh.rotation.set(-c.shRs, 0, -c.shRr); J.armR.el.rotation.x = -c.elR;
    J.legL.hip.rotation.set(-c.hipL, 0, c.hipLo); J.legL.kn.rotation.x = c.kneeL;
    J.legR.hip.rotation.set(-c.hipR, 0, -c.hipRo); J.legR.kn.rotation.x = c.kneeR;
    // 围巾与马尾随速度飘动
    const flow = Math.min(1.3, sp * 0.1) + (s === 'glide' ? 1.0 : 0) + (s === 'air' ? 0.5 : 0);
    for (const sc of J.scarf) {
      const fl = Math.sin(t * 9.0 + sc.ph) * 0.09 * Math.min(1, flow + 0.25);
      sc.a.rotation.x = -(0.22 + flow * 0.95 + fl) - c.bodyPitch * 0.9;
      sc.b.rotation.x = -(0.12 + flow * 0.25 + Math.sin(t * 7.3 + sc.ph * 2) * 0.14 * Math.min(1, flow + 0.2));
    }
    J.tail.rotation.x = -(0.1 + flow * 0.75 + Math.sin(t * 5.2) * 0.06) - c.bodyPitch * 0.6;
    const gk = s === 'glide' ? 1 : 0;
    this.gliderK += (gk - this.gliderK) * (1 - Math.exp(-dt * 10));
    J.glider.visible = this.gliderK > 0.02;
    if (J.glider.visible) J.glider.scale.setScalar(Math.max(0.001, this.gliderK));
  }
}
