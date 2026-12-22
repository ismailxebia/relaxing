import type { Ambience } from '../../media/ambience';
import { damp } from '../../core/globals';
import { U } from './light';

/**
 * Geluduk dari kejauhan: awan dan pucuk pohon menyala lembut satu sampai tiga kali, lalu gemuruhnya menyusul.
 * Tidak ada lidah petir dan tidak ada kedipan tajam, supaya suasananya tetap menenangkan.
 */
export function createStorm(amb: Ambience, calm: boolean) {
  let next = 9, t = 0, k = 0;
  const pulses: { at: number; a: number; dur: number }[] = [];
  const strike = (power = Math.random()) => {
    const n = calm ? 1 : 1 + Math.floor(Math.random() * 2.4); let at = t;
    for (let i = 0; i < n; i++) { const dur = 0.16 + Math.random() * 0.22; pulses.push({ at, dur, a: (0.45 + 0.55 * Math.random()) * (0.4 + 0.6 * power) * (calm ? 0.4 : 1) }); at += dur + 0.10 + Math.random() * 0.28; }
    amb.thunder(1.1 + (1 - power) * 3.2 + Math.random() * 0.6, 0.12 + power * 0.4);
  };
  return {
    strike,
    update(dt: number, on: boolean, rain: number) {
      t += dt;
      if (on && rain > 0.25 && t > next) { strike(); next = t + 18 + (Math.random() * 30) / (0.5 + rain); }
      if (!on) next = Math.max(next, t + 4);
      while (pulses.length && t > pulses[0].at + pulses[0].dur) pulses.shift();
      const p = pulses[0], up = p && t >= p.at ? p.a : 0;
      k = damp(k, up, up > k ? 16 : 4, dt); if (k < 0.002) k = 0; U.uKilat.value = k;
    },
  };
}
