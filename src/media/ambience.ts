import { clamp } from '../core/globals';

/** Suara ruangan disintesis langsung, tanpa file audio: angin, gesekan daun, jangkrik, dengung tabung. */
export class Ambience {
  private ctx: AudioContext | null = null;
  private master!: GainNode; private wind!: GainNode; private windF!: BiquadFilterNode; private leaf!: GainNode; private cricket!: GainNode; private hum!: GainNode; private rain!: GainNode; private drum!: GainNode; private tok!: GainNode; private nextTok = 0;
  volume = 0.55;
  started = false;

  start() {
    if (this.started) { void this.ctx?.resume(); return; }
    this.started = true;
    const c = (this.ctx = new AudioContext());
    this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(c.destination);
    const len = c.sampleRate * 6, buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch); let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16; }
      const f = 4000; for (let i = 0; i < f; i++) { const k = i / f; d[i] = d[i] * k + d[len - f + i] * (1 - k); } // sambungan loop halus
    }
    const noise = (rate: number) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = 6 - 4000 / c.sampleRate; s.playbackRate.value = rate; s.start(0, Math.random() * 4); return s; };
    const filt = (type: BiquadFilterType, f: number, q = 0.7) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
    const gain = (v = 0) => { const g = c.createGain(); g.gain.value = v; g.connect(this.master); return g; };
    this.wind = gain(); this.windF = filt('lowpass', 420, 0.9); noise(0.6).connect(this.windF).connect(filt('highpass', 70)).connect(this.wind);
    this.leaf = gain(); noise(1.25).connect(filt('highpass', 2300)).connect(filt('lowpass', 7800)).connect(this.leaf);
    this.hum = gain(); const o = c.createOscillator(); o.frequency.value = 100; o.type = 'triangle'; const og = c.createGain(); og.gain.value = 0.5; o.connect(og).connect(this.hum); noise(0.4).connect(filt('bandpass', 210, 2)).connect(this.hum); o.start();
    // Hujan: desis lebar di luar, gemuruh rendah di atap, dan ketukan tetes satu-satu di kaca.
    this.rain = gain(); noise(1).connect(filt('highpass', 850)).connect(filt('lowpass', 8200)).connect(this.rain);
    this.drum = gain(); noise(0.8).connect(filt('bandpass', 260, 0.5)).connect(this.drum);
    this.tok = gain(1);
    this.cricket = gain();
    for (const [f, rate, pan] of [[4350, 0.83, -0.6], [4720, 0.67, 0.5], [3980, 1.07, 0.1]] as const) {
      const osc = c.createOscillator(); osc.frequency.value = f; const am = c.createGain(); am.gain.value = 0;
      const trill = c.createOscillator(); trill.frequency.value = 27 + rate * 4; const tg = c.createGain(); tg.gain.value = 0.5; trill.connect(tg).connect(am.gain);
      const gate = c.createGain(); gate.gain.value = 0; const lfo = c.createOscillator(); lfo.frequency.value = rate; const sh = c.createWaveShaper();
      sh.curve = Float32Array.from({ length: 256 }, (_, i) => clamp((i / 127.5 - 1 - 0.15) * 5)); lfo.connect(sh).connect(gate.gain);
      const p = c.createStereoPanner(); p.pan.value = pan; osc.connect(am).connect(gate).connect(p).connect(this.cricket);
      osc.start(); trill.start(); lfo.start();
    }
  }

  /** Satu tetes di kaca atau daun: denting sangat pendek dengan nada acak. */
  private drop(t: number, rain: number) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(), leaf = Math.random() < 0.4;
    const f = leaf ? 420 + Math.random() * 500 : 1500 + Math.random() * 2600, len = leaf ? 0.05 : 0.018 + Math.random() * 0.03;
    o.frequency.setValueAtTime(f * 1.5, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.012);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime((0.008 + Math.random() * 0.028) * (0.5 + rain * 0.5), t + 0.002); g.gain.exponentialRampToValueAtTime(1e-4, t + len);
    p.pan.value = -0.8 + Math.random() * 0.9;
    o.connect(g).connect(p).connect(this.tok); o.start(t); o.stop(t + len + 0.02);
  }

  update(gust: number, night: number, screen: number, duck: number, rain = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, set = (p: AudioParam, v: number, k = 0.25) => p.setTargetAtTime(v, t, k);
    set(this.master.gain, this.volume * (1 - 0.62 * duck), 0.6);
    set(this.wind.gain, 0.1 + gust * 0.75); set(this.windF.frequency, 260 + gust * 620);
    set(this.leaf.gain, 0.012 + gust * gust * 0.34);
    set(this.rain.gain, rain * (0.16 + gust * 0.1), 0.8); set(this.drum.gain, rain * rain * 0.42, 0.8);
    if (rain > 0.02 && this.ctx.state === 'running') {
      if (this.nextTok < t) this.nextTok = t + 0.02;
      for (let i = 0; i < 6 && this.nextTok < t + 0.1; i++) { this.drop(this.nextTok, rain); this.nextTok += (0.02 + Math.random() * 0.16) / (0.25 + rain); }
    }
    set(this.cricket.gain, night * night * 0.022 * (1 - rain), 1.5); set(this.hum.gain, screen * 0.006);
  }
}
