import { LAKE, ISLAND, TORII, WINDMILL, VILLAGE, STATION, START, lakeRingPoint, roadPolylines } from './layout.js';

export function buildPOIs(world) {
  const H = world.heightAt;
  const pose = (px, py, pz, lx, ly, lz) => {
    const dx = lx - px, dy = ly - py, dz = lz - pz;
    return { pos: [px, py, pz], yaw: Math.atan2(dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
  };
  const pois = [];

  // 1. 雪山观景台
  {
    const py = H(START.x, START.z) + START.height;
    const p = { pos: [START.x, py, START.z], yaw: START.yaw, pitch: START.pitch };
    pois.push({
      id: 'vista', name: '雪山观景台', en: 'ALPINE VISTA', sub: '南岸草坡 · 远眺雪峰',
      desc: '午后的风从湖面吹来，云影缓缓掠过草坡。对岸的群山终年戴着雪冠，像一幅慢慢展开的长卷。',
      time: 16.9, mark: [START.x, py + 2, START.z], cam: p, spot: [START.x, null, START.z],
    });
  }
  // 2. 湖畔駅
  {
    const sy = Math.max(2.6, H(STATION.x, STATION.z));
    const A = lakeRingPoint(57.5, 1.102), B = lakeRingPoint(61.5, 1.102);
    let tx = B[0] - A[0], tz = B[1] - A[1];
    const tl = Math.hypot(tx, tz); tx /= tl; tz /= tl;
    let rot = Math.atan2(-tz, tx);
    let s = Math.sin(rot), c = Math.cos(rot);
    const toLake = [LAKE.center[0] - STATION.x, LAKE.center[1] - STATION.z];
    if (s * toLake[0] + c * toLake[1] < 0) rot += Math.PI;
    s = Math.sin(rot); c = Math.cos(rot);
    const L2W = (lx, ly, lz) => [STATION.x + lx * c + lz * s, ly, STATION.z - lx * s + lz * c];
    const cp = L2W(40, sy + 6.0, 6), lk = L2W(0, sy + 3.0, -10.3);
    const p = pose(cp[0], cp[1], cp[2], lk[0], lk[1], lk[2]);
    const sp = L2W(-14, sy + 0.9, -10.3);
    pois.push({
      id: 'station', name: '湖畔駅', en: 'LAKESIDE STATION', sub: '湖畔铁道 · 单节小火车',
      desc: '单节车厢的小火车每天往返于湖畔与山脚之间。汽笛响起时，站台上的风铃也跟着轻轻摇晃。',
      time: 9.3, mark: [STATION.x, sy + 7.5, STATION.z], cam: p, spot: sp,
    });
  }
  // 3. 湖中鸟居
  {
    const th = H(TORII.x, TORII.z);
    const px = TORII.x - 8, pz = TORII.z + 64;
    const p = pose(px, 3.6, pz, TORII.x, th + 8.6, TORII.z);
    let dx = TORII.x - LAKE.center[0], dz = TORII.z - LAKE.center[1];
    const l = Math.hypot(dx, dz); dx /= l; dz /= l;
    let sx = TORII.x, sz = TORII.z;
    for (let i = 0; i < 400 && H(sx, sz) < 0.9; i++) { sx += dx * 1.5; sz += dz * 1.5; }
    pois.push({
      id: 'torii', name: '湖中鸟居', en: 'TORII IN THE LAKE', sub: '浅滩 · 朱红鸟居',
      desc: '朱红的鸟居立在浅滩上，倒影被粼粼波光揉碎。传说在日落时穿过鸟居，就能听见湖底传来的钟声。',
      time: 18.05, mark: [TORII.x, th + 8.5, TORII.z], cam: p, spot: [sx, null, sz],
    });
  }
  // 4. 湖心神社
  {
    const ih = H(ISLAND.x, ISLAND.z);
    const px = ISLAND.x - 9, pz = ISLAND.z + 11;
    const p = pose(px, ih + 4.6, pz, ISLAND.x, ih + 3.0, ISLAND.z);
    pois.push({
      id: 'shrine', name: '湖心神社', en: 'ISLAND SHRINE', sub: '湖心小岛 · 石灯笼',
      desc: '小岛被杉树与小祠堂占据，石灯笼在暮色里静静亮起。乘一叶小舟，从这里向湖心划去。',
      time: 7.1, mark: [ISLAND.x, ih + 9, ISLAND.z], cam: p, spot: [ISLAND.x - 5, null, ISLAND.z + 7],
    });
  }
  // 5. 风车丘
  {
    const wh = H(WINDMILL.x, WINDMILL.z);
    let dx = LAKE.center[0] - WINDMILL.x, dz = LAKE.center[1] - WINDMILL.z;
    const l = Math.hypot(dx, dz); dx /= l; dz /= l;
    const px = WINDMILL.x + dx * 46, pz = WINDMILL.z + dz * 46;
    const p = pose(px, H(px, pz) + 5.0, pz, WINDMILL.x + dx * 3.4, wh + 11.5, WINDMILL.z + dz * 3.4);
    pois.push({
      id: 'windmill', name: '风车丘', en: 'WINDMILL HILL', sub: '东南丘陵 · 花田与风车',
      desc: '山坡上的风车缓缓转动，俯瞰着整片湖泊与远方的田野。这里是全村最适合看夕阳的地方。',
      time: 17.7, mark: [WINDMILL.x, wh + 19, WINDMILL.z], cam: p, spot: [WINDMILL.x + dx * 18, null, WINDMILL.z + dz * 18],
    });
  }
  // 6. 栈桥与小舟
  {
    const start = lakeRingPoint(63, 1.168);
    let dx = LAKE.center[0] - start[0], dz = LAKE.center[1] - start[1];
    const l = Math.hypot(dx, dz); dx /= l; dz /= l;
    let sx = start[0], sz = start[1];
    for (let i = 0; i < 400; i++) { if (H(sx, sz) < 0.5) break; sx += dx * 1.5; sz += dz * 1.5; }
    const px = sx - dx * 6, pz = sz - dz * 6;
    const p = pose(px, 4.4, pz, sx + dx * 26, 1.0, sz + dz * 26);
    pois.push({
      id: 'pier', name: '栈桥与小舟', en: 'PIER & BOATS', sub: '村庄码头 · 暮色渔火',
      desc: '木栈桥伸向湖心，几艘小船随波轻轻起伏。傍晚的湖面像一面被点亮的镜子。',
      time: 18.85, mark: [sx + dx * 30, 2.6, sz + dz * 30], cam: p, spot: [sx + dx * 12, 1.24, sz + dz * 12],
    });
  }
  // 7. 湖畔村庄
  {
    const vx = VILLAGE.x, vz = VILLAGE.z;
    const px = vx - 105, pz = vz - 118;
    const p = pose(px, H(px, pz) + 42, pz, vx, world.villageH + 3, vz);
    const road = roadPolylines()[0];
    let bp = road[0], bd = 1e9;
    for (const q of road) { const d = Math.hypot(q[0] - vx, q[1] - vz); if (d < bd) { bd = d; bp = q; } }
    pois.push({
      id: 'village', name: '湖畔村庄', en: 'LAKESIDE VILLAGE', sub: '白墙彩瓦 · 拼布田野',
      desc: '白墙与彩色屋顶沿着缓坡铺开，田垄在季节里变换颜色。傍晚时分，每一扇窗都会亮起暖黄的灯。',
      time: 16.3, mark: [vx, world.villageH + 9, vz], cam: p, spot: [bp[0], null, bp[1]],
    });
  }
  // 8. 苍穹之眼（仅飞行视角）
  {
    const p = pose(170, 660, 2280, -60, 0, -120);
    pois.push({
      id: 'aerial', name: '苍穹之眼', en: 'EYE OF THE SKY', sub: '高空俯瞰 · 湖山全景',
      desc: '从云端俯瞰，湖泊如一枚蓝宝石嵌在群山与田野之间。整片原野在光影里呼吸。',
      time: 12.4, mark: [-60, 4, 260], cam: p, hideMark: true, spot: null,
    });
  }
  return { pois };
}
