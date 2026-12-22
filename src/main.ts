import * as THREE from 'three';
import { G, clamp, damp, lerp, smooth } from './core/globals';
import { applyHour, applyWeather, dayState, HOUR_MAX, HOUR_MIN } from './core/daytime';
import { LAYER } from './core/layout';
import { Fsq } from './render/fsq';
import { KeyLight } from './render/keylight';
import { Pipeline, QUALITY } from './render/pipeline';
import { createOutside } from './world/outside';
import { createRoom } from './world/room';
import { createComputer } from './world/computer';
import { createDust, createProps } from './world/props';
import { createGlass } from './world/glass';
import { canvasTex } from './world/geo';
import { pending } from './world/textures';
import { Tv } from './media/tv';
import { Ambience } from './media/ambience';
import { createUI, type Settings } from './ui/ui';
import { measure, onView, touch, view as vp, viewWatching } from './ui/viewport';

const stage = document.getElementById('stage')!;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const dbg = import.meta.env.DEV ? new URLSearchParams(location.search) : new URLSearchParams();

/* ---------- setelan ---------- */
const settings: Settings = {
  monitor: 'crt', lamp: false, fairy: false, blind: 0.86, wind: 0.5, ambience: 0.55,
  quality: 'auto', flow: true, hour: 17.4, rain: 0, lift: false,
};
try {
  const s = JSON.parse(localStorage.getItem('cozywatch.room') ?? 'null');
  if (s && typeof s === 'object') for (const k of Object.keys(settings) as (keyof Settings)[]) if (typeof s[k] === typeof settings[k]) (settings as unknown as Record<string, unknown>)[k] = s[k];
  // Versi lama menyimpan hasil penurunan otomatis sebagai pilihan tetap.
  if (s?.qualityAuto === true || !(settings.quality in QUALITY)) settings.quality = 'auto';
  settings.rain = clamp(settings.rain);
  if (settings.monitor !== 'wide') settings.monitor = 'crt';
  settings.hour = clamp(settings.hour, HOUR_MIN, HOUR_MAX);
} catch { /* pakai bawaan */ }
if (dbg.has('h')) settings.hour = +dbg.get('h')!;
if (dbg.has('rain')) { settings.rain = +dbg.get('rain')!; settings.lift = settings.rain > 0; }
if (dbg.has('ql')) settings.quality = dbg.get('ql') as Settings['quality'];
if (dbg.has('m')) settings.monitor = dbg.get('m') as Settings['monitor'];
const saveSoon = (() => { let t = 0; return () => { clearTimeout(t); t = window.setTimeout(() => { try { localStorage.setItem('cozywatch.room', JSON.stringify(settings)); } catch { /* abaikan */ } }, 400); }; })();

/* ---------- renderer ---------- */
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: settings.quality === 'hemat' ? 'low-power' : 'default' });
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.autoClear = false;

const scene = new THREE.Scene();
scene.environmentIntensity = 2.6;
const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 60);
for (const l of [LAYER.opaque, LAYER.veil, LAYER.cloth, LAYER.backdrop]) camera.layers.enable(l); // LAYER.outside dirender terpisah oleh pipeline

const fsq = new Fsq();
const key = new KeyLight(fsq);
const pipe = new Pipeline(fsq);
scene.add(pipe.backdrop);

/* ---------- tingkat kualitas ---------- */
type Tier = keyof typeof QUALITY;
const TIERS: Tier[] = ['hemat', 'sedang', 'tinggi'];
/** Tebakan awal dari nama GPU; setelah itu disesuaikan dari frame rate yang benar-benar tercapai. */
const guess: Tier = (() => {
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  const n = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  if (touch || /Mali|Adreno|PowerVR|SwiftShader|llvmpipe|Intel|UHD|Iris/i.test(n)) return 'hemat';
  // Sengaja tidak pernah menebak 'tinggi': bedanya halus, tapi panasnya terasa. Mode itu dipilih sendiri lewat panel.
  return 'sedang';
})();
let autoTier: Tier = guess, onBattery = false;
/** Di mode hemat, resolusi masih bisa turun sendiri sampai separuh kalau perangkatnya tetap keteteran. */
let pxK = 1;
const tier = (): Tier => {
  if (settings.quality !== 'auto') return settings.quality;
  return onBattery ? TIERS[Math.max(0, TIERS.indexOf(autoTier) - 1)] : autoTier;
};
pipe.q = QUALITY[tier()];

