import { clamp } from '../core/globals';

/** Suara ruangan disintesis langsung, tanpa file audio: angin, gesekan daun, jangkrik, dengung tabung. */
export class Ambience {
  private ctx: AudioContext | null = null; private noiseBuf!: AudioBuffer;
  private master!: GainNode; private wind!: GainNode; private windF!: BiquadFilterNode; private leaf!: GainNode; private cricket!: GainNode; private hum!: GainNode; private rain!: GainNode; private drum!: GainNode; private tok!: GainNode; private nextTok = 0;
  private luar!: BiquadFilterNode; private api!: GainNode; private letup!: GainNode; private nextLetup = 0;
  volume = 0.55;
  started = false;

  start() {
    if (this.started) { void this.ctx?.resume(); return; }
    this.started = true;
    const c = (this.ctx = new AudioContext());
    this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(c.destination);
    const len = c.sampleRate * 6, buf = (this.noiseBuf = c.createBuffer(2, len, c.sampleRate));
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch); let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16; }
      const f = 4000; for (let i = 0; i < f; i++) { const k = i / f; d[i] = d[i] * k + d[len - f + i] * (1 - k); } // sambungan loop halus
    }
    const noise = (rate: number) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = 6 - 4000 / c.sampleRate; s.playbackRate.value = rate; s.start(0, Math.random() * 4); return s; };
    const filt = (type: BiquadFilterType, f: number, q = 0.7) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
    // Semua suara luar lewat satu saringan: terbuka penuh, atau teredam saat pintu tenda ditutup.
    this.luar = filt('lowpass', 20000, 0.3); this.luar.connect(this.master);
    const gain = (v = 0) => { const g = c.createGain(); g.gain.value = v; g.connect(this.luar); return g; };
    this.wind = gain(); this.windF = filt('lowpass', 420, 0.9); noise(0.6).connect(this.windF).connect(filt('highpass', 70)).connect(this.wind);
    this.leaf = gain(); noise(1.25).connect(filt('highpass', 2300)).connect(filt('lowpass', 7800)).connect(this.leaf);
    this.hum = gain(); const o = c.createOscillator(); o.frequency.value = 100; o.type = 'triangle'; const og = c.createGain(); og.gain.value = 0.5; o.connect(og).connect(this.hum); noise(0.4).connect(filt('bandpass', 210, 2)).connect(this.hum); o.start();
    // Hujan: desis lebar di luar, gemuruh rendah di atap, dan ketukan tetes satu-satu di kaca.
    this.rain = gain(); noise(1).connect(filt('highpass', 850)).connect(filt('lowpass', 8200)).connect(this.rain);
    this.drum = gain(); noise(0.8).connect(filt('bandpass', 260, 0.5)).connect(this.drum);
    this.tok = gain(1);
    // Api unggun: desau rendah dan letupan kayu.
    this.api = gain(); noise(0.7).connect(filt('bandpass', 330, 0.6)).connect(this.api); noise(1.1).connect(filt('bandpass', 2600, 0.5)).connect(this.api); this.letup = gain(1);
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

  /** Satu letupan kayu di api: bunyi kering yang sangat pendek, sesekali disusul rentetan kecil. */
  private krek(t: number, k: number) {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(), keras = Math.random() ** 3, len = 0.006 + 0.03 * keras + Math.random() * 0.008;
    s.buffer = this.noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 1.6; f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * 3800 - keras * 600; f.Q.value = 0.8 + Math.random() * 1.5; p.pan.value = -0.25 + Math.random() * 0.2;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime((0.10 + 0.85 * keras) * k, t + 0.0012); g.gain.exponentialRampToValueAtTime(1e-4, t + len); s.connect(f).connect(g).connect(p).connect(this.letup); s.start(t, Math.random() * 5); s.stop(t + len + 0.02);
  }

  /**
   * Geluduk, disintesis: retakan pendek (hanya bila dekat), lalu gemuruh yang bergulung dan makin rendah.
   * `power` 0 = jauh sekali, 1 = di atas rumah.
   */
  thunder(delay: number, power: number) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx, t0 = c.currentTime + delay, dur = 4.5 + (1 - power) * 3 + Math.random() * 2;
    const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true; src.playbackRate.value = 0.32 + 0.12 * Math.random();
    const lp = c.createBiquadFilter(), g = c.createGain(), pan = c.createStereoPanner(); lp.type = 'lowpass'; lp.Q.value = 0.6;
    lp.frequency.setValueAtTime(150 + power * 620, t0); lp.frequency.exponentialRampToValueAtTime(58, t0 + dur);
    // Gulungan: beberapa puncak acak yang makin lemah.
    const n = 48, curve = new Float32Array(n); let v = 0;
    for (let i = 0; i < n; i++) { const x = i / (n - 1); if (Math.random() < 0.24) v = 1; v *= 0.80; curve[i] = (0.32 + 0.68 * v) * Math.min(1, x * (4 + power * 26)) * (1 - x) ** 1.7 * (0.5 + 1.1 * power); }
    curve[0] = curve[n - 1] = 0; g.gain.value = 0; g.gain.setValueCurveAtTime(curve, t0, dur);
    pan.pan.setValueAtTime(-0.5 + Math.random(), t0); pan.pan.linearRampToValueAtTime(-0.5 + Math.random(), t0 + dur);
    src.connect(lp).connect(g).connect(pan).connect(this.master); src.start(t0, Math.random() * 4); src.stop(t0 + dur + 0.1);
    if (power > 0.55) {
      const s2 = c.createBufferSource(), hp = c.createBiquadFilter(), g2 = c.createGain(); s2.buffer = this.noiseBuf; s2.loop = true; s2.playbackRate.value = 1.1; hp.type = 'bandpass'; hp.frequency.value = 1500; hp.Q.value = 0.4;
      g2.gain.setValueAtTime(0, t0); let at = t0; for (let i = 0; i < 4; i++) { g2.gain.linearRampToValueAtTime((power - 0.5) * (0.9 - i * 0.17), at + 0.006); g2.gain.exponentialRampToValueAtTime(0.012, at + 0.05 + Math.random() * 0.05); at += 0.06 + Math.random() * 0.07; }
      g2.gain.exponentialRampToValueAtTime(1e-4, at + 0.5); s2.connect(hp).connect(g2).connect(pan); s2.start(t0, Math.random() * 4); s2.stop(at + 0.6);
    }
  }

  update(gust: number, night: number, screen: number, duck: number, rain = 0, fire = 0, tutup = 0) {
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
    set(this.luar.frequency, 20000 * (0.045 ** tutup), 0.35); set(this.api.gain, fire * (0.10 + 0.05 * Math.sin(t * 1.7) * Math.sin(t * 0.63)), 0.3);
    if (fire > 0.02 && this.ctx.state === 'running') {
      if (this.nextLetup < t) this.nextLetup = t + 0.02;
      for (let i = 0; i < 6 && this.nextLetup < t + 0.1; i++) { this.krek(this.nextLetup, fire * 0.5); this.nextLetup += Math.random() < 0.3 ? 0.012 + Math.random() * 0.05 : 0.05 + Math.random() ** 2 * 0.9; }
    }
    set(this.cricket.gain, night * night * 0.022 * (1 - rain), 1.5); set(this.hum.gain, screen * 0.006);
  }
}
