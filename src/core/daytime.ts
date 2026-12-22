import * as THREE from 'three';
import { G, lerp, smooth } from './globals';

type RGB = [number, number, number];
interface Key {
  h: number;
  /** elevasi & azimut sumber cahaya utama, derajat */
  el: number; az: number;
  sun: RGB; sunI: number;
  skyTop: RGB; skyLow: RGB; sky: number;
  leafSun: RGB; leafAmb: RGB;
  fog: number; exp: number;
  shadowTint: RGB; night: number;
}

const KEYS: Key[] = [
  { h: 16.0, el: 21, az: 46, sun: [1, 0.72, 0.42], sunI: 30, skyTop: [0.38, 0.55, 0.7], skyLow: [0.9, 0.8, 0.6], sky: 1.5,
    leafSun: [1.5, 1.25, 0.5], leafAmb: [0.2, 0.28, 0.25], fog: 0.55, exp: 0.62, shadowTint: [1.0, 0.98, 0.9], night: 0 },
  { h: 17.4, el: 9.5, az: 40, sun: [1, 0.55, 0.22], sunI: 34, skyTop: [0.26, 0.42, 0.5], skyLow: [1.0, 0.66, 0.34], sky: 1.0,
    leafSun: [1.7, 1.05, 0.3], leafAmb: [0.12, 0.2, 0.19], fog: 1.0, exp: 0.74, shadowTint: [1.0, 0.95, 0.84], night: 0 },
  { h: 18.0, el: 3.2, az: 36, sun: [1, 0.42, 0.2], sunI: 25, skyTop: [0.24, 0.26, 0.44], skyLow: [1.0, 0.4, 0.2], sky: 0.72,
    leafSun: [1.4, 0.55, 0.16], leafAmb: [0.11, 0.12, 0.17], fog: 1.15, exp: 0.92, shadowTint: [1.0, 0.92, 0.9], night: 0.08 },
  { h: 18.4, el: 0.6, az: 34, sun: [1, 0.24, 0.12], sunI: 0, skyTop: [0.15, 0.16, 0.36], skyLow: [0.72, 0.3, 0.34], sky: 0.42,
    leafSun: [0.25, 0.1, 0.1], leafAmb: [0.07, 0.07, 0.13], fog: 0.8, exp: 1.2, shadowTint: [0.95, 0.9, 1.04], night: 0.5 },
  { h: 18.9, el: 30, az: 44, sun: [0.42, 0.58, 1], sunI: 0, skyTop: [0.06, 0.08, 0.2], skyLow: [0.2, 0.16, 0.3], sky: 0.42,
    leafSun: [0.05, 0.07, 0.13], leafAmb: [0.035, 0.06, 0.11], fog: 0.6, exp: 1.35, shadowTint: [0.9, 0.93, 1.1], night: 0.9 },
  { h: 20.0, el: 27, az: 42, sun: [0.42, 0.58, 1], sunI: 4.2, skyTop: [0.05, 0.1, 0.24], skyLow: [0.13, 0.17, 0.32], sky: 0.36,
    leafSun: [0.12, 0.2, 0.36], leafAmb: [0.025, 0.05, 0.095], fog: 0.75, exp: 1.45, shadowTint: [0.88, 0.94, 1.1], night: 1 },
  { h: 22.0, el: 22, az: 34, sun: [0.42, 0.58, 1], sunI: 4.6, skyTop: [0.04, 0.08, 0.21], skyLow: [0.1, 0.14, 0.28], sky: 0.34,
    leafSun: [0.13, 0.21, 0.38], leafAmb: [0.022, 0.045, 0.09], fog: 0.75, exp: 1.5, shadowTint: [0.86, 0.94, 1.12], night: 1 },
];
export const HOUR_MIN = KEYS[0].h;
export const HOUR_MAX = KEYS[KEYS.length - 1].h;

export const dayState = { fog: 1, exposure: 1, shadowTint: new THREE.Color(1, 1, 1), sky: 1, night: 0, elevation: 9 };

const mix3 = (a: RGB, b: RGB, t: number, k = 1) =>
  [lerp(a[0], b[0], t) * k, lerp(a[1], b[1], t) * k, lerp(a[2], b[2], t) * k] as RGB;

export function applyHour(h: number) {
  let i = 0;
  while (i < KEYS.length - 2 && h > KEYS[i + 1].h) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const t = Math.min(1, Math.max(0, (h - a.h) / (b.h - a.h)));
  const n = (k: 'el' | 'az' | 'sunI' | 'sky' | 'fog' | 'exp' | 'night') => lerp(a[k], b[k], t);
  const el = THREE.MathUtils.degToRad(n('el')), az = THREE.MathUtils.degToRad(n('az'));
  G.uSunDir.value.set(-Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize();
  const sky = n('sky');
  G.uSunColor.value.setRGB(...mix3(a.sun, b.sun, smooth(0, 1, t), n('sunI')));
  G.uSkyTop.value.setRGB(...mix3(a.skyTop, b.skyTop, t, sky));
  G.uSkyLow.value.setRGB(...mix3(a.skyLow, b.skyLow, t, sky));
  G.uLeafSun.value.setRGB(...mix3(a.leafSun, b.leafSun, t));
  G.uLeafAmb.value.setRGB(...mix3(a.leafAmb, b.leafAmb, t));
  G.uNight.value = n('night');
  dayState.fog = n('fog');
  dayState.exposure = n('exp');
  dayState.sky = sky;
  dayState.night = n('night');
  dayState.elevation = n('el');
  dayState.shadowTint.setRGB(...mix3(a.shadowTint, b.shadowTint, t));
}

const grey = new THREE.Color();
/** Awan hujan: matahari meredup dan melebar, langit mendingin, tapi sisa cahaya hangat tetap ada. */
export function applyWeather(rain: number) {
  if (rain < 0.001) return;
  const day = 1 - dayState.night;
  G.uSunColor.value.multiplyScalar(1 - rain * (0.62 + 0.1 * dayState.night));
  const cool = (c: THREE.Color, r: number, g: number, b: number, k: number, gain: number) => {
    const l = c.r * 0.3 + c.g * 0.5 + c.b * 0.2;
    c.lerp(grey.setRGB(l * r, l * g, l * b), k * rain).multiplyScalar(1 + (gain - 1) * rain);
  };
  cool(G.uSkyTop.value, 0.86, 1.02, 1.18, 0.75, 0.8);
  cool(G.uSkyLow.value, 1.05, 0.98, 0.94, 0.6, 0.62);
  cool(G.uLeafSun.value, 0.95, 1.05, 0.75, 0.55, 0.42 + 0.3 * (1 - day));
  cool(G.uLeafAmb.value, 0.85, 1.05, 0.95, 0.3, 1.25);
  dayState.fog *= 1 - 0.35 * rain;
  dayState.exposure *= 1 + 0.26 * rain;
}