/* ---------- dunia ---------- */
const outside = createOutside();
const glass = createGlass();
const room = createRoom();
const pc = createComputer(room.wood);
const dust = createDust(touch ? 450 : 900);
scene.add(outside.group, room.group, pc.group, dust);
const goboHide = [outside.backdrop, outside.rain.group];

/* ---------- tulisan di layar idle ---------- */
document.fonts.load('60px VT323').catch(() => {}).finally(() => {
  pc.uniforms.uOsd.value = canvasTex(1024, 768, (c) => {
    c.clearRect(0, 0, 1024, 768); c.font = '58px VT323, monospace'; c.textBaseline = 'top';
    c.shadowColor = 'rgba(255,190,120,.9)'; c.shadowBlur = 14; c.fillStyle = '#ffe9c4';
    c.fillText('SIAP', 78, 66); c.textAlign = 'right'; c.fillText('CH 03', 946, 66);
    c.textAlign = 'center'; c.fillText(touch ? 'SENTUH UNTUK NONTON' : 'KLIK UNTUK NONTON', 512, 640);
  });
});

/* ---------- TV + UI ---------- */
const amb = new Ambience(); amb.volume = settings.ambience;
let ui: ReturnType<typeof createUI>;
const tv = new Tv(pc.uniforms, { change: () => ui?.syncTv(), message: (t) => ui?.message(t) });
stage.append(tv.css.domElement, renderer.domElement);

let wasRain = settings.rain > 0.02, seat = false;
let watching = false, entered = false, lampK = 0, fairyK = 0, hourTarget: number | null = null;
const setWatching = (v: boolean) => {
  watching = v; stage.classList.toggle('watching', v && tv.loaded); ui.setWatching(v); viewWatching(v);
  if (v && !tv.loaded) ui.openDeck();
};
const applyMonitor = () => { tv.mount(pc.setMonitor(settings.monitor)); pc.uniforms.uScan.value = settings.monitor === 'crt' ? 200 : 400; key.dirty = true; renderer.shadowMap.needsUpdate = true; probe.request(2); };

ui = createUI(document.getElementById('ui')!, tv, settings, {
  enter() { entered = true; amb.start(); },
  watch: (v) => setWatching(v),
  set(k, v) {
    settings[k] = v;
    if (k === 'monitor') applyMonitor();
    if (k === 'ambience') amb.volume = v as number;
    if (k === 'hour') hourTarget = null;
    if (k === 'quality') applyTier();
    // Hujan mulai: kisi diangkat supaya air di kaca kelihatan; reda: kisi turun lagi.
    if (k === 'rain' && (v as number > 0.02) !== wasRain) { wasRain = v as number > 0.02; settings.lift = wasRain; ui.sync(); }
    saveSoon(); if (k !== 'wind' && k !== 'blind' && k !== 'ambience' && k !== 'hour' && k !== 'rain') ui.sync();
  },
  hour(h) { hourTarget = h; },
  seat() { seat = !seat; ui.setSeat(seat); ui.closePanels(); },
});

