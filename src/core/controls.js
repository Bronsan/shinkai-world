import * as THREE from 'three';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const _t = new THREE.Vector3();

// 相机：自由飞行（fly）与第三人称跟随（third）两种模式
export class CameraRig {
  constructor(camera, dom, world) {
    this.camera = camera;
    this.dom = dom;
    this.world = world;
    this.pos = new THREE.Vector3(0, 60, 0);
    this.yaw = 0; this.pitch = 0;
    this.tYaw = 0; this.tPitch = 0;
    this.vel = new THREE.Vector3();
    this.keys = new Set();
    this.pressed = new Set();
    this.fly = null;
    this.speed = 42;
    this.minClearance = 2.2;
    this.dragging = 0;
    this.lastX = 0; this.lastY = 0;
    this.enabled = true;
    this.ride = false;           // 乘车模式：相机围绕列车自由环视
    this.baseYaw = 0;            // 乘车模式下随车体/轨道变化的基准偏航
    this.rideDist = 14;
    this.rideDistT = 14;
    // 第三人称
    this.mode = 'fly';
    this.player = null;
    this.orbit = { yaw: 0, tYaw: 0, pitch: -0.16, tPitch: -0.16, dist: 4.8, tDist: 4.8 };
    this.curDist = 4.8;
    this.target = new THREE.Vector3();
    this.blend = null;
    this.time = 0;
    this.bind();
  }

