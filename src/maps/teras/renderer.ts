import * as THREE from 'three';
import { G } from '../../core/globals';
import type { Fsq } from '../../render/fsq';
import { Post, rt } from '../../render/post';
import { U } from './light';
import { PANTUL } from './terrace';

export interface Quality { dpr: number; maxPx: number; samples: number; mirror: number; bloom: number; rain: number }
export const QUALITY: Record<'hemat' | 'sedang' | 'tinggi', Quality> = {
  hemat: { dpr: 1.4, maxPx: 1.7e6, samples: 2, mirror: 0.24, bloom: 5, rain: 0.5 },
  sedang: { dpr: 1.75, maxPx: 3.4e6, samples: 4, mirror: 0.28, bloom: 6, rain: 0.8 },
  tinggi: { dpr: 2, maxPx: 5.2e6, samples: 4, mirror: 0.4, bloom: 7, rain: 1 },
};

/** Urutan: pantulan lantai -> hutan (gambar kecil) -> teras (HDR, MSAA) -> bloom, warna, dan butir film. */
export class Renderer {
  private main = rt({ samples: 4, depthBuffer: true });
  private mirror = rt({ depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private latar = rt(); private post: Post;
  private cam = new THREE.PerspectiveCamera();
  readonly glow = new THREE.Color();
  q: Quality = QUALITY.sedang;
  get final() { return this.post.final; }

  constructor(fsq: Fsq) {
    this.post = new Post(fsq, this.glow); U.uPantul.value = this.mirror.texture; U.uLatar.value = this.latar.texture; this.cam.layers.set(PANTUL);
    // Gambar map ini penuh detail halus, jadi butir film dan lembut di tepinya dibuat tipis.
    this.post.grain = 0.009; this.final.uniforms.uSoft.value = 0.12; this.final.uniforms.uVig.value = 0.36;
  }

  resize(w: number, h: number) {
    G.uRes.value.set(w, h);
    if (this.main.samples !== this.q.samples) { this.main.samples = this.q.samples; this.main.dispose(); }
    this.main.setSize(w, h); this.post.resize(w, h);
    this.latar.setSize(Math.max(2, Math.round(w / 3)), Math.max(2, Math.round(h / 3)));
    this.mirror.setSize(Math.max(2, Math.round(w * this.q.mirror)), Math.max(2, Math.round(h * this.q.mirror)));
  }

  /** Kamera dicerminkan pada bidang lantai y = 0. */
  private reflect(cam: THREE.PerspectiveCamera) {
    const c = this.cam, p = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), d = new THREE.Vector3(), u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion); cam.getWorldDirection(d);
    c.position.set(p.x, -p.y, p.z); c.up.set(u.x, -u.y, u.z).multiplyScalar(-1); c.lookAt(p.x + d.x, -(p.y + d.y), p.z + d.z);
    c.fov = cam.fov; c.aspect = cam.aspect; c.near = cam.near; c.far = cam.far; c.updateProjectionMatrix(); c.updateMatrixWorld();
    U.uPantulVP.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
  }

  render(r: THREE.WebGLRenderer, scene: THREE.Scene, latar: THREE.Scene, cam: THREE.PerspectiveCamera, floor: boolean, exposure: number) {
    if (floor) { this.reflect(cam); r.setRenderTarget(this.mirror); r.setClearColor(0, 1); r.clear(); r.render(scene, this.cam); }
    r.setRenderTarget(this.latar); r.render(latar, cam);
    r.setRenderTarget(this.main); r.setClearColor(0, 1); r.clear(); r.render(scene, cam);
    this.post.render(r, this.main, this.q.bloom, exposure);
  }
}
