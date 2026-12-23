import * as THREE from 'three';
import { G } from '../../core/globals';
import type { Fsq } from '../../render/fsq';
import { Post, rt } from '../../render/post';
import { PANTUL, T, U } from './cahaya';
import { sinarMat } from './sinar';

export interface Quality { dpr: number; maxPx: number; samples: number; mirror: number; sinar: number; bloom: number }
export const QUALITY: Record<'hemat' | 'sedang' | 'tinggi', Quality> = {
  hemat: { dpr: 1.4, maxPx: 1.7e6, samples: 2, mirror: 0.25, sinar: 0.25, bloom: 5 },
  sedang: { dpr: 1.75, maxPx: 3.4e6, samples: 4, mirror: 0.33, sinar: 0.28, bloom: 6 },
  tinggi: { dpr: 2, maxPx: 5.2e6, samples: 4, mirror: 0.45, sinar: 0.33, bloom: 7 },
};

/** Urutan: cermin danau -> berkas cahaya (gambar kecil) -> tenda dan pemandangan (HDR, MSAA) -> bloom, warna, butir film. Saat pintu tertutup dua langkah pertama dilewati. */
export class Renderer {
  private main = rt({ samples: 4, depthBuffer: true }); private mirror = rt({ depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private s0 = rt(); private s1 = rt(); private post: Post; private cam = new THREE.PerspectiveCamera(); private sinar: ReturnType<typeof sinarMat>; private bersih = true;
  readonly glow = new THREE.Color(); q: Quality = QUALITY.sedang;
  get final() { return this.post.final; }
  constructor(private fsq: Fsq) {
    this.post = new Post(fsq, this.glow); this.sinar = sinarMat(fsq); U.uPantul.value = this.mirror.texture; U.uSinar.value = this.s1.texture; this.cam.layers.set(PANTUL);
    this.post.grain = 0.010; this.final.uniforms.uSoft.value = 0.12; this.final.uniforms.uVig.value = 0.42;
  }
  resize(w: number, h: number) {
    G.uRes.value.set(w, h); if (this.main.samples !== this.q.samples) { this.main.samples = this.q.samples; this.main.dispose(); }
    this.main.setSize(w, h); this.post.resize(w, h); const k = (v: number, f: number) => Math.max(2, Math.round(v * f)); this.mirror.setSize(k(w, this.q.mirror), k(h, this.q.mirror)); this.s0.setSize(k(w, this.q.sinar), k(h, this.q.sinar)); this.s1.setSize(this.s0.width, this.s0.height);
  }
  /** Kamera dicerminkan pada muka danau. */
  private reflect(cam: THREE.PerspectiveCamera) {
    const c = this.cam, p = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), d = new THREE.Vector3(), u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion); cam.getWorldDirection(d);
    c.position.set(p.x, 2 * T.air - p.y, p.z); c.up.set(-u.x, u.y, -u.z); c.lookAt(p.x + d.x, 2 * T.air - p.y - d.y, p.z + d.z); c.fov = cam.fov; c.aspect = cam.aspect; c.near = cam.near; c.far = cam.far; c.updateProjectionMatrix(); c.updateMatrixWorld(); U.uPantulVP.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
  }
  /** luar = pemandangan terlihat; sinar = ada cahaya yang masuk lewat pintu. */
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, luar: boolean, exposure: number) {
    if (luar) {
      this.reflect(cam); r.setRenderTarget(this.mirror); r.setClearColor(0, 1); r.clear(); r.render(scene, this.cam);
      const a = this.sinar.ray, b = this.sinar.lembut; a.uniforms.uInv.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); a.uniforms.uMata.value.setFromMatrixPosition(cam.matrixWorld); this.fsq.render(r, a, this.s0);
      b.uniforms.tMap.value = this.s0.texture; b.uniforms.uPx.value.set(1 / this.s0.width, 1 / this.s0.height); this.fsq.render(r, b, this.s1); this.bersih = false;
    } else if (!this.bersih) { r.setRenderTarget(this.s1); r.setClearColor(0, 1); r.clear(); this.bersih = true; }
    r.setRenderTarget(this.main); r.setClearColor(0, 1); r.clear(); r.render(scene, cam); this.post.render(r, this.main, this.q.bloom, exposure);
  }
}
