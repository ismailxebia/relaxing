import * as THREE from 'three';
import { CSS3DObject, CSS3DRenderer } from 'three/addons/renderers/CSS3DRenderer.js';
import { damp } from '../core/globals';
import type { ScreenRig } from '../world/computer';
import { Ambilight } from './ambilight';
import { ERRORS, fetchInfo, loadApi, type Media } from './youtube';

type Uniforms = Record<'uPower' | 'uVideo' | 'uStatic' | 'uWatch' | 'uScan', { value: number }>;
export interface TvEvents { change(): void; message(text: string): void }

const STORE = 'cozywatch.queue';

/** Pemutar: iframe YouTube sungguhan yang diposisikan 3D tepat di belakang kaca monitor. */
export class Tv {
  readonly css = new CSS3DRenderer();
  readonly light = new Ambilight();
  queue: Media[] = [];
  index = -1;
  on = true;
  playing = false;
  /** true sejak video dipilih sampai dikeluarkan */
  loaded = false;
  fill = false;
  volume = 70;
  muted = false;
  private scene = new THREE.Scene();
  private holder = document.createElement('div');
  private frame = document.createElement('div');
  private obj: CSS3DObject;
  private player: YT.Player | null = null;
  private ready = false;
  private busyUntil = 0;
  private revealed = false;
  private rig!: ScreenRig;
  private token = 0;
  private errStreak = 0;

  private u: Uniforms | null = null;

  constructor(private ev: TvEvents) {
    this.css.domElement.className = 'css3d';
    this.holder.className = 'tv';
    this.frame.className = 'tv-frame';
    this.holder.append(this.frame);
    // Klik saat bar tersembunyi mendarat di sini, bukan di iframe: perlakukan seperti klik di YouTube. Sentuhan cukup memunculkan bar.
    this.holder.addEventListener('click', (e) => { if ((e as PointerEvent).pointerType !== 'touch') this.toggle(); });
    this.obj = new CSS3DObject(this.holder);
    this.obj.matrixAutoUpdate = false;
    this.scene.add(this.obj);
    try {
      const s = JSON.parse(localStorage.getItem(STORE) ?? 'null');
      if (Array.isArray(s?.queue)) this.queue = s.queue.filter((m: Media) => m && (m.id || m.list)).slice(0, 60);
      if (typeof s?.volume === 'number') this.volume = Math.min(100, Math.max(0, s.volume));
    } catch { /* penyimpanan diblokir: mulai dari kosong */ }
  }

  private save() {
    try { localStorage.setItem(STORE, JSON.stringify({ queue: this.queue, volume: this.volume })); } catch { /* abaikan */ }
  }

  /** Layar milik map yang sedang aktif. Saat pindah map, iframe tetap hidup dan suaranya terus jalan. */
  bind(u: Uniforms) { this.u = u; }
  unbind() { this.u = null; this.holder.style.visibility = 'hidden'; }

  mount(rig: ScreenRig) {
    this.rig = rig;
    const small = Math.min(innerWidth, innerHeight) < 640;
    // Ukuran asli iframe menentukan kualitas yang dipilih YouTube, jadi dibuat cukup besar.
    const h = small ? 480 : rig.kind === 'crt' ? 864 : 810, w = Math.round((h * rig.w) / rig.h);
    this.holder.style.width = `${w}px`; this.holder.style.height = `${h}px`;
    this.holder.dataset.kind = rig.kind;
    rig.anchor.updateWorldMatrix(true, false);
    this.obj.matrix.copy(rig.anchor.matrixWorld).scale(new THREE.Vector3(rig.w / w, rig.h / h, 1));
    this.obj.matrixWorldNeedsUpdate = true;
    this.layout();
  }

  private layout() {
    this.holder.classList.toggle('fill', this.fill && this.rig?.kind === 'crt');
  }
  setFill(v: boolean) { this.fill = v; this.layout(); this.ev.change(); }

  get current() { return this.queue[this.index] as Media | undefined; }

  /** Tambah ke antrean; langsung putar bila `now`. */
  async add(m: Media, now: boolean) {
    let i = this.queue.findIndex((q) => q.id === m.id && q.list === m.list);
    if (i < 0) { this.queue.push({ ...m }); i = this.queue.length - 1; } else if (m.start) this.queue[i].start = m.start;
    this.save(); this.ev.change();
    if (now) void this.play(i);
    const item = this.queue[i];
    if (item.id && !item.title) {
      const info = await fetchInfo(item.id);
      if (info) { item.title = info.title; item.author = info.author; this.save(); this.ev.change(); }
    }
  }

  remove(i: number) {
    const cur = i === this.index;
    this.queue.splice(i, 1);
    if (i < this.index) this.index--;
    if (cur) { if (this.queue.length) void this.play(Math.min(i, this.queue.length - 1)); else this.eject(); }
    this.save(); this.ev.change();
  }

  async play(i: number) {
    const m = this.queue[i];
    if (!m) return;
    const my = ++this.token;
    this.index = i; this.on = true; this.loaded = true; this.revealed = false;
    this.busyUntil = performance.now() + 900;
    this.ev.change();
    if (m.id) void this.light.load(m.id);
    try { await loadApi(); } catch {
      this.ev.message('YouTube tidak bisa dihubungi. Periksa koneksi internet, lalu coba lagi.');
      this.eject(); return;
    }
    if (my !== this.token) return;
    if (!this.player) this.create(m); else if (this.ready) this.load(m);
    // Bila autoplay ditahan browser, layar tetap dibuka supaya videonya bisa diklik langsung.
    setTimeout(() => { if (my === this.token && this.loaded) this.revealed = true; }, 4500);
  }

