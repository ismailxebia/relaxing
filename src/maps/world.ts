import type { Tv } from '../media/tv';
import type { Ambience } from '../media/ambience';
import type { createUI, MapName, Settings } from '../ui/ui';

/** Yang tetap hidup ketika pindah map: video, menu, suara, dan setelan. */
export interface App {
  readonly stage: HTMLElement; readonly settings: Settings; readonly tv: Tv; readonly amb: Ambience;
  readonly ui: ReturnType<typeof createUI>;
  readonly reduced: boolean; readonly dbg: URLSearchParams;
  readonly entered: boolean; readonly watching: boolean;
  watch(v: boolean): void; saveSoon(): void;
  /** Dilaporkan map selama memuat, 0..1, lalu `ready` sekali saat siap ditampilkan. */
  progress(p: number): void; ready(): void;
}
/** Satu tempat. Punya renderer, kamera, dan putaran frame sendiri; `dispose` tidak boleh menyisakan apa pun. */
export interface World {
  set(k: keyof Settings): void;
  hour?(h: number): void; seat?(): void; /** buka atau tutup pintu tenda */ door?(): void;
  dispose(): void;
  dev?: object;
}
/** Tiap map diunduh hanya saat dibuka. */
export const MAPS: Record<MapName, () => Promise<(app: App) => World>> = {
  kamar: () => import('./kamar').then((m) => m.createKamar),
  teras: () => import('./teras').then((m) => m.createTeras),
  tenda: () => import('./tenda').then((m) => m.createTenda),
};