/* ---------- probe ruangan: cahaya pantul yang ikut berubah bersama matahari ---------- */
const probe = (() => {
  const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cam = new THREE.CubeCamera(0.05, 60, rt);
  cam.position.copy(G.uProbePos.value); cam.layers.set(LAYER.opaque); cam.layers.enable(LAYER.outside); cam.layers.enable(LAYER.cloth);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let env: THREE.WebGLRenderTarget | null = null, left = 3, last = 0;
  const lastDir = new THREE.Vector3(), lastCol = new THREE.Color(); let lastMisc = '';
  /** Sisi kubus yang sedang digambar; satu sisi per frame supaya perubahan cahaya tidak membuat gambar tersendat. */
  let face = -1;
  const draw = (f: () => void) => {
    const g = pc.active.glass, on = G.uSSGIOn.value;
    g.visible = false; outside.rain.group.visible = false; G.uSSGIOn.value = 0;
    f();
    g.visible = true; outside.rain.group.visible = true; G.uSSGIOn.value = on;
  };
  const side = (i: number, mips: boolean) => draw(() => {
    cam.updateMatrixWorld(); rt.texture.generateMipmaps = mips;
    renderer.setRenderTarget(rt, i); renderer.clear(); renderer.render(scene, cam.children[i] as THREE.PerspectiveCamera); renderer.setRenderTarget(null);
    rt.texture.generateMipmaps = true;
  });
  const apply = () => { env = pmrem.fromCubemap(rt.texture, env as never); scene.environment = env.texture; G.uProbe.value = rt.texture; };
  return {
    request(n: number) { left = Math.max(left, n); },
    tick(now: number) {
      if (face >= 0) { if (face < 6) side(face, face === 5); else { apply(); last = now; } face = face < 6 ? face + 1 : -1; return; }
      const misc = `${lampK.toFixed(1)}${fairyK.toFixed(1)}${G.uBlind.value.x.toFixed(2)}${G.uBlind.value.y.toFixed(1)}${G.uRain.value.toFixed(1)}`;
      if (lastDir.angleTo(G.uSunDir.value) > 0.006 || Math.abs(lastCol.r - G.uSunColor.value.r) > 0.35 || misc !== lastMisc) left = Math.max(left, 2);
      if (!left) {
        // Sisi jendela digambar terus, supaya daun, tirai, dan hujan di pantulan layar ikut bergerak.
        if (pipe.q.liveProbe && shown) side(1, true);
        return;
      }
      if (shown && now - last < 0.1) return;
      left--; lastDir.copy(G.uSunDir.value); lastCol.copy(G.uSunColor.value); lastMisc = misc;
      if (shown) { face = 0; return; }
      last = now;
      draw(() => { renderer.autoClear = true; cam.update(renderer, scene); renderer.autoClear = false; });
      apply();
    },
  };
})();
// Tekstur kosong sampai probe pertama selesai, supaya sampler selalu valid.
G.uProbe.value = new THREE.WebGLCubeRenderTarget(4).texture;

/* ---------- kamera ---------- */
const pose = { hero: { p: new THREE.Vector3(), t: new THREE.Vector3(), fov: 40 }, watch: { p: new THREE.Vector3(), t: new THREE.Vector3(), fov: 34 },
  /** Layar penuh di HP: gambar video memenuhi layar, bingkai monitor hanya mengintip di tepinya. */
  cine: { p: new THREE.Vector3(), t: new THREE.Vector3() } };
let W = 1, H = 1;
const winPose = { p: new THREE.Vector3(), t: new THREE.Vector3(), fov: 50 };
function framePoses() {
  const asp = W / H, port = smooth(1.25, 0.65, asp);
  pose.hero.p.set(lerp(1.98, 1.96, port), lerp(1.27, 1.36, port), lerp(1.86, 2.2, port));
  pose.hero.t.set(lerp(0.84, 0.8, port), lerp(1.07, 1.1, port), 0.25);
  pose.hero.fov = lerp(41, 54, port);
  // Duduk di dekat jendela: kaca basah memenuhi pandangan, monitor tetap terlihat di tepi kanan.
  winPose.p.set(lerp(1.22, 1.3, port), 1.3, lerp(1.56, 1.5, port)); winPose.t.set(0, lerp(1.3, 1.34, port), lerp(0.98, 1.16, port)); winPose.fov = lerp(50, 58, port);
  const r = pc.active, c = new THREE.Vector3(), n = new THREE.Vector3();
  r.anchor.getWorldPosition(c); r.anchor.getWorldDirection(n);
  const fov = 34, tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const fillH = r.kind === 'crt' ? 0.66 : 0.66, fillW = asp < 1 ? 0.97 : 0.8;
  const d = Math.max(r.h / fillH / (2 * tan), r.w / fillW / (2 * tan * asp));
  pose.watch.p.copy(c).addScaledVector(n, d).add(new THREE.Vector3(0.012, 0.01, 0));
  pose.watch.t.copy(c).add(new THREE.Vector3(0, -r.h * 0.035, 0)); pose.watch.fov = fov;
  // HP berdiri: layar dinaikkan sedikit supaya bar di bawah tidak menutupinya.
  if (vp.port) { const up = 2 * d * tan * 0.07; pose.watch.p.y -= up; pose.watch.t.y -= up; }
  const vh = Math.min(r.h, r.w * (tv.fill && r.kind === 'crt' ? 1 : 9 / 16));
  pose.cine.t.copy(c); pose.cine.p.copy(c).addScaledVector(n, Math.max(vh / 0.985 / (2 * tan), r.w / 0.985 / (2 * tan * asp)));
}
function resize() {
  measure(); W = vp.w; H = vp.h;
  const dpr = Math.min(devicePixelRatio || 1, pipe.q.dpr, Math.sqrt((pipe.q.maxPx * pxK) / (W * H)));
  renderer.setPixelRatio(dpr); renderer.setSize(W, H); tv.css.setSize(W, H);
  camera.aspect = W / H;
  pipe.resize(Math.max(2, Math.floor(W * dpr)), Math.max(2, Math.floor(H * dpr)));
  (dust.material as THREE.ShaderMaterial).uniforms.uPx.value = (H * dpr) / (2 * Math.tan(THREE.MathUtils.degToRad(20)));
  framePoses();
}
function applyTier() {
  if (tier() !== 'hemat') pxK = 1;
  pipe.q = QUALITY[tier()]; key.setQuality(pipe.q.gobo); outside.setDetail(pipe.q.leaves); glass.setSize(pipe.q.glass);
  resize(); ui.tier(tier());
}
applyMonitor();
const refit = () => { tv.mount(pc.active); resize(); ui.sync(); };
addEventListener('resize', refit); onView(() => { measure(); if (vp.w !== W || vp.h !== H) refit(); });
applyTier();
(navigator as unknown as { getBattery?: () => Promise<{ charging: boolean; addEventListener(t: string, f: () => void): void }> }).getBattery?.().then((b) => {
  const f = () => { if (onBattery !== !b.charging) { onBattery = !b.charging; if (settings.quality === 'auto') applyTier(); } };
  b.addEventListener('chargingchange', f); f();
}).catch(() => {});

