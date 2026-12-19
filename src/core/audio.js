// 程序化环境声：风、湖水、雨、夜虫与鸟鸣、柔和的和弦铺底（纯 WebAudio，无外部素材）
export class AmbientAudio {
  constructor() {
    this.ctx = null;
    this.on = false;
    this.t = 0;
    this.nextChirp = 1.5;
    this.nextCricket = 0.5;
    this.nextChord = 0;
    this.chordIdx = 0;
    this.rain = 0;
    this.night = 0;
    this.volume = 1;
  }

  init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    const ctx = (this.ctx = new AC());
    const master = (this.master = ctx.createGain());
    master.gain.value = 0;
    master.connect(ctx.destination);

    // 噪声源：3 秒柔和噪声缓冲
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = last * 0.72 + w * 0.28;
      d[i] = last * 1.6;
    }
    const noise = () => {
      const s = ctx.createBufferSource();
      s.buffer = buf; s.loop = true;
      s.start(ctx.currentTime + Math.random() * 0.1);
      return s;
    };
    const lfo = (freq, depth, param) => {
      const o = ctx.createOscillator(); o.frequency.value = freq;
      const g = ctx.createGain(); g.gain.value = depth;
      o.connect(g); g.connect(param); o.start();
      return o;
    };

    // 风：带通噪声 + 缓慢起伏
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.075;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 360; bp.Q.value = 0.55;
    noise().connect(bp); bp.connect(this.windGain); this.windGain.connect(master);
    lfo(0.047, 0.032, this.windGain.gain);
    lfo(0.09, 140, bp.frequency);
    this._bp = bp;

    // 湖水轻拍
    this.waterGain = ctx.createGain(); this.waterGain.gain.value = 0.035;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 480; lp.Q.value = 0.3;
    noise().connect(lp); lp.connect(this.waterGain); this.waterGain.connect(master);
    lfo(0.11, 0.016, this.waterGain.gain);

    // 雨
    this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1500;
    noise().connect(hp); hp.connect(this.rainGain); this.rainGain.connect(master);

    // 和弦铺底
    this.pad = ctx.createGain(); this.pad.gain.value = 0.5;
    const padLp = ctx.createBiquadFilter(); padLp.type = 'lowpass'; padLp.frequency.value = 780; padLp.Q.value = 0.4;
    this.pad.connect(padLp); padLp.connect(master);
    const chords = [
      [146.83, 220.0, 329.63, 369.99, 440.0],   // D add9
      [123.47, 185.0, 293.66, 369.99, 440.0],   // Bm7
      [98.0, 146.83, 246.94, 369.99, 392.0],    // G maj7
      [110.0, 164.81, 277.18, 329.63, 493.88],  // A add9
    ];
    this.chordOsc = [];
    this.chordGains = [];
    const pans = [-0.4, 0.3, -0.15, 0.4, 0.1];
    chords[0].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = i === 0 ? 'sine' : i === 1 ? 'triangle' : 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 0.05 : i === 1 ? 0.028 : 0.018;
      let node = g;
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner(); p.pan.value = pans[i];
        g.connect(p); node = p;
      }
      o.connect(g); node.connect(this.pad); o.start();
      this.chordOsc.push(o); this.chordGains.push(g);
    });
    this.chordSets = chords;
    lfo(0.031, 0.008, this.pad.gain);
    return true;
  }

  toggle() {
    if (!this.ctx && !this.init()) return false;
    this.on = !this.on;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.master.gain.setTargetAtTime(this.on ? 0.85 * this.volume : 0, this.ctx.currentTime, 0.25);
    return this.on;
  }

  setVolume(v) {
    this.volume = v;
    if (this.ctx && this.on) this.master.gain.setTargetAtTime(0.85 * v, this.ctx.currentTime, 0.1);
  }

  chirp() {
    const ctx = this.ctx, t0 = ctx.currentTime;
    const notes = 2 + Math.floor(Math.random() * 3);
    const base = 2300 + Math.random() * 1500;
    for (let i = 0; i < notes; i++) {
      const t = t0 + i * (0.11 + Math.random() * 0.07);
      const o = ctx.createOscillator(); o.type = 'sine';
      const f = base * (0.9 + Math.random() * 0.35);
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * (1.18 + Math.random() * 0.25), t + 0.07);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.022, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      let node = g;
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8;
        g.connect(p); node = p;
      }
      o.connect(g); node.connect(this.master);
      o.start(t); o.stop(t + 0.14);
    }
  }

  cricket() {
    const ctx = this.ctx, t0 = ctx.currentTime;
    const f = 4200 + Math.random() * 500;
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const t = t0 + i * 0.075;
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.006, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + 0.07);
    }
  }

  update(dt, night, rain) {
    if (!this.ctx || !this.on) return;
    this.t += dt;
    const ctx = this.ctx, now = ctx.currentTime;
    this.rain += (rain - this.rain) * Math.min(1, dt * 1.5);
    this.night += (night - this.night) * Math.min(1, dt * 0.8);
    this.rainGain.gain.setTargetAtTime(this.rain * 0.085, now, 0.6);
    this.windGain.gain.setTargetAtTime(0.05 + this.rain * 0.03, now, 1.2);
    if (this.t > this.nextChirp) {
      if (this.night < 0.45 && this.rain < 0.3) this.chirp();
      this.nextChirp = this.t + 2.2 + Math.random() * 5.5;
    }
    if (this.t > this.nextCricket) {
      if (this.night > 0.5 && this.rain < 0.4) this.cricket();
      this.nextCricket = this.t + 0.45 + Math.random() * 1.1;
    }
    if (this.t > this.nextChord) {
      this.chordIdx = (this.chordIdx + 1) % this.chordSets.length;
      const ch = this.chordSets[this.chordIdx];
      for (let i = 0; i < this.chordOsc.length; i++) {
        this.chordOsc[i].frequency.setTargetAtTime(ch[i], now, 2.2);
      }
      this.nextChord = this.t + 17;
    }
  }
}
