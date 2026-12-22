import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { rng } from '../../core/globals';
import { loft } from '../../world/geo';
import { T } from './light';
import { bahan } from './material';
import { PANTUL } from './terrace';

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

/** Daun dan bunga: batang mengayun oleh angin, dan sesekali tersentak saat tetes besar jatuh tepat di atasnya. */
const GOYANG = /* glsl */ `
  float ti=p.y; float fz=w.x*1.7+w.z*2.3; float ay=sin(uTime*1.1+fz)*.55+sin(uTime*2.3+fz*1.7+vId*6.)*.3; float ka=(.02+.16*uGust)*ti*ti*3.2;
  vec3 gy=vec3(ay,-.25*abs(ay),ay*.6)*ka;
  float sel=floor(dot(p.xz,vec2(37.,53.)))+vId*91.; float T0=1.3+1.7*hash11(sel),c=uTime/T0+hash11(sel+3.1)*9.,k=floor(c),td=(c-k)*T0; float kena=step(hash11(sel+k*1.7),uHujan*.55);
  gy.y-=kena*exp(-td*5.5)*sin(td*24.)*.020*smoothstep(.02,.18,ti); w.xyz+=gy;`;
export const daun = (m: THREE.MeshStandardMaterial, warna: number, o: { tembus?: number; basah?: number; frag?: string } = {}) => bahan({
  map: m.map, nor: m.normalMap, rgh: m.roughnessMap, lubang: true, titik: true, sisi: THREE.DoubleSide, warna, kasar: 0.8, tembus: o.tembus ?? 0.55, basah: o.basah ?? 0.55, ver: GOYANG,
  frag: `${o.frag ?? ''} vec3 b=butir(vT*vec2(150.),.30*uHujan+.05); N=normalize(N+(vec3(1.,0.,0.)*b.x+vec3(0.,1.,0.)*b.y)*.7); ao=mix(.30,1.,smoothstep(0.,.16,vL.y)); alb+=b.z*.012;`,
});

