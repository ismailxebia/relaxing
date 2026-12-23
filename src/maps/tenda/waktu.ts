import { G, lerp } from '../../core/globals';
import { U } from './cahaya';

type RGB = [number, number, number];
interface Kunci {
  h: number; lgtA: RGB; lgtB: RGB; gunung: RGB; kabut: RGB; kabutK: number;
  /** matahari atau bulan: arah mendatar dari depan ke kanan, tinggi, radian */
  az: number; el: number; surya: RGB;
  /** terang lampu tumblr dan api terhadap sekitarnya, tebal berkas cahaya di dalam dan di luar */
  lampu: number; api: number; debu: number; uap: number; malam: number; exp: number;
}
const KUNCI: Kunci[] = [
  { h: 5.5, lgtA: [0.62, 0.44, 0.42], lgtB: [0.13, 0.21, 0.36], gunung: [0.050, 0.066, 0.100], kabut: [0.27, 0.26, 0.31], kabutK: 0.012, az: 0.40, el: 0.10, surya: [0, 0, 0], lampu: 0.9, api: 1, debu: 0.2, uap: 0.018, malam: 0.5, exp: 1.2 },
  { h: 6.5, lgtA: [1.18, 0.86, 0.62], lgtB: [0.30, 0.52, 0.76], gunung: [0.090, 0.120, 0.150], kabut: [0.58, 0.50, 0.42], kabutK: 0.0085, az: 0.27, el: 0.235, surya: [5.4, 3.5, 1.85], lampu: 0.55, api: 0.8, debu: 0.22, uap: 0.0065, malam: 0, exp: 0.86 },
  { h: 9, lgtA: [1.35, 1.38, 1.32], lgtB: [0.44, 0.76, 1.12], gunung: [0.110, 0.150, 0.170], kabut: [0.86, 0.92, 0.94], kabutK: 0.007, az: 0.42, el: 0.52, surya: [5.0, 4.3, 3.2], lampu: 0.35, api: 0.7, debu: 0.20, uap: 0.0079, malam: 0, exp: 0.80 },
  { h: 14, lgtA: [1.35, 1.38, 1.30], lgtB: [0.46, 0.78, 1.12], gunung: [0.110, 0.150, 0.165], kabut: [0.84, 0.90, 0.90], kabutK: 0.004, az: -0.38, el: 0.62, surya: [5.2, 4.5, 3.3], lampu: 0.35, api: 0.7, debu: 0.20, uap: 0.0065, malam: 0, exp: 0.80 },
  { h: 16.8, lgtA: [1.55, 1.02, 0.56], lgtB: [0.38, 0.54, 0.76], gunung: [0.110, 0.115, 0.125], kabut: [0.90, 0.62, 0.38], kabutK: 0.006, az: -0.36, el: 0.27, surya: [6.4, 3.5, 1.35], lampu: 0.6, api: 0.85, debu: 0.17, uap: 0.0075, malam: 0, exp: 0.86 },
  { h: 17.8, lgtA: [1.25, 0.56, 0.30], lgtB: [0.24, 0.29, 0.50], gunung: [0.070, 0.062, 0.085], kabut: [0.40, 0.235, 0.185], kabutK: 0.006, az: -0.31, el: 0.205, surya: [4.3, 1.62, 0.50], lampu: 0.8, api: 1, debu: 0.15, uap: 0.0090, malam: 0.25, exp: 0.96 },
  { h: 18.5, lgtA: [0.62, 0.40, 0.42], lgtB: [0.085, 0.145, 0.30], gunung: [0.026, 0.034, 0.060], kabut: [0.125, 0.125, 0.180], kabutK: 0.007, az: -0.26, el: 0.05, surya: [0, 0, 0], lampu: 1, api: 1, debu: 0.2, uap: 0.0108, malam: 0.7, exp: 1.12 },
  { h: 20, lgtA: [0.110, 0.170, 0.270], lgtB: [0.020, 0.044, 0.100], gunung: [0.010, 0.018, 0.032], kabut: [0.050, 0.078, 0.120], kabutK: 0.007, az: 0.20, el: 0.36, surya: [0.150, 0.215, 0.320], lampu: 1, api: 1, debu: 0.30, uap: 0.0144, malam: 1, exp: 1.22 },
  { h: 22, lgtA: [0.085, 0.140, 0.235], lgtB: [0.014, 0.034, 0.082], gunung: [0.008, 0.015, 0.028], kabut: [0.042, 0.070, 0.112], kabutK: 0.008, az: 0.14, el: 0.40, surya: [0.170, 0.245, 0.360], lampu: 1, api: 1, debu: 0.30, uap: 0.0162, malam: 1, exp: 1.26 },
];
export const JAM_MIN = KUNCI[0].h, JAM_MAX = KUNCI[KUNCI.length - 1].h;
export const waktu = { exp: 1, malam: 0, api: 1, debu: 0.3, uap: 0.018, lampu: 1 };

