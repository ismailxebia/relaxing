import * as THREE from 'three';
import { rng } from '../../core/globals';
import { TUTUP } from '../umum';
import { LAMPS, T, U } from './cahaya';
import { bahan } from './bahan';

/** Lampu tumblr: satu untai mengikuti tiang pintu, dua untai menggantung di kain kiri dan kanan. */
export function createLampu() {
  const g = new THREE.Group(), r = rng(21), { W, H, zf } = T, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const lebar = (y: number) => W * (1 - y / H), untai: THREE.Vector3[][] = [];
  { // tiang kiri -> puncak -> tiang kanan
    const p: THREE.Vector3[] = [], n = 13; for (let s = -n; s <= n; s++) { const k = 1 - Math.abs(s) / n, y = 0.20 + (H - 0.36) * k, a = s === 0 ? 0 : Math.sign(s); p.push(V(a * (lebar(y) - 0.058 + 0.010 * Math.sin(s * 2.1)), y + (s % 2 ? -0.012 : 0.008), zf + 0.135 + 0.014 * Math.sin(s * 1.7))); } untai.push(p);
  }
  for (const a of [-1, 1]) {
    const y0 = a < 0 ? 1.20 : 1.15, Z = a < 0 ? [zf + 0.085, -0.42, 0.34, 1.2] : [zf + 0.085, -0.30, 0.46, 1.25], x = (i: number) => lebar(y0) - (i ? 0.052 : 0.020);
    for (let i = 0; i < 3; i++) { const p: THREE.Vector3[] = []; for (let k = 0; k <= 10; k++) { const t = k / 10, sag = (0.118 + 0.02 * Math.sin(i * 2 + a)) * 4 * t * (1 - t); p.push(V(a * (x(i) + (x(i + 1) - x(i)) * t - 0.022 * Math.sin(Math.PI * t) + 0.12 * sag), y0 - sag, Z[i] + (Z[i + 1] - Z[i]) * t)); } untai.push(p); }
  }
  const bola: THREE.Vector3[] = [], kawat: THREE.BufferGeometry[] = [], kelompok: THREE.Vector3[][] = Array.from({ length: LAMPS }, () => []);
  untai.forEach((p, u) => {
    const c = new THREE.CatmullRomCurve3(p, false, 'centripetal'), L = c.getLength(), n = Math.round(L / 0.158); kawat.push(new THREE.TubeGeometry(c, p.length * 7, 0.0016, 5));
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, q = c.getPointAt(t).add(V((r() - 0.5) * 0.012, -0.020 - r() * 0.006, (r() - 0.5) * 0.012)); bola.push(q); kelompok[u === 0 ? Math.min(3, Math.floor(t * 4)) : 4 + (u > 3 ? 2 : 0) + ((u - 1) % 3 > 0 ? 1 : 0)].push(q); }
  });
  const DAYA = 0.0052; kelompok.forEach((k, i) => { const v = U.uLampu.value[i]; const c = k.reduce((a, b) => a.add(b), V(0, 0, 0)).multiplyScalar(1 / k.length); v.set(c.x, c.y, c.z, k.length * DAYA); });

  /* Bintik cahaya di kain: dihitung sekali per titik kain. R kain kiri, G kain kanan, B pintu; disimpan sebagai akar supaya halus di bagian gelap. */
  const N = 160, d = new Uint8Array(N * N * 4), nl = [new THREE.Vector3(H, -W, 0).normalize(), new THREE.Vector3(-H, -W, 0).normalize(), new THREE.Vector3(0, 0, 1)], P = V(0, 0, 0);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, v = (j + 0.5) / N, y = v * H, z = zf + u * (T.zb - zf);
    for (let s = 0; s < 3; s++) { if (s === 2) P.set((u * 2 - 1) * W, y, zf); else P.set((s ? 1 : -1) * lebar(y), y, z); let e = 0; for (const b of bola) { const dx = b.x - P.x, dy = b.y - P.y, dz = b.z - P.z, d2 = dx * dx + dy * dy + dz * dz; e += (Math.max(0, (dx * nl[s].x + dy * nl[s].y + dz * nl[s].z) / Math.sqrt(d2)) * 0.85 + 0.15) / (d2 + 0.0012); } d[(j * N + i) * 4 + s] = Math.min(255, Math.sqrt((e * DAYA) / 4) * 255); }
    d[(j * N + i) * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; U.uLampuPeta.value = t;

  const nyala = { value: 1 }, M = new THREE.Matrix4();
  const mk = (geo: THREE.BufferGeometry, m: THREE.Material, dy: number) => { const o = new THREE.InstancedMesh(geo, m, bola.length); bola.forEach((b, i) => o.setMatrixAt(i, M.makeRotationY(i * 1.3).setPosition(b.x, b.y + dy, b.z))); o.frustumCulled = false; g.add(o); return o; };
  const kaca = new THREE.SphereGeometry(0.0062, 14, 10); kaca.scale(1, 1.28, 1);
  mk(kaca, new THREE.ShaderMaterial({ ...TUTUP, uniforms: { ...U, uNyala: nyala }, vertexShader: 'varying vec3 vN,vW; void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vW=w.xyz; vN=normal; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: 'uniform float uNyala; uniform vec3 uKainD,uLuar; varying vec3 vN,vW; void main(){ vec3 V=normalize(cameraPosition-vW); float k=clamp(dot(normalize(vN),V),0.,1.); vec3 mati=(uKainD*.5+uLuar*.10)*(.30+.9*pow(1.-k,3.)); gl_FragColor=vec4(mix(mati,mix(vec3(3.2,1.25,.34),vec3(15.,8.4,3.6),k*k),uNyala),1.); }' }), 0);
  const fit = new THREE.CylinderGeometry(0.0034, 0.0041, 0.012, 8); mk(fit, bahan({ warna: 0x1c1712, kasar: 0.5 }), 0.0115);
  const wire = bahan({ warna: 0x2a2018, kasar: 0.6 }); for (const k of kawat) g.add(new THREE.Mesh(k, wire));
  /** 0..1 terang lampu. */
  const set = (k: number) => { nyala.value = Math.min(1, k * 1.2); U.uLampuWarna.value.setRGB(1.0 * k, 0.50 * k, 0.17 * k); };
  return { group: g, set, bola };
}