const ptr = { x: 0, y: 0 }, view = { x: 0, y: 0 }, look = { yaw: 0, pitch: 0, ty: 0, tp: 0 };
let watchK = 0, introK = 1, deckK = 0, seatK = 0, cineK = 0, zoom = 0, zoomT = 0;
const wp = new THREE.Vector3(), wt = new THREE.Vector3();
const cp = new THREE.Vector3(), ct = new THREE.Vector3(), dir = new THREE.Vector3(), right = new THREE.Vector3();
function updateCamera(dt: number, t: number) {
  const k = reduced ? 30 : 2.6;
  watchK = damp(watchK, watching ? 1 : 0, k, dt); seatK = damp(seatK, seat ? 1 : 0, reduced ? 30 : 1.9, dt); introK = damp(introK, entered ? 0 : 1, reduced ? 30 : 1.5, dt); zoom = damp(zoom, zoomT, 5, dt);
  look.yaw = damp(look.yaw, look.ty, 6, dt); look.pitch = damp(look.pitch, look.tp, 6, dt);
  if (!drag.on) { look.ty = damp(look.ty, 0, watching ? 4 : 0.12, dt); look.tp = damp(look.tp, 0, watching ? 4 : 0.12, dt); }
  view.x = damp(view.x, reduced ? 0 : ptr.x, 2.4, dt); view.y = damp(view.y, reduced ? 0 : ptr.y, 2.4, dt);
  deckK = damp(deckK, ui.deckOpen() && !vp.port ? 1 : 0, reduced ? 30 : 4, dt);
  const e = watchK * watchK * (3 - 2 * watchK);
  cp.copy(pose.hero.p); ct.copy(pose.hero.t);
  dir.subVectors(ct, cp); cp.addScaledVector(dir, zoom * 0.5 - introK * 0.07);
  const sk = seatK * seatK * (3 - 2 * seatK); cp.lerp(winPose.p, sk); ct.lerp(winPose.t, sk);
  // HP miring selalu sedekat ini; HP berdiri lewat tombol layar penuh.
  cineK = damp(cineK, touch && (vp.land || (vp.full && vp.turned)) && !ui.deckOpen() ? 1 : 0, reduced ? 30 : 4, dt);
  cp.lerp(wp.lerpVectors(pose.watch.p, pose.cine.p, cineK), e); ct.lerp(wt.lerpVectors(pose.watch.t, pose.cine.t, cineK), e);
  dir.subVectors(ct, cp); const L = dir.length(); dir.normalize(); right.crossVectors(dir, camera.up).normalize();
  const par = lerp(0.075, lerp(0.012, 0.002, cineK), e), br = reduced ? 0 : lerp(0.0045, 0.0008, e);
  cp.addScaledVector(right, view.x * par + Math.sin(t * 0.37) * br); cp.y += -view.y * par * 0.6 + Math.sin(t * 0.52 + 1) * br;
  // Panel terbuka: geser kamera supaya layar pindah ke ruang kosong di sebelahnya.
  if (deckK > 0.001) {
    const px = Math.min(424, W * 0.5), wide = 2 * L * Math.tan(THREE.MathUtils.degToRad(pose.watch.fov / 2)) * (W / H);
    cp.addScaledVector(dir, -L * 0.24 * deckK * e); cp.addScaledVector(right, -(px / 2 / W) * wide * 1.24 * deckK * e);
  }
  camera.position.copy(cp);
  dir.applyAxisAngle(camera.up, -look.yaw); dir.applyAxisAngle(right, -look.pitch);
  camera.lookAt(ct.copy(cp).addScaledVector(dir, L));
  camera.fov = lerp(lerp(pose.hero.fov, winPose.fov, sk), pose.watch.fov, e); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  if (dbg.has('cam')) { const c = dbg.get('cam')!.split(',').map(Number); camera.position.set(c[0], c[1], c[2]); camera.lookAt(c[3], c[4], c[5]); camera.fov = c[6] ?? 45; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); }
  pc.uniforms.uWatch.value = e; pipe.watch = e; pipe.blurOut = lerp(lerp(0.0042, 0.0062, sk), 0.013, e);
}

