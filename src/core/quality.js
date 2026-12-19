// 画质档位与自动调节：按帧率自动缩放渲染分辨率，必要时逐级降档
export const QUALITY = {
  low: { scale: 0.66, grass: 0.4, outline: false, bloom: true, clouds: 0.34, shadow: 1024, reflect: 0.4 },
  medium: { scale: 0.85, grass: 0.7, outline: true, bloom: true, clouds: 0.5, shadow: 2048, reflect: 0.5 },
  high: { scale: 1.0, grass: 1.0, outline: true, bloom: true, clouds: 0.5, shadow: 2048, reflect: 0.5 },
};

export class Quality {
  constructor(apply) {
    this.apply = apply;
    this.mode = 'auto';
    this.level = 'high';
    this.scale = 1;
    this.toggles = { outline: true, bloom: true, clouds: true, shadow: true, reflect: true };
    this.acc = 0; this.frames = 0; this.cool = 2; this.fps = 60;
    this.opts = this.build();
  }
  build() {
    const p = QUALITY[this.level];
    const t = this.toggles;
    return {
      scale: this.scale, grass: p.grass,
      outline: t.outline && p.outline, bloom: t.bloom && p.bloom,
      clouds: t.clouds ? p.clouds : 0, shadow: t.shadow ? p.shadow : 0, reflect: t.reflect ? p.reflect : 0,
    };
  }
  emit() { this.opts = this.build(); this.apply(this.opts); }
  setMode(mode) {
    this.mode = mode;
    if (mode !== 'auto') { this.level = mode; this.scale = QUALITY[mode].scale; }
    this.cool = 2; this.acc = 0; this.frames = 0;
    this.emit();
  }
  setToggle(key, value) { this.toggles[key] = value; this.emit(); }
  // 每帧调用：dtReal 为真实帧间隔（秒）
  frame(dtReal) {
    if (dtReal > 0.25) return;
    this.acc += dtReal; this.frames++;
    if (this.acc < 1.5) return;
    this.fps = this.frames / this.acc;
    this.acc = 0; this.frames = 0;
    if (this.mode !== 'auto') return;
    if (this.cool > 0) { this.cool--; return; }
    const base = QUALITY[this.level].scale;
    if (this.fps < 42) {
      if (this.scale > 0.56) { this.scale = Math.max(0.55, this.scale - 0.1); this.cool = 1; this.emit(); }
      else if (this.level === 'high') { this.level = 'medium'; this.scale = QUALITY.medium.scale; this.cool = 2; this.emit(); }
      else if (this.level === 'medium') { this.level = 'low'; this.scale = QUALITY.low.scale; this.cool = 2; this.emit(); }
    } else if (this.fps > 58 && this.scale < base) {
      this.scale = Math.min(base, this.scale + 0.05); this.cool = 2; this.emit();
    }
  }
}
