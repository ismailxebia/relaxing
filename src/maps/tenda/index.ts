import * as THREE from 'three';
import { G, clamp, damp, lerp, smooth } from '../../core/globals';
import { Fsq } from '../../render/fsq';
import { createTiers } from '../../render/tiers';
import { touch } from '../../ui/viewport';
import type { App, World } from '../world';
import { createDuduk } from '../duduk';
import { muatModel } from '../umum';
import { T, U, derau } from './cahaya';
import { QUALITY, Renderer } from './renderer';
import { createKain } from './kain';
import { createLampu } from './lampu';
import { createIsi } from './isi';
import { createLuar } from './luar';
import { createSinar } from './sinar';
import { JAM_MAX, JAM_MIN, terapkanJam, waktu } from './waktu';

const FPS = 60, BASE = import.meta.env.BASE_URL;

/** Map 3: duduk berselimut di dalam tenda, pintunya terbuka ke api unggun dan danau berkabut. */
export function createTenda(app: App): World {
  const { stage, settings, tv, ui, amb, saveSoon, reduced } = app;
  const off = new AbortController(), on = { signal: off.signal }; let dead = false, shown = false;
  settings.flap = clamp(settings.flap); settings.jamTenda = clamp(settings.jamTenda, JAM_MIN, JAM_MAX);

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: settings.quality === 'hemat' ? 'low-power' : 'default' });
  renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.05, 260), pipe = new Renderer(new Fsq()), tiers = createTiers(renderer, settings, touch, off.signal, () => applyTier());

  /* ---------- aset ---------- */
  const manager = new THREE.LoadingManager(), loader = new THREE.TextureLoader(manager), pending: Promise<unknown>[] = [];
  manager.onProgress = (_u, a, b) => app.progress(Math.min(0.97, a / Math.max(b, 12)));
  const tex = (url: string, srgb: boolean) => { const t = new THREE.Texture(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; pending.push(loader.loadAsync(BASE + url).then((l) => { t.image = l.image; t.needsUpdate = true; })); return t; };
  const bin = (url: string) => new THREE.FileLoader(manager).setResponseType('arraybuffer').loadAsync(BASE + url).then((b) => new Int16Array(b as ArrayBuffer));
  U.uCemara.value = tex('tenda/cemara.webp', false); U.uCemaraN.value = tex('tenda/cemara_n.webp', false); U.uAcak.value = derau();
  const kayu = 'textures/rosewood_veneer1/', kanvas = tex('tenda/kanvas.webp', false), bulu = tex('tenda/bulu.webp', false), kayuT = tex(kayu + 'diffuse.jpg', true), kayuN = tex(kayu + 'nor_gl.jpg', false), tanah = tex('tenda/tanah.webp', true), tanahN = tex('tenda/tanah_n.webp', false), kulit = tex('tenda/kulit.webp', true);
  const lampu = createLampu(), sinar = createSinar(reduced); scene.add(lampu.group, sinar.group);
  let kain: ReturnType<typeof createKain> | null = null, isi: ReturnType<typeof createIsi> | null = null, luar: ReturnType<typeof createLuar> | null = null;

  /* ---------- pintu ---------- */
  let terakhir = settings.flap > 0.05 ? settings.flap : 0.8, buka = settings.flap;
  const door = () => { if (settings.flap > 0.03) { terakhir = settings.flap; settings.flap = 0; } else settings.flap = terakhir; saveSoon(); ui.sync(); };
  const hit = new THREE.Vector3(), pintu = { kena(r: THREE.Raycaster) { const o = r.ray.origin, d = r.ray.direction, t = (T.zf - o.z) / d.z; if (!(t > 0)) return false; hit.copy(o).addScaledVector(d, t); return hit.y > 0.04 && Math.abs(hit.x) < T.W * (1 - hit.y / T.H); }, tip: () => (settings.flap > 0.03 ? 'Tutup pintu tenda' : 'Buka pintu tenda'), klik: door };

  /* ---------- kamera ---------- */
  const duduk = createDuduk(app, renderer.domElement, camera, {
    layar: () => isi, tengok: [-0.55, 0.50, 0.32], datar: 0.10, klik: [pintu],
    hero(h, port) {
      h.p.set(lerp(-0.10, 0.20, port), lerp(0.73, 0.80, port), lerp(0.96, 1.30, port)); h.fov = lerp(60, 69, port);
      const pitch = lerp(-0.075, -0.13, port), yaw = lerp(0.085, 0.098, port); h.t.copy(h.p).add(new THREE.Vector3(Math.sin(yaw), Math.tan(pitch), -Math.cos(yaw)));
    },
    ukuran(w, h) { const q = pipe.q, dpr = Math.min(devicePixelRatio || 1, q.dpr, Math.sqrt((q.maxPx * tiers.pxK) / (w * h))); renderer.setPixelRatio(dpr); renderer.setSize(w, h); pipe.resize(Math.max(2, Math.floor(w * dpr)), Math.max(2, Math.floor(h * dpr))); },
  }, on);
  function applyTier() { const t = tiers.tier(); pipe.q = QUALITY[t]; duduk.ukur(); ui.tier(t); }
  stage.append(renderer.domElement); applyTier();

  /* ---------- muat ---------- */
  Promise.all([muatModel(BASE + 'tenda/isi.glb', manager, true), muatModel(BASE + 'tenda/rumput.glb', manager), bin('tenda/pintu.bin'), bin('tenda/selimut.bin'), document.fonts.load('500 60px "Instrument Sans Variable"').catch(() => {}), ...pending]).then(async ([props, flora, dPintu, dSelimut]) => {
    if (dead) return; const batu = [...props].find(([k]) => k.startsWith('stone_fire_pit'))![1];
    kain = createKain(dPintu, { kanvas, kayu: kayuT, kayuN }); isi = createIsi(dSelimut, props, { bulu, kanvas }, lampu.bola, touch); luar = createLuar(flora, batu, { tanah, tanahN, kulit }); kain.pintu.update(0, buka, true);
    scene.add(kain.group, isi.group, luar.group); scene.updateMatrixWorld(true); tv.bind(isi.uniforms); tv.mount(isi.rig); duduk.bingkai();
    isi.rig.anchor.getWorldPosition(U.uLayarPos.value); isi.rig.anchor.getWorldDirection(U.uLayarNor.value);
    await renderer.compileAsync(scene, camera).catch(() => {}); if (dead) return; shown = true; app.ready();
  }).catch((err) => { if (dead) return; console.error(err); shown = true; app.ready(); ui.message('Sebagian tenda gagal dimuat. Muat ulang halaman untuk mencoba lagi.'); });

  /* ---------- putaran frame ---------- */
  let last = performance.now(), lastTick = 0, t = 0, fade = 0, lampuK = settings.glow ? 1 : 0, apiK = settings.fire ? 1 : 0, jamTuju: number | null = null; const stats = { ms: 16 }, meter = { uncap: false }, expo = { v: 1 }, apiPos = U.uApi.value.clone(); G.uRain.value = 0;
  function frame(now: number) {
    if (dead) return; requestAnimationFrame(frame); if (document.hidden) return;
    if (now - lastTick < (1000 / FPS) * 0.75 && !meter.uncap) return; lastTick = now;
    const raw = (now - last) / 1000; last = now; const dt = Math.min(raw, 0.11); t += dt; G.uTime.value = t;
    if (jamTuju !== null) { const d = jamTuju - settings.jamTenda; settings.jamTenda += Math.sign(d) * Math.min(Math.abs(d), dt * Math.max(0.12, Math.abs(d) * 1.4)); if (Math.abs(d) < 0.003) { settings.jamTenda = jamTuju; jamTuju = null; saveSoon(); } }
    else if (settings.flow && app.entered) settings.jamTenda = Math.min(JAM_MAX, settings.jamTenda + raw / 3600);
    const g = Math.max(0, Math.sin(t * 0.23) * 0.5 + Math.sin(t * 0.14 + 2) * 0.4 + Math.sin(t * 0.61 + 1) * 0.2); G.uGust.value = damp(G.uGust.value, settings.wind * (0.18 + 0.8 * g), 1.2, dt);
    lampuK = damp(lampuK, settings.glow ? 1 : 0, 3, dt); apiK = damp(apiK, settings.fire ? 1 : 0, 1.4, dt); if (apiK < 0.004) apiK = 0;
    if (kain) buka = kain.pintu.update(dt, settings.flap, reduced);
    terapkanJam(settings.jamTenda, lampuK, apiK, buka); lampu.set(lampuK * waktu.lampu);
    // Nyala api tidak pernah diam: terang dan letaknya bergetar halus.
    const ge = reduced ? 0 : 1, ked = 1 + ge * (0.10 * Math.sin(t * 8.3 + Math.sin(t * 3.1) * 2) + 0.07 * Math.sin(t * 13.7 + 1) + 0.08 * Math.sin(t * 2.3)); U.uApi.value.set(apiPos.x + ge * 0.018 * Math.sin(t * 6.1), apiPos.y + ge * 0.020 * Math.sin(t * 7.7 + 2), apiPos.z, apiK * waktu.api * ked * 1.35);
    const terlihat = buka > 0.004; if (luar) { luar.group.visible = terlihat; luar.nyala(apiK * lerp(1, 0.62, 1 - waktu.malam)); } sinar.tampil(terlihat); sinar.uDebu.value = waktu.debu * (1 - 0.75 * duduk.dekat); sinar.uUap.value = waktu.uap;
    if (isi) isi.osd(settings.jamTenda); const dekat = duduk.gerak(dt, t); if (isi) isi.uniforms.uWatch.value = dekat;
    if (shown && isi) {
      stage.classList.toggle('watching', app.watching && tv.loaded && duduk.dekat > 0.9); tv.setInteractive(app.watching && duduk.dekat > 0.9); tv.update(camera, dt, t);
      const u = isi.uniforms, v = u.uVideo.value * tv.glow, idle = (1 - u.uVideo.value) * tv.glow, c = tv.light.color, k = isi.rig.w * isi.rig.h * 2.4; U.uLayarWarna.value.setRGB(c.r * v + 0.34 * idle, c.g * v + 0.2 * idle, c.b * v + 0.14 * idle).multiplyScalar(k); pipe.glow.copy(c).multiplyScalar(v * 1.1);
      fade = damp(fade, 1, 1.0, dt); pipe.final.uniforms.uFade.value = smooth(0, 1, fade);
      // Mata menyesuaikan diri: di dalam tenda yang tertutup gambar sedikit dicerahkan.
      pipe.render(renderer, scene, camera, terlihat, expo.v * waktu.exp * lerp(1.22, 1, smooth(0, 0.6, buka)));
    }
    ui.tick(dt); amb.update(G.uGust.value * 0.8, waktu.malam, tv.glow * 0.3, tv.playing ? 1 : 0, 0, apiK, 1 - smooth(0, 0.5, buka)); stats.ms = lerp(stats.ms, raw * 1000, 0.05); if (shown) tiers.tick(raw, dt, FPS);
  }
  requestAnimationFrame(frame);

  return {
    dev: { G, U, settings, tv, pipe, renderer, scene, camera, stats, meter, expo, setWatching: app.watch, get isi() { return isi; }, get luar() { return luar; } },
    set(k) { if (k === 'quality') applyTier(); if (k === 'jamTenda') jamTuju = null; if (k === 'flap' && settings.flap > 0.03) terakhir = settings.flap; if (k === 'flap') ui.pintu(); },
    hour(h) { jamTuju = h; }, door,
    dispose() {
      dead = true; off.abort(); duduk.lepas(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove(); scene.clear();
      for (const u of [U.uCemara, U.uCemaraN, U.uAcak, U.uPantul, U.uSinar, U.uCelah, U.uLampuPeta, U.uLapis, U.uTinggi]) u.value = null;
    },
  };
}