/* ---------- interaksi benda ---------- */
let props: Awaited<ReturnType<typeof createProps>> | null = null;
const ray = new THREE.Raycaster(), nd = new THREE.Vector2(), drag = { on: false, moved: 0, x: 0, y: 0 };
ray.layers.enable(LAYER.veil);
type Hot = { root: THREE.Object3D; tip: () => string; act: () => void };
const hot = (): Hot[] => [
  { root: pc.active.power, tip: () => (tv.on ? 'Matikan monitor' : 'Nyalakan monitor'), act: () => tv.setPower(!tv.on) },
  { root: pc.active.root, tip: () => (tv.loaded ? 'Nonton dari dekat' : 'Pilih video'), act: () => { if (!tv.on) tv.setPower(true); setWatching(true); } },
  ...(props ? [
    { root: props.lamp, tip: () => (settings.lamp ? 'Matikan lampu' : 'Nyalakan lampu'), act: () => { settings.lamp = !settings.lamp; ui.sync(); saveSoon(); } },
    { root: props.boombox, tip: () => (settings.ambience > 0 ? 'Senyapkan suara kamar' : 'Bunyikan suara kamar'), act: () => { settings.ambience = settings.ambience > 0 ? 0 : 0.55; amb.volume = settings.ambience; ui.sync(); saveSoon(); } },
    { root: props.clock, tip: () => 'Majukan waktu', act: () => { const s = [16.4, 17.4, 18.15, 20.5]; hourTarget = s.find((h) => h > settings.hour + 0.1) ?? s[0]; } },
  ] : []),
  { root: room.slats, tip: () => (settings.lift ? 'Turunkan kisi jendela' : 'Angkat kisi jendela'), act: () => { settings.lift = !settings.lift; ui.sync(); saveSoon(); } },
];
const pick = (e: PointerEvent) => {
  nd.set((e.clientX / W) * 2 - 1, 1 - (e.clientY / H) * 2); ray.setFromCamera(nd, camera);
  let best: Hot | null = null, bd = Infinity;
  for (const h of hot()) { const i = ray.intersectObject(h.root, true)[0]; if (i && i.distance < bd - 0.002) { bd = i.distance; best = h; } }
  return best;
};
const cv = renderer.domElement;
cv.addEventListener('pointerdown', (e) => { drag.on = true; drag.moved = 0; drag.x = e.clientX; drag.y = e.clientY; cv.setPointerCapture(e.pointerId); });
addEventListener('pointermove', (e) => { ptr.x = (e.clientX / W) * 2 - 1; ptr.y = (e.clientY / H) * 2 - 1; });
cv.addEventListener('pointermove', (e) => {
  if (drag.on) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    look.ty = clamp(look.ty - (dx / H) * 0.9, -0.5, 0.42); look.tp = clamp(look.tp - (dy / H) * 0.7, -0.26, 0.24);
    if (drag.moved > 6) { ui.tip('', 0, 0); cv.style.cursor = 'grabbing'; }
    return;
  }
  if (!entered || touch || watching) return;
  const h = pick(e); cv.style.cursor = h ? 'pointer' : 'grab'; ui.tip(h ? h.tip() : '', e.clientX, e.clientY);
});
cv.addEventListener('pointerleave', () => ui.tip('', 0, 0));
cv.addEventListener('pointerup', (e) => {
  const click = drag.moved < (touch ? 12 : 6); drag.on = false; if (!entered || !click) return;
  if (touch && ui.closePanels()) return;
  ui.tip('', 0, 0); const h = pick(e);
  if (h) h.act(); else ui.closePanels();
});
// Saat menonton, kanvas tidak menangkap klik supaya iframe bisa diklik; klik di luar layar = mundur.
tv.css.domElement.addEventListener('click', (e) => {
  // Di HP sentuhan di luar layar terlalu sering tidak sengaja; keluar cukup lewat tombol atau gestur kembali.
  if (touch) { ui.closePanels(); return; }
  if (watching && !(e.target as HTMLElement).closest('.tv')) setWatching(false);
});
cv.addEventListener('wheel', (e) => { zoomT = clamp(zoomT - e.deltaY * 0.0012, -0.25, 1); }, { passive: true });

