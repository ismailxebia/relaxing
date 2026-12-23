import * as THREE from 'three';
import { clamp, damp, lerp, smooth } from '../core/globals';
import { measure, onView, touch, view as vp } from '../ui/viewport';
import type { ScreenRig } from '../world/computer';
import type { App } from './world';

/** Benda yang bisa diklik selain layar. Yang pertama kena sinar yang menang; layar selalu diperiksa lebih dulu. */
export interface Klik { kena(r: THREE.Raycaster): boolean; tip(): string; klik(): void }
export interface AturanDuduk {
  /** Layar yang ditonton dan benda yang mewakilinya untuk diklik; null selama masih dimuat. */
  layar(): { rig: ScreenRig; root: THREE.Object3D } | null;
  /** Mengisi pandangan saat duduk. port 0 = layar lebar, 1 = HP berdiri. */
  hero(pose: { p: THREE.Vector3; t: THREE.Vector3; fov: number }, port: number): void;
  /** Batas menengok: kiri, kanan, naik-turun, radian. */
  tengok: [number, number, number];
  /** Kemiringan pandangan saat menonton, radian; lebih kecil dari miringnya layar supaya latarnya tetap terlihat. */
  datar: number;
  klik?: Klik[];
  /** Ukuran bingkai berubah, sudah dalam piksel CSS. */
  ukuran(w: number, h: number): void;
}

/** Orang yang duduk diam menonton: kamera dengan napas pelan, menengok dengan geseran, mendekat saat menonton. */
export function createDuduk(app: App, cv: HTMLCanvasElement, camera: THREE.PerspectiveCamera, o: AturanDuduk, on: { signal: AbortSignal }) {
  const { ui, tv, reduced, dbg } = app, V3 = () => new THREE.Vector3();
  const pose = { hero: { p: V3(), t: V3(), fov: 56 }, watch: { p: V3(), t: V3(), fov: 42 }, cine: { p: V3(), t: V3() } };
  let W = 1, H = 1;
  function bingkai() {
    const asp = W / H; o.hero(pose.hero, smooth(1.2, 0.6, asp)); const l = o.layar(); if (!l) return;
    const r = l.rig, c = r.anchor.getWorldPosition(V3()), n = r.anchor.getWorldDirection(V3()), tan = Math.tan(THREE.MathUtils.degToRad(pose.watch.fov / 2)), datar = Math.hypot(n.x, n.z);
    const dir = new THREE.Vector3((n.x / datar) * Math.cos(o.datar), Math.sin(o.datar), (n.z / datar) * Math.cos(o.datar)), d = Math.max(r.h / 0.6 / (2 * tan), r.w / (asp < 1 ? 0.96 : 0.8) / (2 * tan * asp));
    pose.watch.p.copy(c).addScaledVector(dir, d); pose.watch.t.copy(c); const up = 2 * d * tan * (vp.port ? -0.05 : 0.045); pose.watch.p.y += up; pose.watch.t.y += up;
    pose.cine.t.copy(c); pose.cine.p.copy(c).addScaledVector(n, Math.max(r.h / 0.985 / (2 * tan), r.w / 0.985 / (2 * tan * asp)));
  }
  function ukur() { measure(); W = vp.w; H = vp.h; tv.css.setSize(W, H); camera.aspect = W / H; o.ukuran(W, H); bingkai(); }
  const refit = () => { const l = o.layar(); if (l) tv.mount(l.rig); ukur(); ui.sync(); };
  addEventListener('resize', refit, on); const lepas = onView(() => { measure(); if (vp.w !== W || vp.h !== H) refit(); });

  const ptr = { x: 0, y: 0 }, view = { x: 0, y: 0 }, look = { yaw: 0, pitch: 0, ty: 0, tp: 0 }, drag = { on: false, moved: 0, x: 0, y: 0 };
  let watchK = 0, introK = 1, deckK = 0, cineK = 0, zoom = 0, zoomT = 0;
  const cp = V3(), ct = V3(), wp = V3(), wt = V3(), dir = V3(), right = V3();
  function gerak(dt: number, t: number) {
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
    return e;
  }

  /* ---------- sentuhan dan klik ---------- */
  const ray = new THREE.Raycaster(), nd = new THREE.Vector2();
  const kena = (e: PointerEvent): Klik | null => {
    const l = o.layar(); if (!l) return null; nd.set((e.clientX / W) * 2 - 1, 1 - (e.clientY / H) * 2); ray.setFromCamera(nd, camera);
    if (ray.intersectObject(l.root, true).length > 0) return tablet;
    return o.klik?.find((k) => k.kena(ray)) ?? null;
  };
  const tablet: Klik = { kena: () => true, tip: () => (tv.loaded ? 'Nonton dari dekat' : 'Pilih video'), klik() { if (!tv.on) tv.setPower(true); app.watch(true); } };
  addEventListener('pointermove', (e) => { ptr.x = (e.clientX / W) * 2 - 1; ptr.y = (e.clientY / H) * 2 - 1; }, on);
  cv.addEventListener('pointerdown', (e) => { drag.on = true; drag.moved = 0; drag.x = e.clientX; drag.y = e.clientY; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => {
    if (drag.on) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y, [a, b, c] = o.tengok; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
      look.ty = clamp(look.ty - (dx / H) * 0.9, a, b); look.tp = clamp(look.tp - (dy / H) * 0.7, -c, c); if (drag.moved > 6) { ui.tip('', 0, 0); cv.style.cursor = 'grabbing'; } return;
    }
    if (!app.entered || touch || app.watching) return;
    const h = kena(e); cv.style.cursor = h ? 'pointer' : 'grab'; ui.tip(h ? h.tip() : '', e.clientX, e.clientY);
  });
  cv.addEventListener('pointerleave', () => ui.tip('', 0, 0));
  cv.addEventListener('pointercancel', () => { drag.on = false; });
  cv.addEventListener('pointerup', (e) => {
    const click = drag.moved < (touch ? 12 : 6); drag.on = false; if (!app.entered || !click) return; if (touch && ui.closePanels()) return;
    const h = kena(e); ui.tip('', 0, 0); if (h) h.klik(); else ui.closePanels();
  });
  tv.css.domElement.addEventListener('click', (e) => { if (touch) { ui.closePanels(); return; } if (app.watching && !(e.target as HTMLElement).closest('.tv')) app.watch(false); }, on);
  cv.addEventListener('wheel', (e) => { zoomT = clamp(zoomT - e.deltaY * 0.0012, -0.6, 1); }, { passive: true });

  return { ukur, bingkai, gerak, lepas, /** 0 = duduk, 1 = menonton dari dekat. */ get dekat() { return watchK; } };
}
