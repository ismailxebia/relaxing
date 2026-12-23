import * as THREE from 'three';
import { G, clamp, damp, lerp, smooth } from '../../core/globals';
import { Fsq } from '../../render/fsq';
import { createTiers } from '../../render/tiers';
import { touch } from '../../ui/viewport';
import type { App, World } from '../world';
import { createDuduk } from '../duduk';
import { muatModel } from '../umum';
import { U } from './light';
import { QUALITY, Renderer } from './renderer';
import { createTerrace } from './terrace';
import { createBackdrop } from './backdrop';
import { createPlants } from './plants';
import { createLap } from './lap';
import { createRain } from './rain';
import { createStorm } from './storm';
import { createRanting } from './ranting';
import { createTrees } from './pohon';
import { JAM_MAX, JAM_MIN, terapkanJam, waktu } from './waktu';

const FPS = 60, BASE = import.meta.env.BASE_URL;

/** Map 2: teras rumah saat hujan, dilihat dari kursi dengan laptop di pangkuan. */
export function createTeras(app: App): World {
  const { stage, settings, tv, ui, amb, saveSoon, reduced } = app;
  const off = new AbortController(), on = { signal: off.signal }; let dead = false, shown = false;
  settings.pour = clamp(settings.pour, 0.1, 1);

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: settings.quality === 'hemat' ? 'low-power' : 'default' });
  renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(56, 1, 0.05, 60);
  const fsq = new Fsq(), pipe = new Renderer(fsq), tiers = createTiers(renderer, settings, touch, off.signal, () => applyTier());

  /* ---------- aset ---------- */
  const manager = new THREE.LoadingManager(), loader = new THREE.TextureLoader(manager), pending: Promise<unknown>[] = [];
  manager.onProgress = (_u, a, b) => app.progress(Math.min(0.97, a / Math.max(b, 14)));
  const tex = (url: string, srgb: boolean, rep = true) => {
    const t = new THREE.Texture(); t.wrapS = THREE.RepeatWrapping; t.wrapT = rep ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    pending.push(loader.loadAsync(BASE + url).then((l) => { t.image = l.image; t.needsUpdate = true; })); return t;
  };
  U.uHutan.value = tex('teras/hutan.webp', false, false); U.uLangit.value = tex('teras/langit.webp', false, false);
  const kayu = 'textures/rosewood_veneer1/';
  const terrace = createTerrace({ papan: tex('teras/papan.webp', true), papanN: tex('teras/papan_n.webp', false), ruang: tex('teras/ruang.webp', false, false), kayu: tex(kayu + 'diffuse.jpg', true), kayuN: tex(kayu + 'nor_gl.jpg', false) });
  const wol = tex('teras/wol.webp', true), wolN = tex('teras/wol_n.webp', false);
  const trees = createTrees(tex('teras/pohon.webp', false, false), tex('teras/pohon_n.webp', false, false)), back = createBackdrop(), rain = createRain(), storm = createStorm(amb, reduced);
  scene.add(terrace.group, back.group, trees, rain.group);
  let lap: ReturnType<typeof createLap> | null = null;

  /* ---------- kamera ---------- */
  const duduk = createDuduk(app, renderer.domElement, camera, {
    layar: () => lap, tengok: [-0.36, 0.46, 0.3], datar: 0.2,
    hero(h, port) {
      h.p.set(lerp(0.01, 0.03, port), lerp(1.21, 1.25, port), lerp(0.44, 0.52, port)); h.fov = lerp(61, 69, port);
      const pitch = lerp(-0.195, -0.21, port), yaw = lerp(0.035, -0.02, port); h.t.copy(h.p).add(new THREE.Vector3(Math.sin(yaw), Math.tan(pitch), -1));
    },
    ukuran(w, h) {
      const q = pipe.q, dpr = Math.min(devicePixelRatio || 1, q.dpr, Math.sqrt((q.maxPx * tiers.pxK) / (w * h)));
      renderer.setPixelRatio(dpr); renderer.setSize(w, h); pipe.resize(Math.max(2, Math.floor(w * dpr)), Math.max(2, Math.floor(h * dpr)));
    },
  }, on);
  function applyTier() { const t = tiers.tier(); pipe.q = QUALITY[t]; rain.setDensity(pipe.q.rain); duduk.ukur(); ui.tier(t); }
  stage.append(renderer.domElement); applyTier();

  /* ---------- muat ---------- */
  Promise.all([muatModel(BASE + 'teras/flora.glb', manager), muatModel(BASE + 'teras/props.glb', manager), muatModel(BASE + 'teras/ranting.glb', manager, true), document.fonts.load('500 60px "Instrument Sans Variable"').catch(() => {}), ...pending]).then(async ([flora, props, ranting]) => {
    if (dead) return;
    const plants = createPlants(flora, props); scene.add(plants, createRanting(ranting));
    lap = createLap({ wol, wolN }, props, touch); scene.add(lap.group); scene.updateMatrixWorld(true);
    tv.bind(lap.uniforms); tv.mount(lap.rig); duduk.bingkai();
    lap.rig.anchor.getWorldPosition(U.uLayarPos.value); lap.rig.anchor.getWorldDirection(U.uLayarNor.value);
    await renderer.compileAsync(scene, camera).catch(() => {}); if (dead) return;
    shown = true; app.ready();
  }).catch((err) => { if (dead) return; console.error(err); shown = true; app.ready(); ui.message('Sebagian teras gagal dimuat. Muat ulang halaman untuk mencoba lagi.'); });

  /* ---------- putaran frame ---------- */
  let last = performance.now(), lastTick = 0, t = 0, fade = 0, bulbK = settings.bulbs ? 1 : 0; const stats = { ms: 16 }, meter = { uncap: false }, expo = { v: 1 };
  U.uHujan.value = settings.pour; G.uRain.value = 0; let jamTuju: number | null = null; settings.jam = clamp(settings.jam, JAM_MIN, JAM_MAX);
  function frame(now: number) {
    if (dead) return; requestAnimationFrame(frame); if (document.hidden) return;
    if (now - lastTick < (1000 / FPS) * 0.75 && !meter.uncap) return; lastTick = now;
    const raw = (now - last) / 1000; last = now; const dt = Math.min(raw, 0.11); t += dt; G.uTime.value = t;
    U.uHujan.value = damp(U.uHujan.value, settings.pour, 0.9, dt);
    if (jamTuju !== null) { // pindah waktu dengan mulus, bukan melompat
      const d = jamTuju - settings.jam; settings.jam += Math.sign(d) * Math.min(Math.abs(d), dt * Math.max(0.12, Math.abs(d) * 1.4)); if (Math.abs(d) < 0.003) { settings.jam = jamTuju; jamTuju = null; saveSoon(); }
    } else if (settings.flow && app.entered) settings.jam = Math.min(JAM_MAX, settings.jam + raw / 3600);
    terapkanJam(settings.jam, U.uHujan.value);
    // Angin datang bergelombang.
    const g = Math.max(0, Math.sin(t * 0.29) * 0.5 + Math.sin(t * 0.17 + 2) * 0.4 + Math.sin(t * 0.71 + 1) * 0.22) + U.uHujan.value * 0.12;
    G.uGust.value = damp(G.uGust.value, settings.wind * (0.2 + g), 1.4, dt);
    bulbK = damp(bulbK, settings.bulbs ? 1 : 0, 3, dt);
    if (lap) { lap.osd(settings.jam); terrace.setLamps(bulbK); }
    storm.update(dt, settings.thunder && app.entered, U.uHujan.value);
    const dekat = duduk.gerak(dt, t); if (lap) lap.uniforms.uWatch.value = dekat;
    if (shown && lap) {
      stage.classList.toggle('watching', app.watching && tv.loaded && duduk.dekat > 0.9); tv.setInteractive(app.watching && duduk.dekat > 0.9); tv.update(camera, dt, t);
      const u = lap.uniforms, v = u.uVideo.value * tv.glow, idle = (1 - u.uVideo.value) * tv.glow, c = tv.light.color, k = lap.rig.w * lap.rig.h * 2.6;
      U.uLayarWarna.value.setRGB(c.r * v + 0.34 * idle, c.g * v + 0.2 * idle, c.b * v + 0.14 * idle).multiplyScalar(k); pipe.glow.copy(c).multiplyScalar(v * 1.1);
      fade = damp(fade, 1, 1.0, dt); pipe.final.uniforms.uFade.value = smooth(0, 1, fade);
      pipe.render(renderer, scene, back.pra, camera, true, expo.v * waktu.exp);
    }
    ui.tick(dt); amb.update(G.uGust.value, waktu.malam * 0.5, tv.glow, tv.playing ? 1 : 0, U.uHujan.value);
    stats.ms = lerp(stats.ms, raw * 1000, 0.05); if (shown) tiers.tick(raw, dt, FPS);
  }
  requestAnimationFrame(frame);

  return {
    dev: { G, U, settings, tv, pipe, renderer, scene, camera, storm, stats, meter, expo, setWatching: app.watch, get lap() { return lap; } },
    set(k) { if (k === 'quality') applyTier(); if (k === 'jam') jamTuju = null; },
    hour(h) { jamTuju = h; },
    dispose() {
      dead = true; off.abort(); duduk.lepas(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove(); scene.clear();
      for (const u of [U.uHutan, U.uLangit, U.uPantul, U.uLatar]) u.value = null;
    },
  };
}
