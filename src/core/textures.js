import * as THREE from 'three';

// 可平铺程序化噪声贴图（RGBA8 512²）：
// R 柔和 fbm / G worley 团块 / B 中频 fbm / A 高频颗粒
export function makeDetailTexture(size = 512, anisotropy = 4) {
  const data = new Uint8Array(size * size * 4);
  const vn = (x, y, p, seed) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const h = (ax, ay) => {
      ax = ((ax % p) + p) % p; ay = ((ay % p) + p) % p;
      let n = Math.imul(ax, 374761393) + Math.imul(ay, 668265263) + Math.imul(seed, 1442695041);
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      n ^= n >>> 16;
      return (n >>> 0) / 4294967295;
    };
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const fbm = (u, v, base, oct, seed) => {
    let s = 0, amp = 0.5, norm = 0, p = base;
    for (let o = 0; o < oct; o++) { s += amp * vn(u * p, v * p, p, seed + o * 31); norm += amp; amp *= 0.5; p *= 2; }
    return s / norm;
  };
  const worley = (u, v, p, seed) => {
    const xi = Math.floor(u * p), yi = Math.floor(v * p);
    let md = 9;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const cx = xi + dx, cy = yi + dy;
      const wx = ((cx % p) + p) % p, wy = ((cy % p) + p) % p;
      let n1 = Math.imul(wx, 374761393) + Math.imul(wy, 668265263) + Math.imul(seed, 1442695041);
      n1 = Math.imul(n1 ^ (n1 >>> 13), 1274126177); n1 ^= n1 >>> 16;
      let n2 = Math.imul(wx + 17, 2246822519) + Math.imul(wy + 31, 3266489917) + Math.imul(seed + 7, 1442695041);
      n2 = Math.imul(n2 ^ (n2 >>> 13), 1274126177); n2 ^= n2 >>> 16;
      const px = cx + (n1 >>> 0) / 4294967295, py = cy + (n2 >>> 0) / 4294967295;
      const d = Math.hypot(u * p - px, v * p - py);
      if (d < md) md = d;
    }
    return Math.min(1, md);
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const r = fbm(u, v, 8, 5, 11);
      const g = 1 - Math.min(1, worley(u, v, 16, 23) * 1.35);
      const b = fbm(u, v, 16, 4, 37);
      const a = Math.min(1, Math.max(0, (fbm(u, v, 48, 3, 91) - 0.32) * 2.4));
      const i = (y * size + x) * 4;
      data[i] = Math.round(r * 255);
      data[i + 1] = Math.round(g * 255);
      data[i + 2] = Math.round(b * 255);
      data[i + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}
