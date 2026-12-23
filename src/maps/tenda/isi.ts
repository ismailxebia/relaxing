import * as THREE from 'three';
import type { ScreenRig } from '../../world/computer';
import { rbox, roundRect } from '../../world/geo';
import { GAMBAR, createLayar } from '../layar';
import type { Bagian } from '../umum';
import { CAHAYA, HASH, T, U } from './cahaya';
import { bahan } from './bahan';

/** Layar tablet 15 inci, meter. */
export const LAYAR = { w: 0.336, h: 0.189 };
const KASUR = { x0: -0.575, x1: 0.175, z0: -0.52, z1: 1.6, h: 0.105 };
/** Peti di sisi kanan, menghadap penonton. */
const PETI = { x: 0.575, z: -0.10, ry: -0.50, s: 0.74 };

/** Selimut hasil simulasi (selimut.bin): jatuh di atas kasur dan kaki yang sedang duduk. Cekungannya digelapkan sekali di sini. */
function selimut(d: Int16Array) {
  const [nu, nv] = d, n = nu * nv, p = new Float32Array(n * 3), uv = new Float32Array(n * 2), ao = new Float32Array(n), idx: number[] = []; for (let i = 0; i < n * 3; i++) p[i] = d[i + 2] * 1e-4;
  const S = new Float64Array((nu + 1) * (nv + 1)); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) S[(j + 1) * (nu + 1) + i + 1] = p[(j * nu + i) * 3 + 1] + S[j * (nu + 1) + i + 1] + S[(j + 1) * (nu + 1) + i] - S[j * (nu + 1) + i];
  const rata = (i: number, j: number, r: number) => { const a = Math.max(0, i - r), b = Math.min(nu, i + r + 1), c = Math.max(0, j - r), e = Math.min(nv, j + r + 1), w = nu + 1; return (S[e * w + b] - S[c * w + b] - S[e * w + a] + S[c * w + a]) / ((b - a) * (e - c)); };
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * nu + i, y = p[k * 3 + 1]; uv[k * 2] = (i / (nu - 1)) * 1.42; uv[k * 2 + 1] = (j / (nv - 1)) * 1.74; ao[k] = Math.min(1, Math.max(0.25, 1 - Math.max(0, rata(i, j, 4) - y) * 26 - Math.max(0, rata(i, j, 12) - y) * 6)) * (0.5 + 0.5 * Math.min(1, y / 0.09)); if (i + 1 < nu && j + 1 < nv) idx.push(k, k + 1, k + nu, k + 1, k + nu + 1, k + nu); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1)); g.setIndex(idx); g.computeVertexNormals();
  // peta tinggi 64x64 di atas lantai tenda (x -1,22..1,22; z -1,15..1,65)
  const N = 64, t = new Uint8Array(N * N), px = Math.cos(PETI.ry), pz = Math.sin(PETI.ry); for (let k = 0; k < n; k++) for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) { const a = Math.floor(((p[k * 3] + T.W) / (2 * T.W)) * N + u - 0.5), b = Math.floor(((p[k * 3 + 2] - T.zf) / 2.8) * N + v - 0.5); if (a >= 0 && b >= 0 && a < N && b < N) t[b * N + a] = Math.max(t[b * N + a], p[k * 3 + 1] * 400); }
  for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) { const x = ((a + 0.5) / N) * 2 * T.W - T.W - PETI.x, z = ((b + 0.5) / N) * 2.8 + T.zf - PETI.z; if (Math.abs(x * px - z * pz) < 0.31 && Math.abs(x * pz + z * px) < 0.155) t[b * N + a] = Math.max(t[b * N + a], 0.255 * 400); }
  const q = new THREE.DataTexture(t, N, N, THREE.RedFormat); q.magFilter = q.minFilter = THREE.LinearFilter; q.needsUpdate = true; U.uTinggi.value = q; return g;
}

