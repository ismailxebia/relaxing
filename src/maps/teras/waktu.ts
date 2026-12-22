import { G, lerp } from '../../core/globals';
import { U } from './light';

type RGB = [number, number, number];
interface Kunci {
  h: number;
  /** warna hutan: dasar, daun, dan seberapa hijau */
  hutA: RGB; hutB: RGB; hutM: number;
  /** langit di atas pucuk pohon dan di puncak kepala */
  lgtA: RGB; lgtB: RGB;
  kabut: RGB; kabutK: number;
  /** matahari (atau bulan): arah mendatar dari depan ke kanan, tinggi, radian */
  az: number; el: number; surya: RGB;
  /** lampu di dalam rumah, dan lampu di kejauhan */
  rumah: number; malam: number; exp: number;
}
const KUNCI: Kunci[] = [
  { h: 5.5, hutA: [0.055, 0.085, 0.115], hutB: [0.055, 0.09, 0.075], hutM: 0.35, lgtA: [0.78, 0.62, 0.66], lgtB: [0.18, 0.28, 0.44], kabut: [0.13, 0.15, 0.20], kabutK: 0.5, az: 0.95, el: 0.10, surya: [0, 0, 0], rumah: 0.9, malam: 0.8, exp: 1.1 },
  { h: 6.8, hutA: [0.21, 0.29, 0.31], hutB: [0.25, 0.37, 0.21], hutM: 0.42, lgtA: [1.62, 1.50, 1.34], lgtB: [0.46, 0.76, 1.06], kabut: [0.60, 0.67, 0.67], kabutK: 0.54, az: 0.85, el: 0.34, surya: [4.5, 3.4, 2.1], rumah: 0.40, malam: 0, exp: 0.84 },
  { h: 9, hutA: [0.25, 0.33, 0.33], hutB: [0.32, 0.46, 0.21], hutM: 0.45, lgtA: [1.65, 1.76, 1.74], lgtB: [0.72, 1.0, 1.25], kabut: [0.55, 0.64, 0.64], kabutK: 0.36, az: 0.8, el: 0.72, surya: [3.4, 3.0, 2.3], rumah: 0.26, malam: 0, exp: 0.76 },
  { h: 14.5, hutA: [0.25, 0.32, 0.31], hutB: [0.32, 0.44, 0.20], hutM: 0.45, lgtA: [1.62, 1.68, 1.62], lgtB: [0.70, 0.96, 1.18], kabut: [0.52, 0.58, 0.57], kabutK: 0.30, az: 0.65, el: 0.80, surya: [3.2, 2.8, 2.1], rumah: 0.26, malam: 0, exp: 0.76 },
  { h: 16.8, hutA: [0.17, 0.19, 0.16], hutB: [0.32, 0.29, 0.10], hutM: 0.5, lgtA: [2.0, 1.22, 0.60], lgtB: [0.48, 0.58, 0.72], kabut: [0.52, 0.37, 0.23], kabutK: 0.36, az: 0.62, el: 0.30, surya: [7.0, 3.5, 1.15], rumah: 0.5, malam: 0, exp: 0.88 },
  { h: 17.8, hutA: [0.095, 0.105, 0.125], hutB: [0.21, 0.14, 0.065], hutM: 0.45, lgtA: [1.6, 0.70, 0.40], lgtB: [0.32, 0.32, 0.50], kabut: [0.27, 0.16, 0.135], kabutK: 0.36, az: 0.55, el: 0.13, surya: [3.6, 1.15, 0.34], rumah: 0.85, malam: 0.35, exp: 1.05 },
  { h: 18.4, hutA: [0.050, 0.105, 0.130], hutB: [0.055, 0.10, 0.078], hutM: 0.28, lgtA: [0.46, 0.80, 0.98], lgtB: [0.14, 0.29, 0.42], kabut: [0.056, 0.102, 0.126], kabutK: 0.26, az: 0.5, el: 0.08, surya: [0, 0, 0], rumah: 1, malam: 1, exp: 1.08 },
  { h: 19.6, hutA: [0.037, 0.082, 0.133], hutB: [0.032, 0.061, 0.058], hutM: 0.25, lgtA: [0.224, 0.406, 0.672], lgtB: [0.063, 0.133, 0.266], kabut: [0.035, 0.072, 0.116], kabutK: 0.30, az: 0.7, el: 0.85, surya: [0.190, 0.323, 0.570], rumah: 1, malam: 1, exp: 1.18 },
  { h: 22, hutA: [0.031, 0.070, 0.116], hutB: [0.027, 0.052, 0.050], hutM: 0.25, lgtA: [0.175, 0.329, 0.560], lgtB: [0.050, 0.112, 0.231], kabut: [0.029, 0.061, 0.099], kabutK: 0.32, az: 0.7, el: 0.95, surya: [0.209, 0.361, 0.646], rumah: 0.92, malam: 1, exp: 1.22 },
];
export const JAM_MIN = KUNCI[0].h, JAM_MAX = KUNCI[KUNCI.length - 1].h;
export const waktu = { exp: 1, malam: 1 };
const RUMAH: RGB = [2.0, 0.8, 0.165];

/** Mengatur seluruh cahaya teras menurut jam. Hujan membuat matahari lebih lembut, tidak pernah hilang sama sekali. */
export function terapkanJam(h: number, hujan: number) {
  let i = 0; while (i < KUNCI.length - 2 && h > KUNCI[i + 1].h) i++;
  const a = KUNCI[i], b = KUNCI[i + 1], t = Math.min(1, Math.max(0, (h - a.h) / (b.h - a.h))), n = (k: 'hutM' | 'kabutK' | 'az' | 'el' | 'rumah' | 'malam' | 'exp') => lerp(a[k], b[k], t);
  const c = (k: 'hutA' | 'hutB' | 'lgtA' | 'lgtB' | 'kabut' | 'surya', u: { value: { setRGB(r: number, g: number, b: number): unknown } }, s = 1) => u.value.setRGB(lerp(a[k][0], b[k][0], t) * s, lerp(a[k][1], b[k][1], t) * s, lerp(a[k][2], b[k][2], t) * s);
  c('hutA', U.uHutA); c('hutB', U.uHutB); c('lgtA', U.uLgtA); c('lgtB', U.uLgtB); c('kabut', U.uKabut); c('surya', U.uSurya, 1 - 0.55 * hujan);
  U.uHutM.value = n('hutM'); U.uKabutK.value = n('kabutK'); U.uMalam.value = waktu.malam = n('malam'); waktu.exp = n('exp');
  const az = n('az'), el = n('el'); U.uSuryaArah.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  const r = n('rumah'); U.uHangat.value.setRGB(RUMAH[0] * r, RUMAH[1] * r, RUMAH[2] * r); G.uNight.value = waktu.malam;
}