/** Mengatur seluruh cahaya tenda. lampu dan api = 0..1 sakelarnya; buka = bukaan pintu, menentukan banyaknya cahaya luar yang memantul di dalam. */
export function terapkanJam(h: number, lampu: number, api: number, buka: number) {
  let i = 0; while (i < KUNCI.length - 2 && h > KUNCI[i + 1].h) i++;
  const a = KUNCI[i], b = KUNCI[i + 1], t = Math.min(1, Math.max(0, (h - a.h) / (b.h - a.h))), n = (k: 'kabutK' | 'az' | 'el' | 'lampu' | 'api' | 'debu' | 'uap' | 'malam' | 'exp') => lerp(a[k], b[k], t);
  const c = (k: 'lgtA' | 'lgtB' | 'gunung' | 'kabut' | 'surya'): RGB => [0, 1, 2].map((j) => lerp(a[k][j], b[k][j], t)) as RGB, A = c('lgtA'), B = c('lgtB'), K = c('kabut'), S = c('surya');
  // Matahari pindah sisi di tengah hari dan digantikan bulan di petang hari: redupkan dulu supaya berkasnya tidak melompat.
  if (h > 9 && h < 14) { const d = Math.abs(h - 11.5) / 2.5; for (let j = 0; j < 3; j++) S[j] *= 0.25 + 0.75 * d * d; }
  U.uLgtA.value.setRGB(...A); U.uLgtB.value.setRGB(...B); U.uGunung.value.setRGB(...c('gunung')); U.uKabut.value.setRGB(...K); U.uSurya.value.setRGB(...S); U.uKabutK.value = n('kabutK');
  const az = n('az'), el = n('el'), k = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)]; U.uSuryaArah.value.set(k[0], k[1], k[2]);
  waktu.exp = n('exp'); waktu.malam = U.uMalam.value = n('malam'); waktu.debu = n('debu'); waktu.uap = n('uap'); waktu.api = n('api'); waktu.lampu = n('lampu'); G.uNight.value = waktu.malam * 0.35;
  // Rata-rata cahaya: langit dan matahari menembus kanvas, lampu tumblr memantul di dalamnya.
  const L = lampu * waktu.lampu, LW: RGB = [0.070 * L, 0.032 * L, 0.0105 * L], T: RGB = [0.200, 0.163, 0.112], alb: RGB = [0.64, 0.545, 0.40], set = (u: { value: { setRGB(r: number, g: number, b: number): unknown } }, f: (j: number) => number) => u.value.setRGB(f(0), f(1), f(2));
  const sisi = (nx: number, ny: number, nz: number) => Math.max(0, nx * k[0] + ny * k[1] + nz * k[2]) * 0.42, api0 = api * waktu.api * 0.030, AW: RGB = [1, 0.4, 0.1];
  const atap = (s: number) => (j: number) => T[j] * (A[j] * 0.32 + B[j] * 0.52 + S[j] * sisi(s * 0.825, 0.565, 0)) + LW[j] * alb[j] * 1.7;
  set(U.uKainL, atap(-1)); set(U.uKainR, atap(1)); set(U.uKainD, (j) => (T[j] * (A[j] * 0.55 + S[j] * sisi(0, 0, -1)) + LW[j] * alb[j] * 1.5 + AW[j] * api0) * (1 - 0.6 * buka));
  set(U.uLuar, (j) => A[j] * 0.52 + K[j] * 0.20 + B[j] * 0.10 + S[j] * 0.035); set(U.uLantai, (j) => 0.10 * (U.uLuar.value.toArray()[j] * buka * 1.2 + LW[j] * 3) + 0.25 * LW[j]);
}