/* ---------- muat aset ---------- */
const manager = new THREE.LoadingManager();
manager.onProgress = (_u, a, b) => ui.progress(Math.min(0.97, a / Math.max(b, 60)));
let shown = false;
Promise.all([createProps(manager), Promise.all(pending)]).then(async ([p]) => {
  props = p; scene.add(p.group);
  p.setLamp(0); p.setFairy(0);
  key.dirty = true; renderer.shadowMap.needsUpdate = true; probe.request(4);
  await renderer.compileAsync(scene, camera).catch(() => {});
  if (settings.rain > 0.02) { G.uRain.value = settings.rain; G.uWet.value = Math.min(1, settings.rain * 1.5); glass.prewarm(renderer, 16, settings.rain); }
  shown = true; ui.ready();
}).catch((err) => { console.error(err); shown = true; ui.ready(); ui.message('Sebagian benda gagal dimuat. Muat ulang halaman untuk mencoba lagi.'); });

/* ---------- loop ---------- */
let wasDark = settings.lamp && settings.hour > 18.3;
let last = performance.now(), T = 0, windT = 0, fade = 0, slow = 0, calm = 0, drops = 0, frames = 0;
const stats = { ms: 16 };
/** Layar 120-144 Hz tetap digambar 60-72 kali per detik; toleransinya menjaga irama frame tetap rata. */
const FPS = 60;
/** Hanya untuk mengukur biaya frame saat pengembangan. */
const meter = { uncap: false };
let lastTick = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  if (document.hidden) return;
  if (now - lastTick < (1000 / FPS) * 0.75 && !meter.uncap) return;
  lastTick = now;
  const raw = (now - last) / 1000; last = now; const dt = Math.min(raw, 0.11); T += dt; frames++;
  G.uTime.value = T;

  // Waktu: digeser ke target dengan mulus, atau berjalan setara jam nyata.
  if (hourTarget !== null) {
    const d = hourTarget - settings.hour; settings.hour += Math.sign(d) * Math.min(Math.abs(d), dt * Math.max(0.12, Math.abs(d) * 1.4));
    if (Math.abs(d) < 0.003) { settings.hour = hourTarget; hourTarget = null; saveSoon(); }
  } else if (settings.flow && entered) settings.hour = Math.min(HOUR_MAX, settings.hour + raw / 3600);
  applyHour(settings.hour);
  G.uRain.value = damp(G.uRain.value, settings.rain, 0.9, dt); if (G.uRain.value < 0.002 && settings.rain === 0) G.uRain.value = 0;
  const wet = Math.min(1, G.uRain.value * 1.5); G.uWet.value = damp(G.uWet.value, wet, wet > G.uWet.value ? 0.45 : 0.09, dt); if (G.uWet.value < 0.004) G.uWet.value = 0;
  applyWeather(G.uRain.value);
  // Saat menonton jendela tidak terlihat, jadi airnya ikut berhenti dihitung.
  if (shown && pipe.windowSeen) glass.update(renderer, dt, G.uRain.value, G.uGust.value);

  // Angin datang bergelombang: hembusan acak halus di atas angin dasar.
  windT += dt;
  const g = G.uRain.value * 0.12 + Math.max(0, Math.sin(windT * 0.31) * 0.5 + Math.sin(windT * 0.17 + 2) * 0.4 + Math.sin(windT * 0.73 + 1) * 0.22);
  G.uGust.value = damp(G.uGust.value, settings.wind * (0.22 + g * 0.95), 1.6, dt);

  G.uBlind.value.y = damp(G.uBlind.value.y, settings.lift ? 0.2 : 1, 1.8, dt); if (Math.abs(G.uBlind.value.y - (settings.lift ? 0.2 : 1)) < 0.001) G.uBlind.value.y = settings.lift ? 0.2 : 1;
  G.uBlind.value.x = damp(G.uBlind.value.x, lerp(1.32, -0.12, settings.blind), 4, dt);
  room.updateBlinds();

  // Lampu meja menyala sendiri saat gelap dan padam saat kembali terang; tetap bisa diubah manual.
  const dark = dayState.night > 0.45;
  if (dark !== wasDark) { wasDark = dark; if (settings.lamp !== dark) { settings.lamp = dark; ui.sync(); } }
  const autoNight = smooth(0.35, 0.9, dayState.night);
  lampK = damp(lampK, settings.lamp ? 1 : 0, 7, dt); fairyK = damp(fairyK, settings.fairy ? 1 : Math.max(autoNight, G.uRain.value * 0.75), 3, dt);
  if (props) { props.setLamp(lampK * lerp(0.55, 1, dayState.night)); props.setFairy(fairyK); props.setClock(settings.hour); }

  updateCamera(dt, T);
  stage.classList.toggle('watching', watching && tv.loaded && watchK > 0.9);
  tv.setInteractive(watching && watchK > 0.9);
  tv.update(camera, dt, T);

  // Cahaya layar: warna video, atau warna senja dari layar idle.
  const v = pc.uniforms.uVideo.value * tv.glow, idle = (1 - pc.uniforms.uVideo.value) * tv.glow, c = tv.light.color, area = pc.active.w * pc.active.h;
  G.uScrColor.value.setRGB(c.r * v + 0.42 * idle, c.g * v + 0.2 * idle, c.b * v + 0.16 * idle).multiplyScalar(area * 13);
  pipe.screenGlow.copy(c).multiplyScalar(v * 1.15 / dayState.exposure);

  key.update(renderer, scene, outside.leaves, outside.leafMat, outside.goboMat, goboHide);
  probe.tick(T);
  fade = damp(fade, shown ? 1 : 0, 1.1, dt);
  pipe.final.uniforms.uFade.value = smooth(0, 1, fade);
  pipe.render(renderer, scene, camera);

  ui.tick(dt); amb.update(G.uGust.value, dayState.night, tv.glow, tv.playing ? 1 : 0, G.uRain.value);

  // Mode otomatis: turun satu tingkat bila target fps terus meleset, dan coba naik lagi setelah lama stabil.
  stats.ms = lerp(stats.ms, raw * 1000, 0.05);
  if ((settings.quality === 'auto' || tier() === 'hemat') && shown && frames > 120 && document.hasFocus()) {
    const late = raw * 1000 > (1000 / FPS) * 1.4 + 2;
    slow = clamp(slow + (late ? dt * 2 : -dt), 0, 10); calm = late ? Math.max(0, calm - 2) : calm + dt;
    const i = TIERS.indexOf(autoTier);
    if (slow > 5 && tier() === 'hemat') { if (pxK > 0.5) { pxK = Math.max(0.5, pxK * 0.8); resize(); } slow = 0; frames = 0; }
    else if (slow > 5 && i > 0) { autoTier = TIERS[i - 1]; slow = 0; calm = 0; frames = 0; drops++; applyTier(); }
    else if (calm > 90 && drops < 3 && autoTier !== guess) { autoTier = TIERS[i + 1]; calm = 0; frames = 0; applyTier(); }
  }
}
requestAnimationFrame(frame);

if (import.meta.env.DEV) Object.assign(window, { cozy: { G, glass, meter, settings, tv, pc, room, pipe, renderer, scene, camera, setWatching, stats, dayState, setHour: (h: number) => { settings.hour = h; hourTarget = null; }, get props() { return props; } } });
