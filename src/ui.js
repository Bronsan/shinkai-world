import * as THREE from 'three';
import { G } from './core/globals.js';
import { START, WORLD, railwayPolyline, roadPolylines } from './layout.js';

const ICON = {
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.2v13.6L19 12z" fill="currentColor" stroke="none"/></svg>',
  stop: '<svg viewBox="0 0 24 24"><rect x="6.5" y="6.5" width="11" height="11" rx="1.6" fill="currentColor" stroke="none"/></svg>',
  soundOn: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.3L12 5.6v12.8l-4.7-3.9H4z"/><path d="M15.2 9.2a4 4 0 0 1 0 5.6"/><path d="M17.8 6.7a7.6 7.6 0 0 1 0 10.6"/></svg>',
  soundOff: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.3L12 5.6v12.8l-4.7-3.9H4z"/><path d="M15.6 9.6l5 4.8M20.6 9.6l-5 4.8"/></svg>',
  home: '<svg viewBox="0 0 24 24"><path d="M4 11.6 12 4.8l8 6.8"/><path d="M6.6 10.2V19h10.8v-8.8"/><path d="M10.2 19v-4.8h3.6V19"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="M6 9.5l6 6 6-6"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 21s6.5-6.2 6.5-11.2A6.5 6.5 0 0 0 5.5 9.8C5.5 14.8 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.3"/></svg>',
  train: '<svg viewBox="0 0 24 24"><rect x="5" y="3.8" width="14" height="12.6" rx="3"/><path d="M5 10.6h14"/><circle cx="9.2" cy="13.6" r="1.05"/><circle cx="14.8" cy="13.6" r="1.05"/><path d="M8.4 19.6l-1.6 1.6M15.6 19.6l1.6 1.6M9.5 19.2h5"/></svg>',
  person: '<svg viewBox="0 0 24 24"><circle cx="12" cy="7.4" r="3.4"/><path d="M5.4 20.2c0-3.9 2.9-6.3 6.6-6.3s6.6 2.4 6.6 6.3"/></svg>',
  wing: '<svg viewBox="0 0 24 24"><path d="M2.8 9.2c5.2-3.6 13.2-3.6 18.4 0-2.7.6-4.6 2.1-5.8 4.4L12 11.6l-3.4 2c-1.2-2.3-3.1-3.8-5.8-4.4z"/><path d="M12 11.6v8.6"/></svg>',
  map: '<svg viewBox="0 0 24 24"><path d="M3.6 6.4 9 4.2l6 2.2 5.4-2.2v13.4l-5.4 2.2-6-2.2-5.4 2.2z"/><path d="M9 4.2v13.4M15 6.4v13.4"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M12 3.2v2.4M12 18.4v2.4M3.2 12h2.4M18.4 12h2.4M5.8 5.8l1.7 1.7M16.5 16.5l1.7 1.7M5.8 18.2l1.7-1.7M16.5 7.5l1.7-1.7"/></svg>',
};

const WEATHERS = [['clear', '晴'], ['partly', '多云'], ['overcast', '阴'], ['rain', '细雨']];
const PRESETS = [[5.9, '晨曦'], [9.4, '上午'], [12.6, '正午'], [16.9, '午后'], [18.15, '黄昏'], [19.1, '暮色'], [22.2, '星夜']];
const QNAME = { auto: '自动', low: '低', medium: '中', high: '高' };
const QLEVEL = { low: '低', medium: '中', high: '高' };

function phaseOf(t) {
  if (t < 4.4) return '星夜';
  if (t < 6.2) return '拂晓';
  if (t < 9.2) return '清晨';
  if (t < 11.4) return '上午';
  if (t < 14.0) return '正午';
  if (t < 17.2) return '午后';
  if (t < 18.5) return '暮色';
  if (t < 19.5) return '黄昏';
  if (t < 21.0) return '入夜';
  return '星夜';
}

// 由地形数据生成俯视地图（用于小地图与全图）
function makeMapImage(world, size) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const RES = world.RES, H = world.heights, F = world.forest, FD = world.field, B = world.bare;
  const step = RES / size, tx = world.texel;
  for (let y = 0; y < size; y++) {
    const r = Math.min(RES - 1, Math.floor(y * step));
    const ru = Math.max(0, r - 1), rd = Math.min(RES - 1, r + 1);
    for (let x = 0; x < size; x++) {
      const c = Math.min(RES - 1, Math.floor(x * step));
      const i = r * RES + c;
      const h = H[i];
      let R, Gc, Bc;
      if (h < 0) {
        const k = Math.min(1, -h / 24);
        R = 86 - 40 * k; Gc = 168 - 52 * k; Bc = 214 - 30 * k;
      } else {
        const cl = Math.max(0, c - 1), cr = Math.min(RES - 1, c + 1);
        const sx = (H[r * RES + cr] - H[r * RES + cl]) / ((cr - cl) * tx);
        const sz = (H[rd * RES + c] - H[ru * RES + c]) / ((rd - ru) * tx);
        const sl = Math.hypot(sx, sz);
        const t = Math.min(1, h / 900);
        R = 112 + 44 * t; Gc = 182 - 34 * t; Bc = 88 + 44 * t;
        const f = F[i]; R -= 50 * f; Gc -= 40 * f; Bc -= 22 * f;
        const fd = FD[i] * 0.55; R += (222 - R) * fd; Gc += (204 - Gc) * fd; Bc += (120 - Bc) * fd;
        const rock = Math.min(1, Math.max(0, (sl - 0.7) / 0.5));
        R += (156 - R) * rock; Gc += (156 - Gc) * rock; Bc += (170 - Bc) * rock;
        const snow = Math.min(1, Math.max(0, (h - 780) / 200)) * (1 - rock * 0.6);
        R += (246 - R) * snow; Gc += (248 - Gc) * snow; Bc += (252 - Bc) * snow;
        const b = B[i]; R += (204 - R) * b; Gc += (186 - Gc) * b; Bc += (150 - Bc) * b;
        const sh = Math.max(0.74, Math.min(1.1, 1 - (sx * 0.55 + sz * 0.45) * 0.45));
        R *= sh; Gc *= sh; Bc *= sh;
      }
      const j = (y * size + x) * 4;
      d[j] = R; d[j + 1] = Gc; d[j + 2] = Bc; d[j + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const k = size / WORLD.size, half = WORLD.half;
  const line = (pts, color, w) => {
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => { const X = (p[0] + half) * k, Y = (p[1] + half) * k; if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); });
    ctx.stroke();
  };
  for (const r of roadPolylines()) line(r, 'rgba(232,214,176,0.95)', 1.6);
  line(railwayPolyline(), 'rgba(74,64,66,0.95)', 1.4);
  return cv;
}

