import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYER } from '../core/layout';

/** UV skala dunia per sisi (box projection). grain = sumbu arah serat kayu. */
export function worldUV(g: THREE.BufferGeometry, scale = 1, grain: 'x' | 'y' | 'z' = 'x', off = 0) {
  const p = g.attributes.position, n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const P = { x: p.getX(i), y: p.getY(i), z: p.getZ(i) };
    const N = { x: Math.abs(n.getX(i)), y: Math.abs(n.getY(i)), z: Math.abs(n.getZ(i)) };
    const face = N.x > N.y && N.x > N.z ? 'x' : N.y > N.z ? 'y' : 'z';
    const axes = (['x', 'y', 'z'] as const).filter((a) => a !== face);
    const v = axes.includes(grain as never) && face !== grain ? grain : axes[1];
    const u = axes[0] === v ? axes[1] : axes[0];
    uv[i * 2] = P[u] * scale + off;
    uv[i * 2 + 1] = P[v] * scale + off * 1.7;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export function rbox(w: number, h: number, d: number, r = 0.004, seg = 2) {
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
}

export function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, caster = true) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = caster; o.receiveShadow = true;
  if (caster) o.layers.enable(LAYER.caster);
  return o;
}

/** Cincin superelips: potongan melintang bodi monitor. */
function ring(w: number, h: number, r: number, n: number) {
  const pts: THREE.Vector2[] = [];
  const s = new THREE.Shape();
  roundRect(s, -w / 2, -h / 2, w, h, r);
  const L = s.getSpacedPoints(n);
  for (let i = 0; i < n; i++) pts.push(L[i]);
  return pts;
}
export function roundRect(s: THREE.Shape | THREE.Path, x: number, y: number, w: number, h: number, r: number) {
  s.moveTo(x + w / 2, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  s.lineTo(x + w / 2, y);
}

export interface Section { z: number; w: number; h: number; r: number; y?: number }
/** Menyambung beberapa potongan jadi satu bodi tertutup. */
export function loft(sections: Section[], n = 96, cap = true) {
  const pos: number[] = [], idx: number[] = [];
  for (const s of sections) for (const p of ring(s.w, s.h, s.r, n)) pos.push(p.x, p.y + (s.y ?? 0), s.z);
  for (let k = 0; k < sections.length - 1; k++)
    for (let i = 0; i < n; i++) {
      const a = k * n + i, b = k * n + ((i + 1) % n), c = a + n, d = b + n;
      idx.push(a, c, b, b, c, d);
    }
  if (cap) {
    const last = sections[sections.length - 1], base = (sections.length - 1) * n, ci = pos.length / 3;
    pos.push(0, last.y ?? 0, last.z);
    for (let i = 0; i < n; i++) idx.push(base + i, ci, base + ((i + 1) % n));
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g = g.toNonIndexed();
  g.computeVertexNormals();
  return creased(g, 0.6);
}

/** Normal halus kecuali di tepi yang sudutnya lebih tajam dari `angle`. */
export function creased(g: THREE.BufferGeometry, angle: number) {
  const p = g.attributes.position, cosA = Math.cos(angle);
  const fn: THREE.Vector3[] = [], map = new Map<string, number[]>();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const key = (i: number) => `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    fn.push(n);
    for (let k = 0; k < 3; k++) { const s = key(i + k); (map.get(s) ?? map.set(s, []).get(s)!).push(i / 3); }
  }
  const un = fn.map((v) => v.clone().normalize());
  const out = new Float32Array(p.count * 3), acc = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const f = Math.floor(i / 3);
    acc.set(0, 0, 0);
    for (const j of map.get(key(i))!) if (un[j].dot(un[f]) > cosA) acc.add(fn[j]);
    acc.normalize();
    out.set([acc.x, acc.y, acc.z], i * 3);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return g;
}

export function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const el = document.createElement('canvas');
  el.width = w; el.height = h;
  draw(el.getContext('2d')!);
  const t = new THREE.CanvasTexture(el);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Menggabungkan mesh diam dengan material yang sama menjadi satu draw call.
 * Mesh bernama, instanced, atau ber-ShaderMaterial dibiarkan karena masih diubah atau diklik sendiri-sendiri.
 */
export function mergeStatic(root: THREE.Object3D) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(), groups = new Map<string, THREE.Mesh[]>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m === root || m.name || (m as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material) || (m.material as THREE.ShaderMaterial).isShaderMaterial || m.renderOrder) return;
    if (m.matrixWorld.determinant() < 0) return;
    const k = `${m.material.uuid}|${m.layers.mask}|${m.castShadow}|${m.receiveShadow}`;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(m);
  });
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.clearGroups();
      return g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    });
    const a = list[0], out = new THREE.Mesh(mergeGeometries(geos), a.material);
    out.layers.mask = a.layers.mask; out.castShadow = a.castShadow; out.receiveShadow = a.receiveShadow;
    for (const m of list) { m.removeFromParent(); m.geometry.dispose(); }
    root.add(out);
  }
}