  bind() {
    const dom = this.dom;
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    dom.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      try { dom.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      this.fly = null;
      if (this.onInput) this.onInput();
      if (e.button === 2 || (e.button === 0 && e.shiftKey)) this.dragging = 2;
      else if (e.button === 0) this.dragging = 1;
      this.lastX = e.clientX; this.lastY = e.clientY;
      dom.classList.add('dragging');
    });
    dom.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX, dy = e.clientY - this.lastY;
      this.lastX = e.clientX; this.lastY = e.clientY;
      if (this.dragging === 1) {
        if (this.mode === 'third') {
          this.orbit.tYaw += dx * 0.0042;
          this.orbit.tPitch = clamp(this.orbit.tPitch - dy * 0.0034, -1.25, 0.5);
          return;
        }
        this.tYaw += dx * 0.0034;
        this.tPitch += dy * 0.0030;
        this.tPitch = Math.max(-1.42, Math.min(1.42, this.tPitch));
      } else {
        if (this.ride || this.mode === 'third') return;
        const s = 0.0016 * (12 + Math.max(0, this.pos.y - this.groundY()));
        const r = this.rightVec();
        const f = this.forwardVec();
        const u = new THREE.Vector3().crossVectors(r, f);
        this.pos.addScaledVector(r, -dx * s).addScaledVector(u, dy * s);
      }
    });
    const end = (e) => {
      this.dragging = 0;
      dom.classList.remove('dragging');
      try { dom.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    };
    dom.addEventListener('pointerup', end);
    dom.addEventListener('pointercancel', end);
    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (!this.enabled) return;
      this.fly = null;
      const d = Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 240);
      if (this.mode === 'third') {
        this.orbit.tDist = clamp(this.orbit.tDist + d * 0.006, 2.0, 13);
        return;
      }
      if (this.ride) {
        this.rideDistT = Math.max(5.5, Math.min(32, this.rideDistT + d * 0.03));
        return;
      }
      if (this.onInput) this.onInput();
      const f = this.forwardVec();
      const dist = 0.34 * (14 + Math.abs(d) * 0.55);
      this.pos.addScaledVector(f, -Math.sign(d) * dist);
    }, { passive: false });
    window.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        if (this.mode === 'fly') {
          if (this.fly) this.fly = null;
          if (this.onInput) this.onInput();
        }
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  groundY() { return this.world.heightAt(this.pos.x, this.pos.z); }

  forwardVec() {
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    return new THREE.Vector3(sy * cp, sp, -cy * cp);
  }
  rightVec() {
    return new THREE.Vector3(Math.cos(this.yaw), 0, Math.sin(this.yaw));
  }

  lookAt(target, dur = 2.8, fromPos = null, extraHeight = 0) {
    const p = fromPos ? fromPos.clone() : this.pos.clone();
    const dx = target.x - p.x, dy = target.y - p.y, dz = target.z - p.z;
    const horiz = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, -dz);
    const pitch = Math.atan2(dy, horiz);
    this.flyTo(p, yaw, pitch, dur);
  }

  flyTo(pos, yaw, pitch, dur = 2.8) {
    this.fly = {
      t: 0, dur, fromPos: this.pos.clone(), toPos: pos.clone(),
      fromYaw: this.yaw, toYaw: yaw, fromPitch: this.pitch, toPitch: pitch,
    };
    let d = yaw - this.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.fly.toYaw = this.yaw + d;
  }

  // 切换飞行 / 第三人称。切到第三人称时把角色放到视线落地的位置。
  setMode(mode) {
    if (mode === this.mode || !this.player) return;
    const p = this.player;
    if (mode === 'third') {
      const cp = Math.cos(this.pitch);
      const fx = Math.sin(this.yaw) * cp, fy = Math.sin(this.pitch), fz = -Math.cos(this.yaw) * cp;
      let hx = this.pos.x + fx * 24, hz = this.pos.z + fz * 24, hy = Math.max(this.world.heightAt(hx, hz), -0.4);
      for (let d = 6; d < 600; d += 2) {
        const x = this.pos.x + fx * d, y = this.pos.y + fy * d, z = this.pos.z + fz * d;
        const g = this.world.heightAt(x, z);
        if (y <= g) { hx = x; hz = z; hy = Math.max(g, -0.4); break; }
      }
      p.teleport(hx, hz, Math.PI - this.yaw);
      p.active = true;
      this.orbit.yaw = this.orbit.tYaw = this.yaw;
      this.orbit.pitch = this.orbit.tPitch = clamp(this.pitch, -0.6, 0.25);
      this.target.set(p.pos.x, p.pos.y + 1.4, p.pos.z);
      this.curDist = this.orbit.dist;
      this.blend = { t: 0, dur: 1.2, from: this.pos.clone(), fromYaw: this.yaw, fromPitch: this.pitch };
      this.fly = null; this.ride = false;
      this.vel.set(0, 0, 0);
      this.mode = 'third';
    } else {
      p.active = false;
      this.mode = 'fly';
      this.blend = null;
      this.tYaw = this.yaw; this.tPitch = this.pitch;
      this.vel.set(0, 0, 0);
    }
  }

  updateThird(dt) {
    const p = this.player, o = this.orbit, K = this.keys;
    const kr = 1 - Math.exp(-dt * 14);
    if (K.has('KeyQ')) o.tYaw -= 1.9 * dt;
    if (K.has('KeyE')) o.tYaw += 1.9 * dt;
    o.yaw += (o.tYaw - o.yaw) * kr;
    o.pitch += (o.tPitch - o.pitch) * kr;
    o.dist += (o.tDist - o.dist) * kr;
    p.update(dt, this.time, o.yaw, K, this.pressed);
    const tx = p.pos.x, ty = p.pos.y + (p.state === 'glide' ? 1.25 : 1.4), tz = p.pos.z;
    if (this.target.distanceToSquared(_t.set(tx, ty, tz)) > 400) this.target.set(tx, ty, tz);
    const kt = 1 - Math.exp(-dt * 16);
    this.target.x += (tx - this.target.x) * kt; this.target.z += (tz - this.target.z) * kt;
    this.target.y += (ty - this.target.y) * (1 - Math.exp(-dt * 9));
    const cp = Math.cos(o.pitch), sp = Math.sin(o.pitch);
    const fx = Math.sin(o.yaw) * cp, fy = sp, fz = -Math.cos(o.yaw) * cp;
    // 相机避障：沿视线采样，被地形挡住就拉近
    let dist = o.dist;
    const N = 14;
    for (let i = 1; i <= N; i++) {
      const d = (o.dist * i) / N;
      const x = this.target.x - fx * d, y = this.target.y - fy * d, z = this.target.z - fz * d;
      if (y < Math.max(this.world.heightAt(x, z), 0) + 0.4) { dist = Math.max(0.7, (o.dist * (i - 1)) / N); break; }
    }
    this.curDist += (dist - this.curDist) * (1 - Math.exp(-dt * (dist < this.curDist ? 30 : 5)));
    const cd = this.curDist;
    const cx = this.target.x - fx * cd, cz = this.target.z - fz * cd;
    let cy = this.target.y - fy * cd;
    const gy = Math.max(this.world.heightAt(cx, cz), 0) + 0.35;
    if (cy < gy) cy = gy;
    if (this.blend) {
      const b = this.blend;
      b.t += dt;
      const u = Math.min(1, b.t / b.dur), s = u * u * (3 - 2 * u);
      this.pos.set(b.from.x + (cx - b.from.x) * s, b.from.y + (cy - b.from.y) * s, b.from.z + (cz - b.from.z) * s);
      let dy = o.yaw - b.fromYaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      this.yaw = b.fromYaw + dy * s; this.pitch = b.fromPitch + (o.pitch - b.fromPitch) * s;
      if (u >= 1) this.blend = null;
    } else {
      this.pos.set(cx, cy, cz); this.yaw = o.yaw; this.pitch = o.pitch;
    }
    this.tYaw = this.yaw; this.tPitch = this.pitch;
  }

  update(dt) {
    this.time += dt;
    if (this.mode === 'third') {
      this.updateThird(dt);
      this.pressed.clear();
      return;
    }
    const k = 1 - Math.exp(-dt * 12);
    if (this.ride) {
      this.fly = null;
      const kr = 1 - Math.exp(-dt * 10);
      this.tPitch = Math.max(-0.95, Math.min(0.55, this.tPitch));
      this.yaw += (this.tYaw - this.yaw) * kr;
      this.pitch += (this.tPitch - this.pitch) * kr;
      this.pitch = Math.max(-0.98, Math.min(0.6, this.pitch));
      this.vel.set(0, 0, 0);
      this.pressed.clear();
      return;
    }
    if (this.fly) {
      const f = this.fly;
      f.t += dt;
      const u = Math.min(1, f.t / f.dur);
      const s = u * u * u * (u * (u * 6 - 15) + 10);
      this.pos.lerpVectors(f.fromPos, f.toPos, s);
      this.tYaw = f.fromYaw + (f.toYaw - f.fromYaw) * s;
      this.tPitch = f.fromPitch + (f.toPitch - f.fromPitch) * s;
      this.yaw = this.tYaw; this.pitch = this.tPitch;
      this.clampPos();
      if (u >= 1) this.fly = null;
      this.pressed.clear();
      return;
    }
    const K = this.keys;
    let mx = 0, my = 0, mz = 0;
    if (K.has('KeyW') || K.has('ArrowUp')) mz += 1;
    if (K.has('KeyS') || K.has('ArrowDown')) mz -= 1;
    if (K.has('KeyD') || K.has('ArrowRight')) mx += 1;
    if (K.has('KeyA') || K.has('ArrowLeft')) mx -= 1;
    if (K.has('KeyE') || K.has('Space')) my += 1;
    if (K.has('KeyQ')) my -= 1;
    const fast = (K.has('ShiftLeft') || K.has('ShiftRight')) ? 3.2 : 1;
    const slow = K.has('AltLeft') ? 0.25 : 1;
    const sp = this.speed * fast * slow * (1 + Math.max(0, this.pos.y - this.groundY()) * 0.004);
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), spn = Math.sin(this.pitch);
    const fwd = new THREE.Vector3(sy * cp, spn, -cy * cp);
    const right = new THREE.Vector3(cy, 0, sy);
    const target = new THREE.Vector3().addScaledVector(fwd, mz).addScaledVector(right, mx);
    target.y += my;
    if (target.lengthSq() > 0) target.normalize().multiplyScalar(sp);
    this.vel.lerp(target, 1 - Math.exp(-dt * 7));
    this.pos.addScaledVector(this.vel, dt);

    this.yaw += (this.tYaw - this.yaw) * k;
    this.pitch += (this.tPitch - this.pitch) * k;
    this.clampPos();
    this.pressed.clear();
  }

  clampPos() {
    const lim = 3980;
    this.pos.x = Math.max(-lim, Math.min(lim, this.pos.x));
    this.pos.z = Math.max(-lim, Math.min(lim, this.pos.z));
    const gy = Math.max(this.groundY(), 0.0) + this.minClearance;
    if (this.pos.y < gy) { this.pos.y = gy; if (this.vel.y < 0) this.vel.y = 0; }
    if (this.pos.y > 3800) this.pos.y = 3800;
  }

  apply(camera) {
    camera.position.copy(this.pos);
    camera.rotation.set(this.pitch, -(this.ride ? this.yaw + this.baseYaw : this.yaw), 0, 'YXZ');
  }
}