export class UI {
  constructor({ pois, env, rig, camera, world, audio, app, canvas, props, player, quality }) {
    this.pois = pois; this.env = env; this.rig = rig; this.camera = camera;
    this.world = world; this.audio = audio; this.app = app; this.props = props;
    this.player = player; this.quality = quality;
    this.activeId = null;
    this.ride = { active: false };
    this.tour = { active: false, idx: -1, phase: 'fly', t: 0, holdYaw: 0, holdPitch: 0 };
    this.sliding = false;
    this.toastTimer = 0;
    this.mapOpen = false;
    this.settingsOpen = false;
    this.frame = 0;
    this._v = new THREE.Vector3();
    this.mapCanvas = makeMapImage(world, 512);
    this.build();
    this.bind();
    this.syncControls();
    this.syncMode();
    this.syncQuality();
  }

  build() {
    const hud = document.getElementById('hud');
    const dock = this.pois.map((p) => '<button class="poi-pill" data-id="' + p.id + '">' + p.name + '</button>').join('');
    const marks = this.pois.map((p) => (p.hideMark ? '' : '<button class="marker" data-id="' + p.id + '"><span class="dot"></span><span class="lbl">' + p.name + '</span></button>')).join('');
    const weatherBtns = WEATHERS.map(([id, n]) => '<button data-weather="' + id + '">' + n + '</button>').join('');
    const presetBtns = PRESETS.map(([t, n]) => '<button data-time="' + t + '">' + n + '</button>').join('');
    const qBtns = ['auto', 'low', 'medium', 'high'].map((q) => '<button data-q="' + q + '">' + QNAME[q] + '</button>').join('');
    const sw = (key, name) => '<div class="set-row"><span class="set-label">' + name + '</span><button class="sw" data-t="' + key + '"><i></i></button></div>';
    hud.innerHTML = [
      '<div class="hud-tl">',
      '  <div class="minimap" id="minimap" title="地图 (M)"><canvas id="mm-canvas"></canvas><span class="mm-n">北</span></div>',
      '  <div class="loc"><div class="loc-name" id="loc-name">苍穹原野</div>',
      '    <div class="loc-sub"><span id="clock">17:18</span><i></i><span id="phase">暮色</span><i></i><span id="wtag">多云</span></div></div>',
      '</div>',
      '<canvas class="compass" id="compass"></canvas>',
      '<div class="hud-tr">',
      '  <button class="icon-btn" id="btn-mode" title="切换 角色 / 飞行 (V)"></button>',
      '  <button class="icon-btn" id="btn-ride" title="乘坐列车 (C)">' + ICON.train + '</button>',
      '  <button class="icon-btn" id="btn-tour" title="自动巡游 (T)">' + ICON.play + '</button>',
      '  <button class="icon-btn" id="btn-map" title="地图 (M)">' + ICON.map + '</button>',
      '  <button class="icon-btn" id="btn-sound" title="环境声 (N)">' + ICON.soundOff + '</button>',
      '  <button class="icon-btn" id="btn-home" title="回到起点 (R)">' + ICON.home + '</button>',
      '  <button class="icon-btn" id="btn-settings" title="设置">' + ICON.gear + '</button>',
      '</div>',
      '<div class="panel time-panel" id="time-panel">',
      '  <div class="panel-head"><span class="panel-title">时辰 · 天候</span><button class="panel-toggle" id="panel-toggle" title="收起">' + ICON.chev + '</button></div>',
      '  <div class="panel-body">',
      '    <input type="range" id="time-slider" min="0" max="23.999" step="0.02" value="17.3" aria-label="时间" />',
      '    <div class="row presets">' + presetBtns + '</div>',
      '    <div class="row weathers">' + weatherBtns + '</div>',
      '  </div>',
      '</div>',
      '<div class="poi-dock" id="poi-dock">' + dock + '</div>',
      '<div class="markers" id="markers">' + marks + '</div>',
      '<div class="info-card" id="info-card">',
      '  <button class="ic-close" id="ic-close" title="关闭">×</button>',
      '  <div class="ic-en" id="ic-en"></div><div class="ic-name" id="ic-name"></div><div class="ic-sub" id="ic-sub"></div><div class="ic-desc" id="ic-desc"></div>',
      '  <div class="ic-actions"><button class="ic-go" id="ic-go">' + ICON.pin + '<span>前往此处</span></button></div>',
      '</div>',
      '<div class="actions" id="actions">',
      '  <button class="act" id="act-glide"><span>翔</span><kbd>空格</kbd></button>',
      '  <button class="act" id="act-sprint"><span>冲</span><kbd>Shift</kbd></button>',
      '  <button class="act big" id="act-jump"><span>跳</span><kbd>空格</kbd></button>',
      '</div>',
      '<div class="stamina" id="stamina"><svg viewBox="0 0 48 48"><circle class="st-bg" cx="24" cy="24" r="19"/><circle class="st-fg" id="st-fg" cx="24" cy="24" r="19"/></svg></div>',
      '<div class="hint" id="hint">',
      '  <div class="hint-main"><b>左键拖拽</b> 旋转视角 · <b>滚轮</b> 推拉 · <b>右键拖拽</b> 平移 · <b>WASD / QE</b> 飞行 · <b>Shift</b> 加速</div>',
      '  <div class="hint-third"><b>WASD</b> 移动 · <b>Shift</b> 冲刺 · <b>空格</b> 跳跃 / 空中再按滑翔 · <b>拖拽</b> 转动视角 · <b>滚轮</b> 远近 · <b>V</b> 飞行视角</div>',
      '  <div class="hint-ride"><b>左键拖拽</b> 环视四周 · <b>滚轮</b> 调整与列车的距离 · <b>C</b> / <b>Esc</b> 下车</div>',
      '  <div class="hint-more">',
      '    <span><kbd>V</kbd> 角色 / 飞行</span><span><kbd>M</kbd> 地图</span><span><kbd>T</kbd> 自动巡游</span><span><kbd>C</kbd> 乘坐列车</span><span><kbd>N</kbd> 环境声</span>',
      '    <span><kbd>R</kbd> 回到起点</span><span><kbd>1</kbd>–<kbd>4</kbd> 天气</span><span><kbd>[</kbd> <kbd>]</kbd> 调整时辰</span><span><kbd>Esc</kbd> 关闭 / 退出</span>',
      '  </div>',
      '</div>',
      '<div class="tour-tag" id="tour-tag"></div>',
      '<div class="tour-tag ride-tag" id="ride-tag"><span class="tt-dot"></span>乘车中 · 环湖线 · 拖动环视 · 滚轮调整远近 · <b>C</b> 下车</div>',
      '<div class="toast" id="toast"></div>',
      '<div class="flash" id="flash"></div>',
      '<div class="settings" id="settings">',
      '  <div class="set-head"><span>设置</span><button class="ic-close" id="set-close" title="关闭">×</button></div>',
      '  <div class="set-row"><span class="set-label">画质</span><div class="seg" id="seg-quality">' + qBtns + '</div></div>',
      sw('outline', '卡通描边'), sw('bloom', '泛光'), sw('clouds', '体积云'), sw('shadow', '阴影'), sw('reflect', '水面反射'),
      '  <div class="set-row"><span class="set-label">音量</span><input type="range" id="vol" min="0" max="1" step="0.05" value="1" /></div>',
      '  <div class="set-help"><b>角色</b>　WASD 移动 · Shift 冲刺 · 空格 跳跃，空中再按展开风之翼 · 拖拽转视角 · 滚轮远近 · Q / E 旋转</div>',
      '  <div class="set-help"><b>飞行</b>　左键拖拽旋转 · 右键平移 · 滚轮推拉 · WASD / QE 飞行 · Shift 加速</div>',
      '  <div class="set-foot" id="set-info"></div>',
      '</div>',
      '<div class="bigmap" id="bigmap"><div class="bm-frame"><canvas id="bm-canvas"></canvas><div class="bm-pins" id="bm-pins"></div>',
      '  <div class="bm-title">苍穹原野 · 全图</div><div class="bm-tip">点击地点即可前往</div><button class="bm-close" id="bm-close" title="关闭">×</button></div></div>',
    ].join('');
    const $ = (id) => document.getElementById(id);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.el = {
      clock: $('clock'), phase: $('phase'), wtag: $('wtag'), locName: $('loc-name'),
      btnMode: $('btn-mode'), btnRide: $('btn-ride'), btnTour: $('btn-tour'), btnMap: $('btn-map'), btnSound: $('btn-sound'), btnHome: $('btn-home'), btnSettings: $('btn-settings'),
      rideTag: $('ride-tag'), minimap: $('minimap'),
      panel: $('time-panel'), panelToggle: $('panel-toggle'), slider: $('time-slider'),
      dock: $('poi-dock'), card: $('info-card'), icEn: $('ic-en'), icName: $('ic-name'), icSub: $('ic-sub'), icDesc: $('ic-desc'), icGo: $('ic-go'), icClose: $('ic-close'),
      toast: $('toast'), tourTag: $('tour-tag'), hint: $('hint'), hud,
      stamina: $('stamina'), stFg: $('st-fg'), flash: $('flash'),
      actJump: $('act-jump'), actSprint: $('act-sprint'), actGlide: $('act-glide'),
      settings: $('settings'), setClose: $('set-close'), setInfo: $('set-info'), vol: $('vol'),
      bigmap: $('bigmap'), bmCanvas: $('bm-canvas'), bmPins: $('bm-pins'), bmClose: $('bm-close'),
      markers: Array.from(document.querySelectorAll('.marker')).map((m) => ({ el: m, poi: this.pois.find((p) => p.id === m.dataset.id) })),
      pills: Array.from(document.querySelectorAll('.poi-pill')),
      presets: Array.from(document.querySelectorAll('.presets button')),
      weathers: Array.from(document.querySelectorAll('.weathers button')),
      qBtns: Array.from(document.querySelectorAll('#seg-quality button')),
      swBtns: Array.from(document.querySelectorAll('.sw')),
    };
    const mm = $('mm-canvas');
    mm.width = mm.height = Math.round(150 * dpr);
    this.mmCtx = mm.getContext('2d');
    const cp = $('compass');
    cp.width = Math.round(440 * dpr); cp.height = Math.round(38 * dpr);
    this.cpCtx = cp.getContext('2d');
    this.cpDpr = dpr;
    this.el.stFg.style.strokeDasharray = '119.4';
  }