  private load(m: Media) {
    const p = this.player!;
    if (m.id) p.loadVideoById({ videoId: m.id, startSeconds: m.start ?? 0 });
    else p.loadPlaylist({ list: m.list!, listType: 'playlist' });
  }

  private create(m: Media) {
    const el = document.createElement('div');
    this.frame.replaceChildren(el);
    this.player = new YT.Player(el, {
      width: '100%', height: '100%', videoId: m.id,
      playerVars: { autoplay: 1, controls: 0, rel: 0, playsinline: 1, iv_load_policy: 3, fs: 0, disablekb: 1, start: m.start, origin: location.origin,
        ...(m.id ? {} : { list: m.list, listType: 'playlist' }) } as YT.PlayerVars,
      events: {
        onReady: () => {
          this.ready = true; this.applyVolume();
          const c = this.current;
          if (c && c !== m) this.load(c); else this.player!.playVideo();
        },
        onStateChange: (e) => {
          this.playing = e.data === YT.PlayerState.PLAYING;
          if (this.playing) {
            this.revealed = true; this.errStreak = 0;
            const id = this.videoId(); if (id && this.current && !this.current.id) void this.light.load(id);
            if (!this.on) this.player!.pauseVideo();
          }
          if (e.data === YT.PlayerState.ENDED && !this.current?.list) this.next(true);
          this.ev.change();
        },
        onError: (e) => {
          this.ev.message(ERRORS[e.data] ?? 'Video ini tidak bisa diputar. Coba video lain.');
          this.errStreak++;
          if (this.queue.length > 1 && this.errStreak < this.queue.length && (e.data as number) !== 153) setTimeout(() => this.next(true), 1600);
          else this.revealed = true;
        },
      },
    });
  }

  private videoId() { try { return (this.player as unknown as { getVideoData(): { video_id: string } }).getVideoData().video_id; } catch { return ''; } }
  private call<T>(f: (p: YT.Player) => T, d: T): T { if (!this.player || !this.ready) return d; try { return f(this.player) ?? d; } catch { return d; } }

  toggle() {
    if (!this.on) return this.setPower(true);
    if (!this.loaded) { if (this.queue.length) void this.play(Math.max(0, this.index)); return; }
    this.call((p) => (this.playing ? p.pauseVideo() : p.playVideo()), undefined);
  }
  next(auto = false) {
    if (this.current?.list && !auto) return this.call((p) => p.nextVideo(), undefined);
    if (this.index + 1 < this.queue.length) void this.play(this.index + 1);
    else if (auto && this.queue.length > 1) void this.play(0);
  }
  prev() {
    if (this.time > 5 || this.index <= 0) this.seek(0); else void this.play(this.index - 1);
  }
  seek(s: number) { this.call((p) => p.seekTo(s, true), undefined); }
  get time() { return this.call((p) => p.getCurrentTime(), 0); }
  get duration() { return this.call((p) => p.getDuration(), 0); }
  get isLive() { return this.call((p) => !!(p as unknown as { getVideoData(): { isLive?: boolean } }).getVideoData().isLive, false); }
  get title() { return this.current?.title || (this.loaded ? 'Memuat judul…' : ''); }

  setVolume(v: number) { this.volume = Math.round(v); this.muted = false; this.applyVolume(); this.save(); this.ev.change(); }
  toggleMute() { this.muted = !this.muted; this.applyVolume(); this.ev.change(); }
  private applyVolume() { this.call((p) => { if (this.muted) p.mute(); else { p.unMute(); p.setVolume(this.volume); } }, undefined); }

  setPower(v: boolean) {
    this.on = v;
    if (!v) this.call((p) => p.pauseVideo(), undefined);
    else if (this.loaded) { this.busyUntil = performance.now() + 500; this.call((p) => p.playVideo(), undefined); }
    this.ev.change();
  }
  eject() {
    this.token++; this.loaded = false; this.playing = false; this.index = -1;
    this.call((p) => p.stopVideo(), undefined); this.ev.change();
  }

  /** Seberapa terang layar menerangi ruangan (0 = mati). */
  glow = 0;
  update(cam: THREE.PerspectiveCamera, dt: number, time: number) {
    const u = this.u; if (!u) return;
    const waiting = this.loaded && (!this.revealed || performance.now() < this.busyUntil);
    u.uPower.value = damp(u.uPower.value, this.on ? 1 : 0, this.on ? 3.2 : 9, dt);
    u.uStatic.value = damp(u.uStatic.value, waiting && this.on ? 1 : 0, waiting ? 22 : 8, dt);
    u.uVideo.value = damp(u.uVideo.value, this.loaded && !waiting ? 1 : 0, 9, dt);
    if (u.uVideo.value > 0.999) u.uVideo.value = 1;
    this.holder.style.visibility = this.loaded && u.uVideo.value > 0.01 ? 'visible' : 'hidden';
    const d = this.duration;
    this.light.update(d > 0 ? this.time / d : 0.5, this.playing, time, dt);
    this.glow = damp(this.glow, this.on ? 1 : 0, 6, dt);
    this.css.render(this.scene, cam);
  }
  /** Iframe menelan semua gerakan mouse. Saat bar tersembunyi iframe dibuat tembus, supaya gerakan di atas video memunculkan bar lagi. */
  setAsleep(v: boolean) { this.holder.classList.toggle('asleep', v); }
  setInteractive(v: boolean) { this.holder.style.pointerEvents = v ? 'auto' : 'none'; }
}