/* Kaca tablet memantulkan bagian dalam tenda: kain yang menyala, untaian lampu, dan dinding belakang. */
const LAYARF = /* glsl */ `${HASH}${CAHAYA}${GAMBAR}
uniform vec3 uBola[16];
vec3 dalamTenda(vec3 P,vec3 d){
  float tl=(TW*TH-(-P.x*TH+P.y*TW))/max(-d.x*TH+d.y*TW,1e-4),tr=(TW*TH-(P.x*TH+P.y*TW))/max(d.x*TH+d.y*TW,1e-4),tb=d.z>0.?(1.55-P.z)/d.z:99.,t=min(min(tl,tr),tb); vec3 h=P+d*t; vec2 m=vec2((h.z-ZF)/2.7,h.y/TH); float lp; vec3 c;
  if(tb<=t+.001){ c=(uKainL+uKainR)*.36*(.75+.25*cos(h.x*9.)); lp=.15; } else if(tl<tr){ c=uKainL; lp=textureLod(uLampuPeta,m,0.).r; } else { c=uKainR; lp=textureLod(uLampuPeta,m,0.).g; }
  c*=.72+.28*smoothstep(0.,1.2,h.y); float sm=abs(mod(h.z+1.27,.70)-.35); c*=mix(.72,1.,smoothstep(.010,.016,sm)); c+=uLampuWarna*lp*lp*1.7*vec3(.64,.545,.40);
  float a=0.; for(int i=0;i<16;i++){ vec3 v=uBola[i]-P; float l=length(v); float q=length(cross(v/l,d))*l; a+=(smoothstep(.011,.004,q)+.16*exp(-q*q*1400.))*step(0.,dot(v,d)); } return c+uLampuWarna*a*6.5;
}
void main(){
  vec4 img=gambar(vUv); vec3 N=normalize(vN),V=normalize(vW-cameraPosition),R=reflect(V,N); float F=.042+.958*pow(clamp(1.+dot(V,N),0.,1.),5.);
  vec3 rf=dalamTenda(vW,R)*F*1.25; float noda=smoothstep(.35,.8,fbm(vUv*vec2(5.,3.)+4.)); rf+=(uKainR+uKainL)*.0045*noda+uSurya*suryaMasuk(vW,3.)*max(dot(N,uSuryaArah),0.)*.004*(1.+noda);
  gl_FragColor=vec4(img.rgb*1.2+rf+vec3(.0032,.0036,.004)*(1.-uVideo),img.a);
}`;