  bind() {
    const e = this.el;
    e.dock.addEventListener('click', (ev) => {
      const b = ev.target.closest('.poi-pill'); if (!b) return;
      this.select(b.dataset.id);
    });
    e.markers.forEach(({ el, poi }) => el.addEventListener('click', () => this.select(poi.id)));
    e.icClose.addEventListener('click', () => this.closeCard());
    e.icGo.addEventListener('click', () => { const p = this.pois.find((q) => q.id === this.activeId); if (p) this.flyToPOI(p); });
    e.slider.addEventListener('pointerdown', () => { this.sliding = true; });
    window.addEventListener('pointerup', () => { this.sliding = false; });
    e.slider.addEventListener('input', () => {
      this.env.setTime(parseFloat(e.slider.value));
      this.syncPresets();
    });
    e.presets.forEach((b) => b.addEventListener('click', () => {
      const t = parseFloat(b.dataset.time);
      this.env.setTime(t);
      e.slider.value = String(t);
      this.syncPresets();
    }));
    e.weathers.forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.weather;
      this.env.setWeather(id);
      this.syncWeather();
      this.toast('天候 · ' + WEATHERS.find((w) => w[0] === id)[1]);
    }));
    e.panelToggle.addEventListener('click', () => { e.panel.classList.toggle('collapsed'); });
    e.btnMode.addEventListener('click', () => this.toggleMode());
    e.btnRide.addEventListener('click', () => (this.ride.active ? this.stopRide() : this.startRide()));
    e.btnTour.addEventListener('click', () => (this.tour.active ? this.stopTour() : this.startTour()));
    e.btnMap.addEventListener('click', () => this.toggleMap());
    e.minimap.addEventListener('click', () => this.toggleMap());
    e.btnSound.addEventListener('click', () => this.toggleSound());
    e.btnHome.addEventListener('click', () => this.goHome());
    e.btnSettings.addEventListener('click', () => this.toggleSettings());
    e.setClose.addEventListener('click', () => this.toggleSettings());
    e.qBtns.forEach((b) => b.addEventListener('click', () => { this.quality.setMode(b.dataset.q); this.syncQuality(); }));
    e.swBtns.forEach((b) => b.addEventListener('click', () => { this.quality.setToggle(b.dataset.t, !this.quality.toggles[b.dataset.t]); this.syncQuality(); }));
    e.vol.addEventListener('input', () => this.audio.setVolume(parseFloat(e.vol.value)));
    e.bmClose.addEventListener('click', () => this.toggleMap());
    e.bigmap.addEventListener('click', (ev) => { if (ev.target === e.bigmap) this.toggleMap(); });
    e.bmPins.addEventListener('click', (ev) => {
      const b = ev.target.closest('.bm-pin'); if (!b) return;
      this.toggleMap();
      this.select(b.dataset.id);
    });
    // 触屏 / 鼠标动作按钮
    const hold = (el, code) => {
      const on = (ev) => { ev.preventDefault(); this.rig.keys.add(code); };
      const off = () => this.rig.keys.delete(code);
      el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off);
      el.addEventListener('pointerleave', off); el.addEventListener('pointercancel', off);
    };
    const tap = (el, code) => el.addEventListener('pointerdown', (ev) => { ev.preventDefault(); this.rig.pressed.add(code); });
    hold(e.actSprint, 'ShiftLeft');
    tap(e.actJump, 'Space');
    tap(e.actGlide, 'Space');

    this.rig.onInput = () => { if (this.tour.active) this.stopTour(); };

    window.addEventListener('keydown', (ev) => {
      const tag = (ev.target && ev.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const k = ev.code;
      if (k === 'KeyV') this.toggleMode();
      else if (k === 'KeyT') this.tour.active ? this.stopTour() : this.startTour();
      else if (k === 'KeyC') this.ride.active ? this.stopRide() : this.startRide();
      else if (k === 'KeyM') this.toggleMap();
      else if (k === 'KeyN') this.toggleSound();
      else if (k === 'KeyR') this.goHome();
      else if (k === 'KeyH') e.hud.classList.toggle('show-help');
      else if (k === 'Escape') {
        if (this.mapOpen) this.toggleMap();
        else if (this.settingsOpen) this.toggleSettings();
        else if (this.ride.active) this.stopRide();
        else if (this.tour.active) this.stopTour();
        else this.closeCard();
      } else if (k === 'Digit1') this.setWeatherByIndex(0);
      else if (k === 'Digit2') this.setWeatherByIndex(1);
      else if (k === 'Digit3') this.setWeatherByIndex(2);
      else if (k === 'Digit4') this.setWeatherByIndex(3);
      else if (k === 'BracketLeft' || k === 'BracketRight') {
        const d = (k === 'BracketLeft' ? -0.5 : 0.5);
        this.env.setTime(this.env.time + d);
        e.slider.value = String(this.env.time);
        this.syncPresets();
        this.toast('时辰 · ' + this.fmtTime(this.env.time));
      }
    });
  }

  setWeatherByIndex(i) {
    const [id] = WEATHERS[i];
    this.env.setWeather(id);
    this.syncWeather();
    this.toast('天候 · ' + WEATHERS[i][1]);
  }

  syncControls() { this.syncWeather(); this.syncPresets(); }

  syncWeather() {
    this.el.weathers.forEach((b) => b.classList.toggle('active', b.dataset.weather === this.env.weatherName));
  }

  syncPresets() {
    const t = this.env.time;
    let best = -1, bd = 1e9;
    PRESETS.forEach(([pt], i) => { const d = Math.abs(pt - t); if (d < bd) { bd = d; best = i; } });
    this.el.presets.forEach((b, i) => b.classList.toggle('active', i === best && bd < 0.45));
  }

  syncQuality() {
    const q = this.quality;
    this.el.qBtns.forEach((b) => b.classList.toggle('active', b.dataset.q === q.mode));
    this.el.swBtns.forEach((b) => b.classList.toggle('on', !!q.toggles[b.dataset.t]));
  }

  syncMode() {
    const third = this.rig.mode === 'third';
    this.app.classList.toggle('mode-third', third);
    this.app.classList.toggle('mode-fly', !third);
    this.el.btnMode.innerHTML = third ? ICON.wing : ICON.person;
    this.el.btnMode.title = third ? '切换到飞行视角 (V)' : '切换到角色视角 (V)';
  }

  toggleMode() {
    if (this.ride.active) this.stopRide(true);
    if (this.tour.active) this.stopTour(true);
    this.closeCard();
    this.rig.setMode(this.rig.mode === 'third' ? 'fly' : 'third');
    this.syncMode();
    this.toast(this.rig.mode === 'third' ? '角色视角' : '飞行视角');
  }

  toggleSettings() {
    this.settingsOpen = !this.settingsOpen;
    this.el.settings.classList.toggle('show', this.settingsOpen);
    this.el.hud.classList.toggle('set-open', this.settingsOpen);
  }

  toggleMap() {
    this.mapOpen = !this.mapOpen;
    this.el.bigmap.classList.toggle('show', this.mapOpen);
    if (!this.mapOpen) return;
    const cv = this.el.bmCanvas;
    const size = Math.floor(Math.min(window.innerHeight * 0.8, window.innerWidth * 0.86));
    cv.width = cv.height = size;
    cv.style.width = cv.style.height = size + 'px';
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.mapCanvas, 0, 0, size, size);
    const pct = (v) => (((v + WORLD.half) / WORLD.size) * 100).toFixed(2);
    const third = this.rig.mode === 'third';
    const px = third ? this.player.pos.x : this.camera.position.x, pz = third ? this.player.pos.z : this.camera.position.z;
    this.el.bmPins.innerHTML = this.pois.map((p) => '<button class="bm-pin" data-id="' + p.id + '" style="left:' + pct(p.mark[0]) + '%;top:' + pct(p.mark[2]) + '%"><i></i><span>' + p.name + '</span></button>').join('')
      + '<div class="bm-me" style="left:' + pct(px) + '%;top:' + pct(pz) + '%"><i></i></div>';
  }

  fmtTime(t) {
    const h = Math.floor(t) % 24, m = Math.floor((t - Math.floor(t)) * 60);
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  }

  toast(msg) {
    const el = this.el.toast;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), 1500);
  }

  // 白场过渡后执行动作（传送用）
  flash(fn) {
    const f = this.el.flash;
    f.classList.add('show');
    setTimeout(() => { fn(); requestAnimationFrame(() => f.classList.remove('show')); }, 220);
  }

  flyToPOI(poi) {
    if (poi.time != null) {
      this.env.setTime(poi.time);
      this.el.slider.value = String(poi.time);
      this.syncPresets();
    }
    if (this.rig.mode === 'third' && poi.spot) {
      this.flash(() => {
        const [x, y, z] = poi.spot;
        this.player.teleport(x, z, Math.PI - poi.cam.yaw, y);
        const o = this.rig.orbit;
        o.yaw = o.tYaw = poi.cam.yaw; o.pitch = o.tPitch = -0.14;
        this.rig.target.set(x, this.player.pos.y + 1.4, z);
      });
      return;
    }
    if (this.rig.mode === 'third') { this.rig.setMode('fly'); this.syncMode(); }
    const [x, y, z] = poi.cam.pos;
    const target = new THREE.Vector3(x, y, z);
    const d = this.rig.pos.distanceTo(target);
    const dur = Math.max(2.2, Math.min(5.6, 1.6 + d / 950));
    this.rig.flyTo(target, poi.cam.yaw, poi.cam.pitch, dur);
  }

  select(id) {
    const poi = this.pois.find((p) => p.id === id);
    if (!poi) return;
    if (this.tour.active) this.stopTour(true);
    if (this.ride.active) this.stopRide(true);
    this.activeId = id;
    this.el.icEn.textContent = poi.en;
    this.el.icName.textContent = poi.name;
    this.el.icSub.textContent = poi.sub;
    this.el.icDesc.textContent = poi.desc;
    this.el.card.classList.add('show');
    this.el.hud.classList.add('card-open');
    this.el.pills.forEach((b) => b.classList.toggle('active', b.dataset.id === id));
    this.flyToPOI(poi);
  }

  closeCard() {
    this.activeId = null;
    this.el.card.classList.remove('show');
    this.el.hud.classList.remove('card-open');
    this.el.pills.forEach((b) => b.classList.remove('active'));
  }

  goHome() {
    if (this.tour.active) this.stopTour(true);
    if (this.ride.active) this.stopRide(true);
    this.closeCard();
    if (this.rig.mode === 'third') {
      this.flash(() => {
        this.player.teleport(START.x, START.z, Math.PI - START.yaw);
        const o = this.rig.orbit;
        o.yaw = o.tYaw = START.yaw; o.pitch = o.tPitch = -0.14;
        this.rig.target.set(START.x, this.player.pos.y + 1.4, START.z);
      });
    } else {
      const y = this.world.heightAt(START.x, START.z) + START.height;
      this.rig.flyTo(new THREE.Vector3(START.x, y, START.z), START.yaw, START.pitch, 3.2);
    }
    this.toast('已返回观景台');
  }

  toggleSound() {
    const on = this.audio.toggle();
    this.el.btnSound.innerHTML = on ? ICON.soundOn : ICON.soundOff;
    this.el.btnSound.classList.toggle('active', on);
    this.toast(on ? '环境声 · 开启' : '环境声 · 关闭');
  }

  toFly() {
    if (this.rig.mode === 'third') { this.rig.setMode('fly'); this.syncMode(); }
  }

  startRide() {
    const tr = this.props && this.props.train;
    if (!tr) return;
    if (this.tour.active) this.stopTour(true);
    this.toFly();
    this.closeCard();
    if (tr.hidden) {
      tr.hidden = false; tr.mesh.visible = true; tr.wait = 0; tr.pause = 0; tr.holdDone = false;
      tr.s = tr.dir > 0 ? -16 : this.props.railTotal + 16;
      this.props.update(0, G.uTime.value, G.uNightAmount.value);
    }
    const rig = this.rig;
    this.ride.active = true;
    rig.ride = true;
    rig.yaw = rig.tYaw = 0;
    rig.baseYaw = 0;
    rig.pitch = rig.tPitch = -0.16;
    rig.rideDist = Math.max(rig.rideDist, 30);
    rig.rideDistT = 22;
    rig.fly = null;
    rig.vel.set(0, 0, 0);
    this.app.classList.add('ride');
    this.el.btnRide.classList.add('active');
    this.el.rideTag.classList.add('show');
    this.toast('已上车 · 拖动观察四周 · 滚轮调整远近');
  }

  stopRide(silent = false) {
    if (!this.ride.active) return;
    this.ride.active = false;
    const rig = this.rig;
    rig.ride = false;
    rig.tYaw = rig.yaw = rig.yaw + rig.baseYaw;
    rig.baseYaw = 0;
    rig.tPitch = rig.pitch;
    rig.vel.set(0, 0, 0);
    this.app.classList.remove('ride');
    this.el.btnRide.classList.remove('active');
    this.el.rideTag.classList.remove('show');
    if (!silent) this.toast('已下车');
  }

  updateRide(dt) {
    const r = this.ride;
    if (!r.active) return;
    const rig = this.rig, tr = this.props.train;
    if (tr.hidden) { this.stopRide(true); this.toast('列车到站 · 已下车'); return; }
    rig.rideDist += (rig.rideDistT - rig.rideDist) * (1 - Math.exp(-dt * 7));
    const p = tr.mesh.position;
    let ox = p.x - (-60), oz = p.z - 260;
    const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol;
    const stW = 1 - Math.min(1, Math.abs(tr.s - tr.stationS) / 70);
    if (stW > 0) {
      // 站房在轨道陆侧：靠近车站时机位改到湖侧斜前方，隔着列车正好看到站台与站房
      let bx = Math.cos(tr.mesh.rotation.y) - ox * 0.6, bz = -Math.sin(tr.mesh.rotation.y) - oz * 0.6;
      const bl = Math.hypot(bx, bz) || 1;
      bx = ox + (bx / bl - ox) * stW; bz = oz + (bz / bl - oz) * stW;
      const nl = Math.hypot(bx, bz) || 1; ox = bx / nl; oz = bz / nl;
    }
    const baseYaw = Math.atan2(-ox, oz);
    rig.baseYaw = baseYaw;
    const yaw = baseYaw + rig.yaw;
    const cp = Math.cos(rig.pitch), sp = Math.sin(rig.pitch);
    const fx = Math.sin(yaw) * cp, fy = sp, fz = -Math.cos(yaw) * cp;
    const tx = p.x, ty = p.y + 2.5, tz = p.z;
    const gx = tx - fx * rig.rideDist, gz = tz - fz * rig.rideDist;
    let gy = ty - fy * rig.rideDist;
    const floor = Math.max(this.world.heightAt(gx, gz), 0) + 1.8;
    if (gy < floor) gy = floor;
    const k = 1 - Math.exp(-dt * 12);
    rig.pos.x += (gx - rig.pos.x) * k;
    rig.pos.y += (gy - rig.pos.y) * k;
    rig.pos.z += (gz - rig.pos.z) * k;
  }

  startTour() {
    if (this.ride.active) this.stopRide(true);
    this.toFly();
    this.closeCard();
    const t = this.tour;
    t.active = true;
    t.idx = -1;
    t.phase = 'fly';
    this.el.btnTour.innerHTML = ICON.stop;
    this.el.btnTour.classList.add('active');
    this.el.tourTag.classList.add('show');
    this.nextTour();
  }

  nextTour() {
    const t = this.tour;
    t.idx = (t.idx + 1) % this.pois.length;
    const poi = this.pois[t.idx];
    t.phase = 'fly';
    t.t = 0;
    this.el.tourTag.innerHTML = '<span class="tt-dot"></span>自动巡游 · <b>' + poi.name + '</b>';
    this.flyToPOI(poi);
  }

  stopTour(silent = false) {
    const t = this.tour;
    if (!t.active) return;
    t.active = false;
    if (this.rig.fly) {
      this.rig.fly = null;
      this.rig.tYaw = this.rig.yaw;
      this.rig.tPitch = this.rig.pitch;
    }
    this.el.btnTour.innerHTML = ICON.play;
    this.el.btnTour.classList.remove('active');
    this.el.tourTag.classList.remove('show');
    if (!silent) this.toast('已接管视角');
  }

  drawMinimap() {
    const ctx = this.mmCtx, W = ctx.canvas.width, R = W / 2;
    const third = this.rig.mode === 'third';
    const px = third ? this.player.pos.x : this.camera.position.x;
    const pz = third ? this.player.pos.z : this.camera.position.z;
    const range = third ? 230 : 760;
    const s = this.mapCanvas.width / WORLD.size;
    const r = range * s;
    ctx.clearRect(0, 0, W, W);
    ctx.fillStyle = '#3f7fb0';
    ctx.fillRect(0, 0, W, W);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.mapCanvas, (px + WORLD.half) * s - r, (pz + WORLD.half) * s - r, 2 * r, 2 * r, 0, 0, W, W);
    const lim = R - 9;
    for (const p of this.pois) {
      if (p.hideMark) continue;
      let dx = ((p.mark[0] - px) / range) * R, dz = ((p.mark[2] - pz) / range) * R;
      const d = Math.hypot(dx, dz);
      const edge = d > lim;
      if (edge) { dx *= lim / d; dz *= lim / d; }
      const x = R + dx, y = R + dz;
      const act = p.id === this.activeId;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = act ? '#ffd27a' : '#ffffff';
      ctx.strokeStyle = 'rgba(20,36,70,0.9)';
      ctx.lineWidth = 2;
      const k = edge ? 4 : 5.5;
      ctx.beginPath(); ctx.rect(-k, -k, k * 2, k * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    const heading = third ? Math.atan2(Math.sin(this.player.yaw), -Math.cos(this.player.yaw)) : this.rig.yaw;
    ctx.save();
    ctx.translate(R, R);
    ctx.rotate(heading);
    ctx.beginPath();
    ctx.moveTo(0, -11); ctx.lineTo(7.5, 8); ctx.lineTo(0, 4); ctx.lineTo(-7.5, 8); ctx.closePath();
    ctx.fillStyle = '#ffe9b0';
    ctx.strokeStyle = '#2a1c10';
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.stroke(); ctx.fill();
    ctx.restore();
  }

  drawCompass() {
    const ctx = this.cpCtx, W = ctx.canvas.width, H = ctx.canvas.height, k = this.cpDpr;
    const heading = this.rig.yaw;
    const span = 1.2;
    ctx.clearRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const names = { 0: '北', 45: '东北', 90: '东', 135: '东南', 180: '南', 225: '西南', 270: '西', 315: '西北' };
    for (let deg = 0; deg < 360; deg += 15) {
      let d = (deg * Math.PI) / 180 - heading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      if (Math.abs(d) > span) continue;
      const x = W / 2 + (d / span) * (W / 2 - 14 * k);
      const major = deg % 45 === 0;
      ctx.globalAlpha = 1 - Math.pow(Math.abs(d) / span, 3);
      ctx.fillStyle = major ? '#ffffff' : 'rgba(255,255,255,0.7)';
      ctx.fillRect(x - 0.8 * k, (major ? 3 : 7) * k, 1.6 * k, (major ? 9 : 6) * k);
      if (major) {
        ctx.font = (deg % 90 === 0 ? '600 ' + 14 * k : '500 ' + 11 * k) + 'px "PingFang SC","Microsoft YaHei UI",sans-serif';
        ctx.fillStyle = deg === 0 ? '#ffd27a' : '#ffffff';
        ctx.shadowColor = 'rgba(8,18,44,0.8)';
        ctx.shadowBlur = 6 * k;
        ctx.fillText(names[deg], x, 26 * k);
        ctx.shadowBlur = 0;
      }
    }
    ctx.globalAlpha = 1;
    const cp = this.camera.position;
    for (const p of this.pois) {
      if (p.hideMark) continue;
      let d = Math.atan2(p.mark[0] - cp.x, -(p.mark[2] - cp.z)) - heading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      if (Math.abs(d) > span) continue;
      const x = W / 2 + (d / span) * (W / 2 - 14 * k);
      ctx.save();
      ctx.translate(x, 5 * k);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = p.id === this.activeId ? '#ffd27a' : '#9fe8dc';
      ctx.fillRect(-3 * k, -3 * k, 6 * k, 6 * k);
      ctx.restore();
    }
    ctx.fillStyle = '#ffd27a';
    ctx.beginPath();
    ctx.moveTo(W / 2 - 5 * k, H - 1); ctx.lineTo(W / 2 + 5 * k, H - 1); ctx.lineTo(W / 2, H - 7 * k);
    ctx.closePath(); ctx.fill();
  }

  update(dt) {
    const e = this.el, env = this.env;
    e.clock.textContent = this.fmtTime(env.time);
    e.phase.textContent = phaseOf(env.time);
    const wname = (WEATHERS.find((w) => w[0] === env.weatherName) || WEATHERS[1])[1];
    const windTxt = env.wind < 0.55 ? '微风' : env.wind < 0.8 ? '轻风' : '风起';
    e.wtag.textContent = wname + ' · ' + windTxt;
    if (!this.sliding) {
      const sv = String(env.time.toFixed(2));
      if (document.activeElement !== e.slider || Math.abs(parseFloat(e.slider.value) - env.time) > 0.05) e.slider.value = sv;
    }
    const t = this.tour;
    if (t.active) {
      const rig = this.rig;
      if (t.phase === 'fly') {
        if (!rig.fly) { t.phase = 'hold'; t.t = 0; t.holdYaw = rig.yaw; t.holdPitch = rig.pitch; }
      } else {
        t.t += dt;
        rig.tYaw = t.holdYaw + Math.sin(t.t * 0.14) * 0.12;
        rig.tPitch = t.holdPitch + Math.sin(t.t * 0.1 + 0.8) * 0.018;
        if (t.t > 6.5) this.nextTour();
      }
    }
    if (this.audio) this.audio.update(dt, G.uNightAmount.value, env.rain || 0);

    // 小地图 / 罗盘 / 体力环 / 地区名
    const third = this.rig.mode === 'third';
    this.app.classList.toggle('air', third && this.player.state === 'air');
    if ((this.frame++ & 1) === 0) this.drawMinimap();
    this.drawCompass();
    const st = this.player.stamina;
    const show = third && st < 99.5;
    e.stamina.classList.toggle('show', show);
    if (show) {
      this._v.copy(this.player.headWorld).project(this.camera);
      const sx = (this._v.x * 0.5 + 0.5) * window.innerWidth + 44;
      const sy = (-this._v.y * 0.5 + 0.5) * window.innerHeight + 10;
      e.stamina.style.transform = 'translate3d(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px,0)';
      e.stFg.style.strokeDashoffset = (119.4 * (1 - st / 100)).toFixed(1);
      e.stamina.classList.toggle('low', st < 25);
    }
    if (this.frame % 30 === 0) {
      const cp = this.camera.position;
      let best = null, bd = 320;
      for (const p of this.pois) { const d = Math.hypot(p.mark[0] - cp.x, p.mark[2] - cp.z); if (d < bd) { bd = d; best = p; } }
      e.locName.textContent = best ? best.name : '苍穹原野';
    }
    if (this.settingsOpen && this.frame % 20 === 0) {
      const q = this.quality;
      e.setInfo.textContent = '当前：' + (q.mode === 'auto' ? '自动（' + QLEVEL[q.level] + '）' : QNAME[q.mode])
        + ' · 渲染 ' + Math.round(q.opts.scale * 100) + '% · ' + Math.round(q.fps) + ' FPS';
    }
  }

  updateMarkers() {
    const e = this.el, t = this.tour;
    const cam = this.camera;
    const W = window.innerWidth, H = window.innerHeight;
    const showMarks = !t.active && !this.ride.active && !this.mapOpen;
    const cp = cam.position;
    for (const { el, poi } of e.markers) {
      if (!showMarks) { el.style.display = 'none'; continue; }
      const m = poi.mark;
      const dist = Math.hypot(m[0] - cp.x, m[1] - cp.y, m[2] - cp.z);
      this._v.set(m[0], m[1], m[2]);
      this._v.project(cam);
      const inFront = this._v.z < 1 && this._v.z > -1;
      const sx = (this._v.x * 0.5 + 0.5) * W, sy = (-this._v.y * 0.5 + 0.5) * H;
      if (!inFront || sx < -40 || sx > W + 40 || sy < -40 || sy > H + 40 || dist < 42) {
        el.style.display = 'none';
        continue;
      }
      el.style.display = '';
      // 角色视角下，屏幕中央的标记上移，避免压在角色身上
      const lift = this.rig.mode === 'third' && Math.abs(sx - W / 2) < 170 && sy > H * 0.3 ? 150 : 0;
      el.style.transform = 'translate3d(' + sx.toFixed(1) + 'px,' + (sy - lift).toFixed(1) + 'px,0)';
      const op = Math.max(0.25, Math.min(1, 1.25 - dist / 3200));
      el.style.opacity = op.toFixed(2);
      el.classList.toggle('active', poi.id === this.activeId);
    }
  }
}
