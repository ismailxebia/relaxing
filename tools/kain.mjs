// Simulasi kain untuk tenda (XPBD langkah kecil). Dijalankan sekali saat bentuknya mau diubah:
//   node tools/kain.mjs selimut   (sekitar 15 detik)
//   node tools/kain.mjs pintu     (sekitar 1 menit)
// Keluaran di public/tenda: posisi titik Int16 dalam satuan 0,1 mm.
import fs from 'fs'; const O = new URL('../public/tenda/', import.meta.url).pathname;
const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
class Kain {
  constructor(nu, nv, rest) { // rest(i,j) -> posisi istirahat [x,y,z]
    this.nu = nu; this.nv = nv; const n = (this.n = nu * nv); this.p = new Float64Array(n * 3); this.q = new Float64Array(n * 3); this.v = new Float64Array(n * 3); this.w = new Float64Array(n).fill(1); this.R = new Float64Array(n * 3);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const r = rest(i, j); this.R.set(r, (j * nu + i) * 3); } this.p.set(this.R);
    const c = []; const add = (a, b, k) => { const d = Math.hypot(this.R[a * 3] - this.R[b * 3], this.R[a * 3 + 1] - this.R[b * 3 + 1], this.R[a * 3 + 2] - this.R[b * 3 + 2]); c.push([a, b, d, k]); };
    const id = (i, j) => j * nu + i, S = this.kaku ?? [0, 2e-6, 4e-5];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { if (i + 1 < nu) add(id(i, j), id(i + 1, j), 0); if (j + 1 < nv) add(id(i, j), id(i, j + 1), 0); if (i + 1 < nu && j + 1 < nv) { add(id(i, j), id(i + 1, j + 1), 1); add(id(i + 1, j), id(i, j + 1), 1); } if (i + 2 < nu) add(id(i, j), id(i + 2, j), 2); if (j + 2 < nv) add(id(i, j), id(i, j + 2), 2); }
    // urutan acak supaya tidak condong ke satu arah
    const r = rng(5); for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; }
    this.A = Int32Array.from(c, (x) => x[0]); this.B = Int32Array.from(c, (x) => x[1]); this.L = Float64Array.from(c, (x) => x[2]); this.K = Uint8Array.from(c, (x) => x[3]); this.S = S;
  }
  langkah(h, damp, g, tabrak) {
    const { p, q, v, w, n, A, B, L, K, S } = this; const dm = Math.max(0, 1 - damp * h);
    for (let i = 0; i < n; i++) { const k = i * 3; if (!w[i]) { q[k] = p[k]; q[k + 1] = p[k + 1]; q[k + 2] = p[k + 2]; continue; } v[k + 1] -= g * h; v[k] *= dm; v[k + 1] *= dm; v[k + 2] *= dm; q[k] = p[k]; q[k + 1] = p[k + 1]; q[k + 2] = p[k + 2]; p[k] += v[k] * h; p[k + 1] += v[k + 1] * h; p[k + 2] += v[k + 2] * h; }
    const h2 = 1 / (h * h);
    for (let c = 0; c < A.length; c++) { const a = A[c] * 3, b = B[c] * 3, wa = w[A[c]], wb = w[B[c]], s = wa + wb; if (!s) continue; const dx = p[a] - p[b], dy = p[a + 1] - p[b + 1], dz = p[a + 2] - p[b + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-12, C = d - L[c]; const l = C / (s + S[K[c]] * h2) / d; p[a] -= dx * l * wa; p[a + 1] -= dy * l * wa; p[a + 2] -= dz * l * wa; p[b] += dx * l * wb; p[b + 1] += dy * l * wb; p[b + 2] += dz * l * wb; }
    if (this.tebal) this.lapis();
    for (let i = 0; i < n; i++) if (w[i]) tabrak(i * 3, p, q);
    for (let i = 0; i < n; i++) { const k = i * 3; if (!w[i]) continue; v[k] = (p[k] - q[k]) / h; v[k + 1] = (p[k + 1] - q[k + 1]) / h; v[k + 2] = (p[k + 2] - q[k + 2]) / h; const m = Math.hypot(v[k], v[k + 1], v[k + 2]); if (m > 6) { const f = 6 / m; v[k] *= f; v[k + 1] *= f; v[k + 2] *= f; } }
  }
}
Kain.prototype.kaku = null;
/* tabrakan antarlapis: titik yang di kain aslinya berjauhan tidak boleh lebih dekat dari tebalnya */
Kain.prototype.lapis = function () {
  const { p, R, w, n, tebal: r } = this, c = 1 / r, H = 8191, head = (this.hh ??= new Int32Array(H)).fill(-1), next = (this.nx ??= new Int32Array(n)), h = (x, y, z) => (((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) >>> 0) % H;
  for (let i = 0; i < n; i++) { const k = h(Math.floor(p[i * 3] * c), Math.floor(p[i * 3 + 1] * c), Math.floor(p[i * 3 + 2] * c)); next[i] = head[k]; head[k] = i; }
  for (let i = 0; i < n; i++) { const a = i * 3, X = Math.floor(p[a] * c), Y = Math.floor(p[a + 1] * c), Z = Math.floor(p[a + 2] * c);
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (let j = head[h(X + x, Y + y, Z + z)]; j >= 0; j = next[j]) { if (j <= i) continue; const b = j * 3, dx = p[a] - p[b], dy = p[a + 1] - p[b + 1], dz = p[a + 2] - p[b + 2], d = dx * dx + dy * dy + dz * dz; if (d >= r * r || d < 1e-14) continue; const rd = Math.hypot(R[a] - R[b], R[a + 1] - R[b + 1], R[a + 2] - R[b + 2]); if (rd < r * 1.6) continue; const s = w[i] + w[j]; if (!s) continue; const D = Math.sqrt(d), f = ((r - D) / D / s) * 0.6; p[a] += dx * f * w[i]; p[a + 1] += dy * f * w[i]; p[a + 2] += dz * f * w[i]; p[b] -= dx * f * w[j]; p[b + 1] -= dy * f * w[j]; p[b + 2] -= dz * f * w[j]; } }
};
const simpan = (f, head, arrs) => { const h = Int16Array.from(head), n = arrs.reduce((a, b) => a + b.length, 0), o = new Int16Array(h.length + n); o.set(h); let k = h.length; for (const a of arrs) for (let i = 0; i < a.length; i++) o[k++] = Math.round(a[i] * 10000); fs.writeFileSync(O + f, Buffer.from(o.buffer)); console.log(f, (o.byteLength / 1024).toFixed(0), 'KB'); };
/* gesekan: tarik balik gerakan sejajar permukaan */
const gesek = (k, p, q, nx, ny, nz, mu) => { const dx = p[k] - q[k], dy = p[k + 1] - q[k + 1], dz = p[k + 2] - q[k + 2], d = dx * nx + dy * ny + dz * nz; p[k] -= (dx - d * nx) * mu; p[k + 1] -= (dy - d * ny) * mu; p[k + 2] -= (dz - d * nz) * mu; };

if (process.argv[2] === 'selimut') {
  const nu = 116, nv = 144, W = 1.42, D = 1.74, tebal = 0.009; Kain.prototype.kaku = [1e-9, 6e-7, 3e-5];
  const K = new Kain(nu, nv, (i, j) => [-0.2 + (i / (nu - 1) - 0.5) * W, 0.62, 1.02 - (j / (nv - 1)) * D]), r = rng(11);
  // mulai sedikit lebih sempit dari ukuran aslinya: kelebihan kain itulah yang jadi kerutan
  for (let i = 0; i < K.n; i++) { const x = K.p[i * 3], z = K.p[i * 3 + 2]; K.p[i * 3] = -0.2 + (x + 0.2) * 0.90 + 0.012 * Math.sin(z * 9 + 1); K.p[i * 3 + 2] = 1.0 - (1.02 - z) * 0.86 + 0.014 * Math.sin(x * 7 + 2); K.p[i * 3 + 1] += (r() - 0.5) * 0.004 + 0.014 * Math.sin(x * 13 + z * 5) * Math.sin(z * 11 - x * 4 + 1); }
  // kaki: [ax,ay,az,ar, bx,by,bz,br]
  const C = [[-0.22, 0.20, 0.80, 0.095, -0.30, 0.375, 0.24, 0.066], [-0.30, 0.375, 0.24, 0.064, -0.33, 0.165, -0.13, 0.048], [-0.33, 0.140, -0.11, 0.046, -0.375, 0.175, -0.29, 0.040], [-0.03, 0.20, 0.80, 0.095, -0.015, 0.235, 0.27, 0.068], [-0.015, 0.235, 0.27, 0.066, 0.0, 0.165, -0.21, 0.050], [0.0, 0.150, -0.22, 0.046, 0.045, 0.232, -0.30, 0.040], [-0.125, 0.22, 0.98, 0.16, -0.125, 0.22, 0.80, 0.13]];
  const M = { x0: -0.575, x1: 0.175, z0: -0.52, z1: 1.6, h: 0.105, r: 0.05 }; // kasur
  const tabrak = (k, p, q) => {
    for (const c of C) { const bx = c[4] - c[0], by = c[5] - c[1], bz = c[6] - c[2], t = Math.min(1, Math.max(0, ((p[k] - c[0]) * bx + (p[k + 1] - c[1]) * by + (p[k + 2] - c[2]) * bz) / (bx * bx + by * by + bz * bz))); const dx = p[k] - c[0] - bx * t, dy = p[k + 1] - c[1] - by * t, dz = p[k + 2] - c[2] - bz * t, d = Math.hypot(dx, dy, dz) + 1e-9, R = c[3] + (c[7] - c[3]) * t + tebal; if (d < R) { const f = (R - d) / d; p[k] += dx * f; p[k + 1] += dy * f; p[k + 2] += dz * f; gesek(k, p, q, dx / d, dy / d, dz / d, 0.55); } }
    // kotak kasur bersudut bulat
    { const cx = Math.min(M.x1 - M.r, Math.max(M.x0 + M.r, p[k])), cz = Math.min(M.z1 - M.r, Math.max(M.z0 + M.r, p[k + 2])), cy = Math.min(M.h - M.r, Math.max(-1, p[k + 1])); const dx = p[k] - cx, dy = p[k + 1] - cy, dz = p[k + 2] - cz, d = Math.hypot(dx, dy, dz) + 1e-9, R = M.r + tebal; if (d < R) { if (d < 1e-6) p[k + 1] = M.h + tebal; else { const f = (R - d) / d; p[k] += dx * f; p[k + 1] += dy * f; p[k + 2] += dz * f; } gesek(k, p, q, dx / d, dy / d, dz / d, 0.5); } }
    if (p[k + 1] < 0.012) { p[k + 1] = 0.012; gesek(k, p, q, 0, 1, 0, 0.6); }
  };
  const t0 = Date.now(), SS = 14, lutut = [C[0][5], C[1][1]]; for (let f = 0; f < 420; f++) { const a = Math.min(1, Math.max(0, (f - 130) / 80)), n = a * a * (3 - 2 * a), y = 0.25 + (lutut[0] - 0.25) * n; C[0][5] = C[1][1] = y; C[0][4] = C[1][0] = -0.25 - 0.05 * n; C[6][2] = 0.98 - 0.07 * n; C[6][6] = 0.80 - 0.07 * n; C[6][1] = C[6][5] = 0.22 + 0.02 * n; const g = 9.8; for (let s = 0; s < SS; s++) K.langkah(1 / 60 / SS, f < 60 ? 1.5 : f < 330 ? 3 : 10, g, tabrak); if (f % 60 === 0) { let e = 0; for (let i = 0; i < K.n * 3; i++) e += K.v[i] ** 2; console.log(f, 'energi', (e / K.n).toExponential(2), ((Date.now() - t0) / 1000).toFixed(1) + 's'); } }
  let mx = 0; for (let c = 0; c < K.A.length; c++) if (K.K[c] === 0) { const a = K.A[c] * 3, b = K.B[c] * 3; mx = Math.max(mx, Math.hypot(K.p[a] - K.p[b], K.p[a + 1] - K.p[b + 1], K.p[a + 2] - K.p[b + 2]) / K.L[c]); } console.log('regangan maks', mx.toFixed(3));
  simpan('selimut.bin', [nu, nv], [K.p]);
} else {
  const W = 1.22, H = 1.78, ZF = -1.15, NK = 9, nu = 52, nv = 66, out = [];
  for (const [sisi, seed, yt, xe, lipat] of [[-1, 3, 0.63, 0.73, 6.2], [1, 8, 0.57, 0.77, 5.4]]) {
    Kain.prototype.kaku = [1e-9, 1.5e-6, 2.2e-5]; const lap = 0.05, vm = 0.975, wy = (y) => W * (1 - y / H);
    const K = new Kain(nu, nv, (i, j) => { const y = H * vm * (j / (nv - 1)), u = i / (nu - 1); return [wy(y) + (-lap * (1 - 0.7 * (y / H)) - wy(y)) * u, y + 0.006, ZF + 0.018]; }), r = rng(seed), f0 = r() * 6; K.tebal = 0.026;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * nu + i, u = i / (nu - 1); if (i === 0 || j >= nv - 2) K.w[k] = 0; K.p[k * 3 + 2] += 0.007 * Math.sin(u * lipat * 6.283 + f0 + j * 0.02 + Math.sin(j * 0.11 + seed) * 0.5) * Math.min(1, u * 5) * (1 - j / nv * 0.6) + (r() - 0.5) * 0.001; }
    const jt = Math.round((yt / (H * vm)) * (nv - 1)); let s = 0;
    const tabrak = (k, p, q) => {
      if (p[k + 1] < 0.006) { p[k + 1] = 0.006; gesek(k, p, q, 0, 1, 0, 0.35); }
      const lim = W * (1 - p[k + 1] / H) - 0.004; if (p[k] > lim) p[k] = lim;
      if (p[k + 2] < ZF - 0.07) p[k + 2] = ZF - 0.07; if (p[k + 2] > ZF + 0.13) p[k + 2] = ZF + 0.13;
    };
    const st = []; const SS = 14, tepi = [jt - 1, jt, jt + 1].map((j) => j * nu + nu - 1), x0 = tepi.map((k) => [K.p[k * 3], K.p[k * 3 + 1]]);
    const jalan = (F, s0, s1, dm) => { for (let f = 0; f < F; f++) for (let q = 0; q < SS; q++) { s = s0 + (s1 - s0) * ((f * SS + q + 1) / (F * SS)); if (s > 0) tepi.forEach((k, m) => { K.w[k] = 0; const e = s * s * (3 - 2 * s) * .3 + s * .7; const x = x0[m][0] + (xe - x0[m][0]) * e, y = x0[m][1] + 0.045 * Math.sin(s * 1.5) - (m - 1) * 0.012 * s; K.p[k * 3] = x; K.p[k * 3 + 1] = y; K.p[k * 3 + 2] = ZF + 0.02 + 0.045 * s; K.q.set(K.p.subarray(k * 3, k * 3 + 3), k * 3); }); K.langkah(1 / 60 / SS, dm, 9.8, tabrak); } };
    jalan(60, 0, 0, 4); st.push(K.p.slice()); const t0 = Date.now(); for (let k = 1; k < NK; k++) { jalan(46, (k - 1) / (NK - 1), k / (NK - 1), 5); jalan(26, k / (NK - 1), k / (NK - 1), 9); st.push(K.p.slice()); } console.log('sisi', sisi, ((Date.now() - t0) / 1000).toFixed(1) + 's');
    for (const p of st) { for (let i = 0; i < K.n; i++) p[i * 3] *= sisi; out.push(p); }
    console.log(' tepi bebas di y:', [0, 8, 16, 24, 32, 44, 56].map((j) => { const k = (j * nu + nu - 1) * 3, p = st[NK - 1]; return `${p[k].toFixed(2)},${p[k + 1].toFixed(2)},${(p[k + 2] - ZF).toFixed(2)}`; }).join(' | '));
  }
  simpan('pintu.bin', [nu, nv, NK, 2], out);
}
