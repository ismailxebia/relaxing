import * as THREE from 'three';

/** Uniform bersama. Satu objek dipakai semua material, jadi cukup diubah sekali per frame. */
export const G = {
  uTime: { value: 0 },
  uGust: { value: 0.4 },
  uWind: { value: 0.6 },
  uSunDir: { value: new THREE.Vector3(-0.76, 0.15, 0.63) },
  uSunColor: { value: new THREE.Color(10, 6, 3) },
  uGobo: { value: null as THREE.Texture | null },
  uGoboMat: { value: new THREE.Matrix4() },
  uSunDepth: { value: null as THREE.Texture | null },
  uSunMat: { value: new THREE.Matrix4() },
  uBlind: { value: new THREE.Vector2(0.12, 1) },
  uScrPos: { value: new THREE.Vector3() },
  uScrNor: { value: new THREE.Vector3(0, 0, 1) },
  uScrColor: { value: new THREE.Color(0, 0, 0) },
  uSSGI: { value: null as THREE.Texture | null },
  uSSGIOn: { value: 0 },
  uRes: { value: new THREE.Vector2(1, 1) },
  uProbe: { value: null as THREE.Texture | null },
  uProbePos: { value: new THREE.Vector3(1.55, 1.3, 1.5) },
  uSkyTop: { value: new THREE.Color() },
  uSkyLow: { value: new THREE.Color() },
  uLeafSun: { value: new THREE.Color() },
  uLeafAmb: { value: new THREE.Color() },
  uNight: { value: 0 },
  /** Derasnya hujan saat ini, dan seberapa basah kaca/daun (naik cepat, kering pelan). */
  uRain: { value: 0 },
  uWet: { value: 0 },
  /** Jumlah sampel bayangan lembut; diturunkan di mode hemat. */
  uTaps: { value: 16 },
  /** Pemandangan luar yang sudah di-blur, untuk dibiaskan oleh tetes air di kaca. */
  uOut: { value: null as THREE.Texture | null },
  /** Hasil simulasi air di kaca (lihat world/glass.ts). */
  uGlassA: { value: null as THREE.Texture | null },
  uGlassB: { value: null as THREE.Texture | null },
};

/** RNG deterministik supaya ruangan selalu sama setiap dibuka. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Damping yang tidak bergantung frame rate. */
export const damp = (a: number, b: number, k: number, dt: number) => lerp(a, b, 1 - Math.exp(-k * dt));
