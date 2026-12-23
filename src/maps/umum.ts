import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/* Dipakai bersama oleh map teras dan tenda. */

export const HASH = /* glsl */ `
float hash11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }`;

/** Alpha kanvas = 1 di mana-mana kecuali lubang layar laptop, jadi benda biasa tidak boleh menyentuhnya. */
export const TUTUP = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
export const CAMPUR = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
export const TAMBAH = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;

export interface Bagian { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial; h: number }
/** Memuat GLB yang dipadatkan dan mengembalikannya per nama, sudah dalam meter dan float. asli = posisinya dibiarkan seperti di berkas. */
export async function muatModel(url: string, manager: THREE.LoadingManager, asli = false) {
  const gltf = await new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).loadAsync(url), out = new Map<string, Bagian>();
  for (const s of gltf.scenes) {
    s.updateMatrixWorld(true);
    s.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return; // benda dengan beberapa bahan (bangku) punya induk sendiri dan diletakkan sebagai satu kesatuan
      const src = m.geometry, g = new THREE.BufferGeometry();
      for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) { // buka kuantisasi
        const a = src.attributes[k]; if (!a) continue; const f = new Float32Array(a.count * n);
        for (let i = 0; i < a.count; i++) { f[i * n] = a.getX(i); f[i * n + 1] = a.getY(i); if (n === 3) f[i * n + 2] = a.getZ(i); }
        g.setAttribute(k, new THREE.BufferAttribute(f, n));
      }
      if (src.index) g.setIndex(new THREE.BufferAttribute(new Uint32Array(src.index.array), 1));
      g.applyMatrix4(m.matrixWorld); if (asli) { out.set(m.name, { geo: g, mat: m.material as THREE.MeshStandardMaterial, h: 0 }); return; }
      const b = new THREE.Box3(); if (o.parent && o.parent !== s) b.setFromObject(o.parent); else { g.computeBoundingBox(); b.copy(g.boundingBox!); }
      // Letakkan di tengah dengan dasar di y = 0.
      g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
      out.set(o.parent && o.parent !== s ? `${o.parent.name}/${out.size}` : m.name, { geo: g, mat: m.material as THREE.MeshStandardMaterial, h: b.max.y - b.min.y });
    });
  }
  return out;
}
