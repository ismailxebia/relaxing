import * as THREE from 'three';
import { G, clamp, damp, lerp, smooth } from '../../core/globals';
import { Fsq } from '../../render/fsq';
import { createTiers } from '../../render/tiers';
import { measure, onView, touch, view as vp } from '../../ui/viewport';
import type { App, World } from '../world';
import { U } from './light';
import { QUALITY, Renderer } from './renderer';
import { createTerrace } from './terrace';
import { createBackdrop } from './backdrop';
import { createPlants, muatModel } from './plants';
import { createLap } from './lap';
import { createRain } from './rain';
import { createStorm } from './storm';
import { createRanting } from './ranting';
import { createTrees } from './pohon';
import { JAM_MAX, JAM_MIN, terapkanJam, waktu } from './waktu';

const FPS = 60, BASE = import.meta.env.BASE_URL;

/** Map 2: teras rumah saat hujan, dilihat dari kursi dengan laptop di pangkuan. */
export function createTeras(app: App): World {
  const { stage, settings, tv, ui, amb, saveSoon, reduced, dbg } = app;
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
  const V3 = () => new THREE.Vector3(), pose = { hero: { p: V3(), t: V3(), fov: 56 }, watch: { p: V3(), t: V3(), fov: 42 }, cine: { p: V3(), t: V3() } };
  let W = 1, H = 1;
  function framePoses() {
    const asp = W / H, port = smooth(1.2, 0.6, asp);
    pose.hero.p.set(lerp(0.01, 0.03, port), lerp(1.21, 1.25, port), lerp(0.44, 0.52, port)); pose.hero.fov = lerp(61, 69, port);
    const pitch = lerp(-0.195, -0.21, port), yaw = lerp(0.035, -0.02, port); pose.hero.t.copy(pose.hero.p).add(new THREE.Vector3(Math.sin(yaw), Math.tan(pitch), -1));
    if (!lap) return;
    const r = lap.rig, c = r.anchor.getWorldPosition(V3()), n = r.anchor.getWorldDirection(V3()), tan = Math.tan(THREE.MathUtils.degToRad(pose.watch.fov / 2));
    // Pandangan sedikit lebih datar dari arah layar, supaya hujan di belakang laptop tetap terlihat.
    const dir = new THREE.Vector3(0, Math.sin(0.2), Math.cos(0.2)), d = Math.max(r.h / 0.6 / (2 * tan), r.w / (asp < 1 ? 0.96 : 0.8) / (2 * tan * asp));
    pose.watch.p.copy(c).addScaledVector(dir, d); pose.watch.t.copy(c); const up = 2 * d * tan * (vp.port ? -0.05 : 0.045); pose.watch.p.y += up; pose.watch.t.y += up;
    pose.cine.t.copy(c); pose.cine.p.copy(c).addScaledVector(n, Math.max(r.h / 0.985 / (2 * tan), r.w / 0.985 / (2 * tan * asp)));
  }
  function resize() {
    measure(); W = vp.w; H = vp.h; const q = pipe.q, dpr = Math.min(devicePixelRatio || 1, q.dpr, Math.sqrt((q.maxPx * tiers.pxK) / (W * H)));
    renderer.setPixelRatio(dpr); renderer.setSize(W, H); tv.css.setSize(W, H); camera.aspect = W / H;
    pipe.resize(Math.max(2, Math.floor(W * dpr)), Math.max(2, Math.floor(H * dpr))); framePoses();
  }
  function applyTier() { const t = tiers.tier(); pipe.q = QUALITY[t]; rain.setDensity(pipe.q.rain); resize(); ui.tier(t); }
  const refit = () => { if (lap) tv.mount(lap.rig); resize(); ui.sync(); };
  stage.append(renderer.domElement); applyTier();
  addEventListener('resize', refit, on); const unview = onView(() => { measure(); if (vp.w !== W || vp.h !== H) refit(); });

  const ptr = { x: 0, y: 0 }, view = { x: 0, y: 0 }, look = { yaw: 0, pitch: 0, ty: 0, tp: 0 }, drag = { on: false, moved: 0, x: 0, y: 0 };
  let watchK = 0, introK = 1, deckK = 0, cineK = 0, zoom = 0, zoomT = 0;
  const cp = V3(), ct = V3(), wp = V3(), wt = V3(), dir = V3(), right = V3();
  function updateCamera(dt: number, t: number) {
    const q = (k: number) => (reduced ? 30 : k);
    watchK = damp(watchK, app.watching ? 1 : 0, q(2.6), dt); introK = damp(introK, app.entered ? 0 : 1, q(1.3), dt); zoom = damp(zoom, zoomT, 5, dt);
    look.yaw = damp(look.yaw, look.ty, 6, dt); look.pitch = damp(look.pitch, look.tp, 6, dt);
    if (!drag.on) { const k = app.watching ? 4 : 0.1; look.ty = damp(look.ty, 0, k, dt); look.tp = damp(look.tp, 0, k, dt); }
    view.x = damp(view.x, reduced ? 0 : ptr.x, 2.4, dt); view.y = damp(view.y, reduced ? 0 : ptr.y, 2.4, dt);
    deckK = damp(deckK, ui.deckOpen() && !vp.port ? 1 : 0, q(4), dt);
    cineK = damp(cineK, touch && (vp.land || (vp.full && vp.turned)) && !ui.deckOpen() ? 1 : 0, q(4), dt);
    const e = watchK * watchK * (3 - 2 * watchK);
    cp.copy(pose.hero.p); ct.copy(pose.hero.t); dir.subVectors(ct, cp).normalize(); cp.addScaledVector(dir, zoom * 0.16 + introK * 0.05); cp.y += introK * 0.05; ct.copy(cp).add(dir); ct.y += introK * 0.09;
    cp.lerp(wp.lerpVectors(pose.watch.p, pose.cine.p, cineK), e); ct.lerp(wt.lerpVectors(pose.watch.t, pose.cine.t, cineK), e);
    dir.subVectors(ct, cp); const L = lerp(1, dir.length(), e); dir.normalize(); right.crossVectors(dir, camera.up).normalize();
    // Napas pelan orang yang duduk: naik turun beberapa milimeter.
    const par = lerp(0.05, lerp(0.008, 0.0015, cineK), e), br = reduced ? 0 : lerp(0.0035, 0.0006, e);
    cp.addScaledVector(right, view.x * par + Math.sin(t * 0.31) * br); cp.y += -view.y * par * 0.5 + Math.sin(t * 1.15) * br * 0.7;
    if (deckK > 0.001) {
      const px = Math.min(424, W * 0.5), wide = 2 * L * Math.tan(THREE.MathUtils.degToRad(pose.watch.fov / 2)) * (W / H);
      cp.addScaledVector(dir, -L * 0.24 * deckK * e); cp.addScaledVector(right, -(px / 2 / W) * wide * 1.24 * deckK * e);
    }
    camera.position.copy(cp); dir.applyAxisAngle(camera.up, -look.yaw - view.x * 0.03 * (1 - e)); dir.applyAxisAngle(right, -look.pitch - view.y * 0.02 * (1 - e));
    camera.lookAt(ct.copy(cp).add(dir)); camera.fov = lerp(pose.hero.fov, pose.watch.fov, e);
    if (dbg.has('cam')) { const c = dbg.get('cam')!.split(',').map(Number); camera.position.set(c[0], c[1], c[2]); camera.lookAt(c[3], c[4], c[5]); camera.fov = c[6] ?? 45; }
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    if (lap) lap.uniforms.uWatch.value = e;
  }

  /* ---------- sentuhan dan klik ---------- */
  const ray = new THREE.Raycaster(), nd = new THREE.Vector2(), cv = renderer.domElement;
  const onLap = (e: PointerEvent) => { if (!lap) return false; nd.set((e.clientX / W) * 2 - 1, 1 - (e.clientY / H) * 2); ray.setFromCamera(nd, camera); return ray.intersectObject(lap.root, true).length > 0; };
  addEventListener('pointermove', (e) => { ptr.x = (e.clientX / W) * 2 - 1; ptr.y = (e.clientY / H) * 2 - 1; }, on);
  cv.addEventListener('pointerdown', (e) => { drag.on = true; drag.moved = 0; drag.x = e.clientX; drag.y = e.clientY; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => {
    if (drag.on) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
      look.ty = clamp(look.ty - (dx / H) * 0.9, -0.36, 0.46); look.tp = clamp(look.tp - (dy / H) * 0.7, -0.3, 0.3); if (drag.moved > 6) { ui.tip('', 0, 0); cv.style.cursor = 'grabbing'; } return;
    }
    if (!app.entered || touch || app.watching) return;
    const h = onLap(e); cv.style.cursor = h ? 'pointer' : 'grab'; ui.tip(h ? (tv.loaded ? 'Nonton dari dekat' : 'Pilih video') : '', e.clientX, e.clientY);
  });
  cv.addEventListener('pointerleave', () => ui.tip('', 0, 0));
  cv.addEventListener('pointercancel', () => { drag.on = false; });
  cv.addEventListener('pointerup', (e) => {
    const click = drag.moved < (touch ? 12 : 6); drag.on = false; if (!app.entered || !click) return; if (touch && ui.closePanels()) return;
    ui.tip('', 0, 0); if (onLap(e)) { if (!tv.on) tv.setPower(true); app.watch(true); } else ui.closePanels();
  });
  tv.css.domElement.addEventListener('click', (e) => { if (touch) { ui.closePanels(); return; } if (app.watching && !(e.target as HTMLElement).closest('.tv')) app.watch(false); }, on);
  cv.addEventListener('wheel', (e) => { zoomT = clamp(zoomT - e.deltaY * 0.0012, -0.6, 1); }, { passive: true });

  /* ---------- muat ---------- */
  Promise.all([muatModel(BASE + 'teras/flora.glb', manager), muatModel(BASE + 'teras/props.glb', manager), muatModel(BASE + 'teras/ranting.glb', manager, true), document.fonts.load('500 60px "Instrument Sans Variable"').catch(() => {}), ...pending]).then(async ([flora, props, ranting]) => {
    if (dead) return;
    const plants = createPlants(flora, props); scene.add(plants, createRanting(ranting));
    lap = createLap({ wol, wolN }, props, touch); scene.add(lap.group); scene.updateMatrixWorld(true);
    tv.bind(lap.uniforms); tv.mount(lap.rig); framePoses();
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
    updateCamera(dt, t);
    if (shown && lap) {
      stage.classList.toggle('watching', app.watching && tv.loaded && watchK > 0.9); tv.setInteractive(app.watching && watchK > 0.9); tv.update(camera, dt, t);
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
      dead = true; off.abort(); unview(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove(); scene.clear();
      for (const u of [U.uHutan, U.uLangit, U.uPantul, U.uLatar]) u.value = null;
    },
  };
}