export function createIsi(data: Int16Array, props: Map<string, Bagian>, tex: { bulu: THREE.Texture; kanvas: THREE.Texture }, bola: THREE.Vector3[], touch: boolean) {
  const g = new THREE.Group(), n4 = (v: number) => v.toFixed(4);
  /* ---------- alas dan kasur ---------- */
  const px = Math.cos(PETI.ry), pz = Math.sin(PETI.ry), bayangPeti = `{ vec2 q=vW.xz-vec2(${n4(PETI.x)},${n4(PETI.z)}); q=abs(vec2(q.x*${n4(px)}-q.y*${n4(pz)},q.x*${n4(pz)}+q.y*${n4(px)}))-vec2(.300,.148); float pd=length(max(q,0.))+min(max(q.x,q.y),0.); ao*=mix(.22,1.,smoothstep(-.01,.13,pd)); }`;
  const alas = new THREE.PlaneGeometry(T.W * 2, 2.9, 90, 90); alas.rotateX(-Math.PI / 2); alas.translate(0, 0, T.zf + 1.44); { const p = alas.attributes.position, u = alas.attributes.uv; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, 0.003 + 0.006 * Math.max(0, Math.sin(x * 11 + Math.sin(z * 5) * 1.6)) * Math.max(0, Math.sin(z * 7 + x * 3)) + 0.003 * Math.sin(x * 31 + z * 9) * Math.sin(z * 23 - x * 6)); u.setXY(i, x, z); } alas.computeVertexNormals(); }
  g.add(new THREE.Mesh(alas, bahan({ kain: tex.kanvas, ulang: 1.7, warna: 0x9a8a6c, kasar: 0.92, frag: `ao=mix(.25,1.,smoothstep(0.,.42,${n4(T.W)}-abs(vW.x))); { vec2 q=abs(vec2(vW.x-(${n4((KASUR.x0 + KASUR.x1) / 2)}),vW.z-.54))-vec2(.375,1.06); float d=length(max(q,0.)); ao*=mix(.30,1.,smoothstep(0.,.16,d)); } ${bayangPeti} alb*=.8+.4*fbm(vW.xz*3.);` })));
  const kasur = rbox(KASUR.x1 - KASUR.x0, KASUR.h, KASUR.z1 - KASUR.z0, 0.045, 6); kasur.translate((KASUR.x0 + KASUR.x1) / 2, KASUR.h / 2, (KASUR.z0 + KASUR.z1) / 2);
  g.add(new THREE.Mesh(kasur, bahan({ warna: 0x6f7a68, kasar: 0.9, uniforms: { tKanvas: { value: tex.kanvas } }, fragPars: 'uniform sampler2D tKanvas;', frag: `vec3 a=abs(N); vec2 q=a.y>.6?vW.xz:a.x>.6?vW.zy:vW.xy; vec3 k=texture2D(tKanvas,q*2.6).xyz; alb*=k.z*2.; ao=mix(.30,1.,smoothstep(.0,.10,vW.y)); float s=abs(vW.y-.080); alb*=mix(.7,1.,smoothstep(.002,.004,s)); ${bayangPeti}` })));

  /* ---------- selimut ---------- */
  const garis = (v0: number, v1: number, c: string) => `alb=mix(alb,${c}*benang,smoothstep(${n4(v0)}-.0035,${n4(v0)}+.0035,vT.y+tepi)*(1.-smoothstep(${n4(v1)}-.0035,${n4(v1)}+.0035,vT.y+tepi)));`;
  const bata = 'vec3(.330,.078,.036)', emas = 'vec3(.500,.262,.062)', pinus = 'vec3(.050,.098,.076)';
  g.add(new THREE.Mesh(selimut(data), bahan({
    kain: tex.bulu, ulang: 3.4, warna: 0xeadfc8, kasar: 0.96, tembus: 0.06, sisi: THREE.DoubleSide, verPars: 'attribute float aAO; varying float vAO;', ver: 'vAO=aAO;', fragPars: 'varying float vAO;',
    frag: `ao=vAO; float tepi=(vnoise(vT*520.)-.5)*.0026; ${garis(0.78, 0.885, bata)} ${garis(0.915, 0.945, emas)} ${garis(0.975, 1.005, pinus)} ${garis(1.30, 1.405, pinus)} ${garis(1.435, 1.465, emas)} ${garis(1.495, 1.525, bata)} ${garis(0.18, 0.21, emas)} ${garis(0.24, 0.345, bata)} ${garis(0.375, 0.405, pinus)}
      { vec2 q=min(vT,vec2(1.42,1.74)-vT); float e=min(q.x,q.y); alb*=mix(.80,1.,smoothstep(.013,.016,e)); } ${bayangPeti}`,
    // bulu halus menangkap cahaya di tepi lipatan
    akhir: 'float tp=pow(1.-clamp(dot(N,V),0.,1.),3.); col+=alb*tp*(baur(vW,-V)*.9+uLuar*.12+uSurya*suryaMasuk(vW,2.6)*.35)*ao;',
  })));

  /* ---------- peti kayu ---------- */
  const peti = new THREE.Group(); peti.position.set(PETI.x, 0.006, PETI.z); peti.rotation.y = PETI.ry; peti.scale.setScalar(PETI.s); g.add(peti); let atas = 0;
  for (const [k, b] of props) if (k.startsWith('wooden_crate')) { peti.add(new THREE.Mesh(b.geo, bahan({ map: b.mat.map, nor: b.mat.normalMap, rgh: b.mat.roughnessMap, warna: 0xffe6c8, kasar: 1, frag: `alb*=vec3(1.55,2.25,2.5); ao=mix(.35,1.,smoothstep(0.,.10,vW.y)); { vec2 q=abs(vec2(vL.x,vL.z+.03))-vec2(.24,.05); ao*=mix(.35,1.,smoothstep(-.01,.05,length(max(q,0.))+step(vL.y,.33))); }` }))); b.geo.computeBoundingBox(); atas = Math.max(atas, b.geo.boundingBox!.max.y); }

  /* ---------- tablet, bersandar pada kakinya sendiri ---------- */
  const root = new THREE.Group(); root.position.set(PETI.x + 0.03 * pz, 0.006 + atas * PETI.s + 0.001, PETI.z + 0.03 * px); root.rotation.set(0, PETI.ry - 0.04, 0); g.add(root);
  const badan = new THREE.Group(); badan.rotation.x = -0.27; root.add(badan); const LW = LAYAR.w + 0.024, LH = LAYAR.h + 0.024, cy = LH / 2;
  const alu = bahan({ warna: 0x2b2d30, kasar: 0.38, frag: 'ao=.9;' }), body = rbox(LW, LH, 0.0068, 0.0032, 4); body.translate(0, cy, -0.0036); const base = new THREE.Mesh(body, alu); badan.add(base);
  const bz = new THREE.Shape(); roundRect(bz, -LW / 2 + 0.0008, 0.0008, LW - 0.0016, LH - 0.0016, 0.009); const hp = new THREE.Path(); roundRect(hp, -LAYAR.w / 2, cy - LAYAR.h / 2, LAYAR.w, LAYAR.h, 0.0032); bz.holes.push(hp); const bezel = new THREE.Mesh(new THREE.ShapeGeometry(bz, 10), bahan({ warna: 0x050506, kasar: 0.10 })); bezel.position.z = -0.0001; badan.add(bezel);
  const kaki = rbox(LW * 0.7, 0.16, 0.003, 0.0014, 2); kaki.translate(0, 0.08, 0); const kk = new THREE.Mesh(kaki, alu); kk.position.set(0, 0.0, -0.105); kk.rotation.x = 0.36; root.add(kk);
  const { glass, anchor, uniforms, osd } = createLayar(LAYAR.w, LAYAR.h, touch, LAYARF, { ...U, uBola: { value: pilihBola(bola) } }); glass.position.set(0, cy, 0); anchor.position.set(0, cy, -0.0005); badan.add(glass, anchor);
  const rig: ScreenRig = { kind: 'wide', root, glass, anchor, power: base, w: LAYAR.w, h: LAYAR.h, uCrt: 0 };
  return { group: g, root, rig, uniforms, osd };
}
/** Bola lampu yang mungkin terlihat di pantulan layar: untaian samping, dari depan ke belakang. */
function pilihBola(b: THREE.Vector3[]) { const s = b.filter((v) => v.z > T.zf + 0.25), o: THREE.Vector3[] = []; for (let i = 0; i < 16; i++) o.push(s[Math.floor((i / 16) * s.length)]); return o; }
