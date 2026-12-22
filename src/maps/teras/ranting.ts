import * as THREE from 'three';
import { bahan } from './material';
import type { Bagian } from './plants';

/**
 * Pohon terdekat, berdiri di luar pagar; dahan terendahnya menjulur sedikit ke dalam teras.
 * Titik nol model = pangkal dahan itu, ujungnya ke arah -x. Warna titik: r = jarak dari pangkal dahan, g = nomor daun (0 = tangkai), b = jarak dari tangkai daun.
 */
const LETAK = { x: 2.70, y: 1.75, z: -1.86, s: 2.05 };

/** Dahan naik turun pelan, ranting bergoyang, daun bergetar sendiri-sendiri dan tersentak saat kena tetes besar. */
const GOYANG = /* glsl */ `
  vC=color; float f=vC.r,g=.30+1.5*uGust,t=uTime; vec3 gy=vec3(.25,1.,.35)*(sin(t*.61+w.z*.35)*.62+sin(t*1.03+1.7+w.z*.6)*.38)*.045*f*f*g;
  gy+=vec3(sin(t*1.7+w.y*4.+w.z*3.),sin(t*2.1+w.x*4.+w.z*5.),sin(t*1.4+w.x*5.+w.y*3.))*.007*f*g;
  float getar=sin(t*(3.1+3.4*vC.g)+vC.g*61.)*.6+sin(t*(5.3+2.*vC.g)+vC.g*23.)*.4; gy+=nn*getar*.0075*vC.b*g;
  float T0=1.6+2.6*vC.g,c=t/T0+vC.g*17.,k=floor(c),td=(c-k)*T0,kena=step(hash11(vC.g*311.+k*1.7),uHujan*.42); gy.y-=kena*exp(-td*5.)*sin(td*21.)*.026*vC.b;
  w.xyz+=gy;`;
const VER = 'attribute vec3 color; varying vec3 vC;', FRAG = 'varying vec3 vC;';

export function createRanting(m: Map<string, Bagian>) {
  const g = new THREE.Group(); g.position.set(LETAK.x, LETAK.y, LETAK.z); g.scale.setScalar(LETAK.s); g.rotation.set(0, 0.04, 0.185);
  const d = m.get('daun_a')!.mat, k = m.get('kayu_a')!.mat, b = m.get('batang')!.mat;
  const daun = bahan({
    map: d.map, nor: d.normalMap, rgh: d.roughnessMap, lubang: true, titik: true, sisi: THREE.DoubleSide, warna: 0xf2ffe0, kasar: 0.9, tembus: 0.75, basah: 0.28, verPars: VER, ver: GOYANG, fragPars: FRAG,
    frag: 'vec3 bt=butir(vT*vec2(110.),.26*uHujan+.03); N=normalize(N+(vec3(1.,0.,0.)*bt.x+vec3(0.,1.,0.)*bt.y)*.7); alb*=vC.g<.004?vec3(.55,.52,.42):(.75+.6*vC.g)*mix(vec3(1.45,1.75,1.15),vec3(1.9,1.8,.9),smoothstep(.72,1.,vC.g)); ao=mix(.45,1.,smoothstep(.0,.35,vC.b)); alb+=bt.z*.010;',
  });
  const kayu = bahan({ map: k.map, nor: k.normalMap, rgh: k.roughnessMap, warna: 0xcbb9a2, kasar: 0.95, basah: 0.5, titik: true, verPars: VER, ver: GOYANG, fragPars: FRAG });
  const batang = bahan({ map: b.map, nor: b.normalMap, rgh: b.roughnessMap, warna: 0xe6d8c4, kasar: 0.95, basah: 0.4, frag: 'alb*=1.35;' });
  for (const [n, p] of m) { const o = new THREE.Mesh(p.geo, n === 'batang' ? batang : n.startsWith('kayu') ? kayu : daun); p.geo.computeBoundingSphere(); p.geo.boundingSphere!.radius += 0.1; g.add(o); }
  return g;
}
