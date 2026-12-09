// WebAudio 合成音效 + 轻量背景音乐（无需任何音频素材文件）
class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgmTimer = null;
    this.bgmStep = 0;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  tone({ freq = 440, dur = 0.15, type = 'sine', vol = 0.3, slide = 0, delay = 0 }) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise({ dur = 0.2, vol = 0.2, delay = 0 }) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = vol;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    src.connect(f).connect(g).connect(this.master);
    src.start(t0);
  }

  // ---- 具体音效 ----
  hop()      { this.tone({ freq: 320, dur: 0.08, type: 'sine', vol: 0.12, slide: 120 }); }
  press()    { this.tone({ freq: 200 + Math.random() * 60, dur: 0.05, type: 'square', vol: 0.08 }); }
  pop() {
    this.noise({ dur: 0.18, vol: 0.25 });
    this.tone({ freq: 500, dur: 0.22, type: 'sine', vol: 0.3, slide: 380 });
    this.tone({ freq: 750, dur: 0.18, type: 'triangle', vol: 0.2, slide: 500, delay: 0.05 });
  }
  fail()     { this.tone({ freq: 220, dur: 0.25, type: 'sawtooth', vol: 0.12, slide: -110 }); }
  combo(n) {
    const base = 440 + Math.min(n, 8) * 60;
    this.tone({ freq: base, dur: 0.1, type: 'triangle', vol: 0.25 });
    this.tone({ freq: base * 1.5, dur: 0.12, type: 'triangle', vol: 0.22, delay: 0.07 });
  }
  mole()     { this.tone({ freq: 140, dur: 0.3, type: 'sawtooth', vol: 0.18, slide: 90 }); this.noise({ dur: 0.25, vol: 0.12 }); }
  scare()    { this.tone({ freq: 600, dur: 0.1, type: 'square', vol: 0.15, slide: 300 }); this.tone({ freq: 900, dur: 0.12, type: 'square', vol: 0.12, slide: 400, delay: 0.08 }); }
  powerup()  { [523, 659, 784, 1047].forEach((f, i) => this.tone({ freq: f, dur: 0.14, type: 'triangle', vol: 0.22, delay: i * 0.07 })); }
  steal()    { this.tone({ freq: 400, dur: 0.3, type: 'sawtooth', vol: 0.15, slide: -260 }); }
  tick()     { this.tone({ freq: 880, dur: 0.06, type: 'sine', vol: 0.15 }); }
  gameover() { [660, 550, 440, 330].forEach((f, i) => this.tone({ freq: f, dur: 0.25, type: 'triangle', vol: 0.25, delay: i * 0.18 })); }
  start()    { [392, 523, 659, 784].forEach((f, i) => this.tone({ freq: f, dur: 0.15, type: 'triangle', vol: 0.25, delay: i * 0.09 })); }

  // ---- 轻快背景音乐（五声音阶循环） ----
  startBgm() {
    this.stopBgm();
    const ctx = this.ensure();
    if (!ctx) return;
    const melody = [523, 659, 784, 659, 880, 784, 659, 523, 587, 659, 523, 392, 523, 659, 784, 1047];
    const bass = [131, 131, 175, 196];
    this.bgmStep = 0;
    this.bgmTimer = setInterval(() => {
      if (this.muted || !this.ctx) return;
      const s = this.bgmStep++;
      this.tone({ freq: melody[s % melody.length], dur: 0.16, type: 'triangle', vol: 0.05 });
      if (s % 4 === 0) this.tone({ freq: bass[(s / 4) % bass.length], dur: 0.3, type: 'sine', vol: 0.07 });
    }, 210);
  }

  stopBgm() {
    if (this.bgmTimer) { clearInterval(this.bgmTimer); this.bgmTimer = null; }
  }
}

export const audio = new AudioEngine();