export function createPlants(flora: Map<string, Bagian>, props: Map<string, Bagian>) {
  const group = new THREE.Group(), r = rng(77);
  const get = (n: string) => flora.get(n) ?? props.get(n)!;
  const kuning = 'float hj=step(tx.r,tx.g*1.02); float lm=dot(tx.rgb,vec3(.5,.35,.15)); basah*=mix(.25,1.,hj); tembus=mix(1.,tembus,hj); alb=mix(vec3(1.,.76,.085)*(.62+2.9*lm),alb*vec3(.60,.74,.62),hj);';
  const mats = {
    gazania: daun(get('flower_gazania_a_LOD0').mat, 0xffe2b8, { frag: kuning }), ursinia: daun(get('flower_ursinia_a_LOD0').mat, 0xffe6b0, { frag: kuning }),
    fern: daun(get('fern_02_a').mat, 0x9fb79a), nettle: daun(get('nettle_plant_tall_a_LOD0').mat, 0x8fae92), sorrel: daun(get('shrub_sorrel_01_a').mat, 0xa7bd9c),
    besar: daun(get('potted_plant_02_leaves').mat, 0xa2bda0),
  };
  /** Kumpulan salinan per bentuk supaya digambar sekali jalan. */
  const batch = new Map<string, { b: Bagian; m: THREE.Material; at: THREE.Matrix4[]; pantul: boolean }>();
  const Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();
  const put = (name: string, m: THREE.Material, x: number, y: number, z: number, s: number, o: { ry?: number; rx?: number; rz?: number; pantul?: boolean } = {}) => {
    const k = `${name}|${o.pantul ? 1 : 0}`; let b = batch.get(k); if (!b) batch.set(k, (b = { b: get(name), m, at: [], pantul: !!o.pantul }));
    b.at.push(new THREE.Matrix4().compose(P.set(x, y, z), Q.setFromEuler(E.set(o.rx ?? (r() - 0.5) * 0.3, o.ry ?? r() * 6.28, o.rz ?? (r() - 0.5) * 0.3)), S.setScalar(s)));
  };

  /* ---------- bak bunga di pagar ---------- */
  const tanah = bahan({ warna: 0x1c130d, kasar: 0.95, basah: 0.5, frag: 'alb*=.5+fbm(vW.xz*60.);' });
  const liat = bahan({ warna: 0xbc9a78, kasar: 0.72, basah: 0.5, frag: `float n=fbm(vW.zy*vec2(9.,14.)+vW.x*5.),st=fbm(vec2(vW.z*42.+vW.x*42.,vW.y*3.)); alb*=.62+.75*n; alb=mix(alb,vec3(.46,.42,.36),smoothstep(.62,.85,n)*.35); alb*=1.-.35*smoothstep(.45,.8,st);
    vec3 b=butir(vec2(vW.z+vW.x,vW.y)*vec2(95.,80.),.36*uHujan+.06); N=normalize(N+vec3(b.x*.4,b.y,b.x*.7)*.8); ao=.55+.45*smoothstep(.80,1.0,vW.y);` });
  const bak = loft([{ z: 0, w: 0.155, h: 0.66, r: 0.018 }, { z: 0.135, w: 0.2, h: 0.72, r: 0.02 }, { z: 0.137, w: 0.226, h: 0.746, r: 0.022 }, { z: 0.172, w: 0.232, h: 0.752, r: 0.022 }, { z: 0.176, w: 0.212, h: 0.732, r: 0.02 }, { z: 0.15, w: 0.196, h: 0.716, r: 0.02 }], 72, false);
  bak.rotateX(-Math.PI / 2);
  const isi = new THREE.PlaneGeometry(0.2, 0.72); isi.rotateX(-Math.PI / 2);
  const troughs = [-0.08, -0.98, -1.88, -2.78];
  for (const z of troughs) {
    const a = new THREE.Mesh(bak, liat); a.position.set(T.rail - 0.135, 0.855, z); a.layers.enable(PANTUL); const t = new THREE.Mesh(isi, tanah); t.position.set(T.rail - 0.135, 1.0, z); group.add(a, t);
    const at = () => [T.rail - 0.135 + (r() - 0.5) * 0.15, 0.995, z + (r() - 0.5) * 0.62] as const;
    const G1 = ['d', 'e', 'f', 'g', 'h'], U1 = ['b', 'c', 'd', 'e'];
    for (let i = 0; i < 9; i++) put(`flower_gazania_${G1[i % 5]}_LOD0`, mats.gazania, ...at(), 0.78 + r() * 0.36);
    for (let i = 0; i < 9; i++) put(`flower_ursinia_${U1[i % 4]}_LOD0`, mats.ursinia, ...at(), 0.95 + r() * 0.5);
    for (let i = 0; i < 7; i++) put(`shrub_sorrel_01_${'abcdef'[i % 6]}`, mats.sorrel, ...at(), 1.1 + r() * 0.8, { rz: 0.4 + r() * 0.5 });
    for (let i = 0; i < 2; i++) put('fern_02_d', mats.fern, T.rail - 0.19, 0.99, z + (i - 0.5) * 0.5, 0.42 + r() * 0.12, { rz: 0.7 });
  }

  /* ---------- pot di lantai ---------- */
  const potM = get('planter_pot_clay'), potMat = bahan({ map: potM.mat.map, nor: potM.mat.normalMap, rgh: potM.mat.roughnessMap, warna: 0xffffff, kasar: 0.9, basah: 0.5, frag: 'alb=mix(alb,vec3(dot(alb,vec3(.4,.4,.2)))*vec3(1.35,.97,.64),.8); vec3 b=butir(vec2(atan(vL.x,vL.z)*9.,vL.y*70.),.3*uHujan+.05); N=normalize(N+vec3(b.x*.4,b.y,b.x*.4)*.7); ao=.35+.65*smoothstep(0.,.14,vW.y);' });
  const soil = new THREE.CircleGeometry(0.115, 20); soil.rotateX(-Math.PI / 2);
  const pot = (x: number, z: number, s: number) => { const a = new THREE.Mesh(potM.geo, potMat); a.position.set(x, 0, z); a.scale.setScalar(s); a.rotation.y = r() * 6; a.layers.enable(PANTUL); const t = new THREE.Mesh(soil, tanah); t.position.set(x, potM.h * s * 0.86, z); t.scale.setScalar(s * 0.95); group.add(a, t); return potM.h * s * 0.85; };
  { const y = pot(0.62, -3.3, 1.35); put('nettle_plant_tall_a_LOD0', mats.nettle, 0.62, y, -3.3, 1.2, { pantul: true }); put('nettle_plant_tall_b_LOD0', mats.nettle, 0.58, y, -3.26, 1.05, { pantul: true }); put('fern_02_a', mats.fern, 0.6, y, -3.3, 0.8); }
  { const y = pot(0.66, -2.62, 1.1); put('fern_02_b', mats.fern, 0.66, y, -2.62, 0.72, { pantul: true }); }
  { const y = pot(0.58, -2.12, 0.85); put('nettle_plant_medium_a_LOD0', mats.nettle, 0.58, y, -2.12, 1.1, { pantul: true }); put('shrub_sorrel_01_d', mats.sorrel, 0.55, y, -2.1, 1.6); }
  { const y = pot(0.64, -1.62, 1.2); put('fern_02_c', mats.fern, 0.64, y, -1.62, 0.8, { pantul: true }); put('flower_ursinia_b_LOD0', mats.ursinia, 0.6, y, -1.6, 1.5); }
  { const y = pot(-0.68, -3.36, 1.4); put('fern_02_b', mats.fern, -0.68, y, -3.36, 0.9, { pantul: true }); put('nettle_plant_tall_a_LOD0', mats.nettle, -0.7, y, -3.36, 1.4); }
  { const p = get('potted_plant_02_pot'), pm = bahan({ map: p.mat.map, nor: p.mat.normalMap, rgh: p.mat.roughnessMap, warna: 0xffffff, kasar: 0.9, basah: 0.5, frag: 'alb=mix(alb,vec3(dot(alb,vec3(.4,.4,.2)))*vec3(1.3,.95,.66),.8); ao=.35+.65*smoothstep(0.,.2,vW.y);' }), a = new THREE.Mesh(p.geo, pm); a.position.set(-0.64, 0, -1.42); a.layers.enable(PANTUL); group.add(a); const t = new THREE.Mesh(soil, tanah); t.position.set(-0.64, p.h * 0.88, -1.42); t.scale.setScalar(1.5); group.add(t); put('potted_plant_02_leaves', mats.besar, -0.66, p.h * 0.62, -1.46, 1, { ry: 0.6, rx: 0, rz: 0, pantul: true }); }
  { const y = pot(-0.72, -0.98, 1.2); put('fern_02_b', mats.fern, -0.72, y, -0.98, 0.9); put('nettle_plant_medium_b_LOD0', mats.nettle, -0.75, y, -0.95, 1.5); }

  for (const [, b] of batch) {
    const im = new THREE.InstancedMesh(b.b.geo, b.m, b.at.length); b.at.forEach((m, i) => im.setMatrixAt(i, m)); im.computeBoundingSphere(); if (im.boundingSphere) im.boundingSphere.radius += 0.2;
    if (b.pantul) im.layers.enable(PANTUL); group.add(im);
  }

  return group;
}
