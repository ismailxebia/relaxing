/** Semua ukuran dalam meter. Dinding jendela = bidang x=0, dinding belakang = bidang z=0. */
export const ROOM = { w: 3.8, h: 2.6, d: 4.0 };
export const WIN = { z0: 0.44, z1: 1.9, y0: 0.64, y1: 2.22, rail: 1.42 };
export const BLIND = { x: 0.05, pitch: 0.029, width: 0.027 };
export const CURTAIN_EDGE = 0.86;
export const DESK = { x0: 0.16, x1: 2.0, z0: 0.02, z1: 0.76, top: 0.76 };

/** Layer three.js: dipakai untuk memilih objek per-pass. */
export const LAYER = { opaque: 0, veil: 1, outside: 2, cloth: 3, caster: 5, backdrop: 6 };
