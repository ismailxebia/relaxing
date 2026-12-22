import type * as THREE from 'three';
import { clamp } from '../core/globals';
import type { Settings } from '../ui/ui';

export type Tier = 'hemat' | 'sedang' | 'tinggi';
const TIERS: Tier[] = ['hemat', 'sedang', 'tinggi'];
type Battery = { charging: boolean; addEventListener(t: string, f: () => void, o?: AddEventListenerOptions): void };

/**
 * Memilih tingkat kualitas. Pilihan pengguna selalu menang; mode otomatis mulai dari tebakan nama GPU,
 * lalu turun bila frame terus terlambat. Yang diturunkan selalu kerja per frame, tidak pernah fps.
 */
export function createTiers(renderer: THREE.WebGLRenderer, settings: Settings, touch: boolean, signal: AbortSignal, apply: () => void) {
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'), name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  // Sengaja tidak pernah menebak 'tinggi': bedanya halus, tapi panasnya terasa.
  const guess: Tier = touch || /Mali|Adreno|PowerVR|SwiftShader|llvmpipe|Intel|UHD|Iris/i.test(name) ? 'hemat' : 'sedang';
  let auto: Tier = guess, battery = false, slow = 0, calm = 0, drops = 0, frames = 0, pxK = 1;
  const tier = (): Tier => (settings.quality !== 'auto' ? settings.quality : battery ? TIERS[Math.max(0, TIERS.indexOf(auto) - 1)] : auto);
  (navigator as unknown as { getBattery?: () => Promise<Battery> }).getBattery?.().then((b) => {
    const f = () => { if (signal.aborted || battery === !b.charging) return; battery = !b.charging; if (settings.quality === 'auto') apply(); };
    b.addEventListener('chargingchange', f, { signal }); f();
  }).catch(() => {});
  return {
    tier,
    /** Di mode hemat resolusi masih bisa turun sendiri sampai separuh. */
    get pxK() { return tier() === 'hemat' ? pxK : 1; },
    tick(raw: number, dt: number, fps: number) {
      if (settings.quality !== 'auto' && tier() !== 'hemat') return;
      if (++frames < 120 || !document.hasFocus()) return;
      const late = raw * 1000 > (1000 / fps) * 1.4 + 2, i = TIERS.indexOf(auto);
      slow = clamp(slow + (late ? dt * 2 : -dt), 0, 10); calm = late ? Math.max(0, calm - 2) : calm + dt;
      if (slow > 5 && tier() === 'hemat') { slow = 0; if (pxK > 0.5) { pxK = Math.max(0.5, pxK * 0.8); frames = 0; apply(); } }
      else if (slow > 5 && i > 0) { auto = TIERS[i - 1]; slow = calm = frames = 0; drops++; apply(); }
      else if (calm > 90 && drops < 3 && auto !== guess) { auto = TIERS[i + 1]; calm = frames = 0; apply(); }
    },
  };
}
