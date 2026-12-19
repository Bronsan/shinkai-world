// 世界布局：所有地理常量与游线在此定义（JS 与着色器共用同一组数值）

export const WORLD = { half: 4096, size: 8192, res: 2048, texel: 4, waterY: 0 };

export const LAKE = { center: [-60, 260], radius: [1250, 880], angle: -0.31 };
export const ISLAND = { x: 390, z: 60, rx: 105, rz: 80 };
export const TORII = { x: 250, z: 150 };
export const WINDMILL = { x: 1450, z: 1380 };

// 湖面椭圆坐标系 → 世界坐标。thetaDeg 在“湖局部坐标”里，k 为相对湖岸的缩放（>1 在岸外）
export function lakeRingPoint(thetaDeg, k) {
  const th = (thetaDeg * Math.PI) / 180;
  const xl = LAKE.radius[0] * k * Math.cos(th);
  const zl = LAKE.radius[1] * k * Math.sin(th);
  const c = Math.cos(LAKE.angle), s = Math.sin(LAKE.angle);
  return [LAKE.center[0] + c * xl - s * zl, LAKE.center[1] + s * xl + c * zl];
}

export function lakeDist(x, z) {
  const dx = x - LAKE.center[0], dz = z - LAKE.center[1];
  const c = Math.cos(LAKE.angle), s = Math.sin(LAKE.angle);
  const rx = c * dx + s * dz, rz = -s * dx + c * dz;
  return Math.hypot(rx / LAKE.radius[0], rz / LAKE.radius[1]);
}

export const VILLAGE = (() => { const p = lakeRingPoint(58.5, 1.19); return { x: p[0], z: p[1] }; })();
export const STATION = (() => { const p = lakeRingPoint(59.5, 1.102); return { x: p[0], z: p[1] }; })();

export function railwayPolyline() {
  const pts = [];
  for (let i = 0; i <= 80; i++) {
    const th = 10 + ((152 - 10) * i) / 80;
    pts.push(lakeRingPoint(th, 1.108));
  }
  return pts;
}

export function roadPolylines() {
  const main = [];
  for (let i = 0; i <= 64; i++) {
    const th = 22 + ((126 - 22) * i) / 64;
    main.push(lakeRingPoint(th, 1.168));
  }
  const start = lakeRingPoint(66, 1.168);
  const end = [WINDMILL.x, WINDMILL.z];
  const mid = [(start[0] + end[0]) / 2 + 110, (start[1] + end[1]) / 2 - 150];
  const branch = [];
  const n = 22;
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t;
    branch.push([a * start[0] + b * mid[0] + c * end[0], a * start[1] + b * mid[1] + c * end[1]]);
  }
  return [main, branch];
}

// 起始机位：南岸草坡，向北眺望湖面与雪峰
export const START = { x: 430, z: 1275, yaw: -0.17, pitch: 0.055, height: 24 };
