import * as THREE from 'three';
import { clamp } from '../core/globals';

/**
 * Piksel iframe YouTube tidak bisa dibaca (cross-origin), tapi YouTube menyediakan tiga cuplikan
 * otomatis di sekitar 25%, 50%, dan 75% durasi. Warna rata-ratanya dipakai sebagai cahaya layar
 * yang bergeser mengikuti posisi putar.
 */
export class Ambilight {
  private cols: THREE.Color[] = [];
  private token = 0;
  readonly color = new THREE.Color(0, 0, 0);
  private target = new THREE.Color();

  async load(id: string) {
    const my = ++this.token;
    const grab = async (n: string) => {
      const r = await fetch(`https://i.ytimg.com/vi/${id}/${n}.jpg`, { mode: 'cors' });
      if (!r.ok) throw new Error('404');
      const bmp = await createImageBitmap(await r.blob());
      const c = document.createElement('canvas'); c.width = 16; c.height = 9;
      const x = c.getContext('2d', { willReadFrequently: true })!;
      // potong bar hitam atas-bawah dari thumbnail 4:3
      const crop = bmp.width / bmp.height < 1.5 ? bmp.height * 0.125 : 0;
      x.drawImage(bmp, 0, crop, bmp.width, bmp.height - crop * 2, 0, 0, 16, 9);
      const d = x.getImageData(0, 0, 16, 9).data, out = new THREE.Color(0, 0, 0), t = new THREE.Color();
      let w = 0;
      for (let i = 0; i < d.length; i += 4) {
        t.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace);
        const k = 0.15 + Math.max(t.r, t.g, t.b); // area terang lebih menentukan
        out.r += t.r * k; out.g += t.g * k; out.b += t.b * k; w += k;
      }
      return out.multiplyScalar(1 / w);
    };
    const res = await Promise.allSettled(['hq1', 'hq2', 'hq3'].map(grab));
    let ok = res.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    if (!ok.length) ok = await grab('mqdefault').then((c) => [c]).catch(() => [new THREE.Color(0.25, 0.22, 0.24)]);
    if (my === this.token) this.cols = ok;
  }

  update(progress: number, playing: boolean, time: number, dt: number) {
    if (!this.cols.length) this.target.setRGB(0.2, 0.2, 0.22);
    else {
      const p = clamp(progress * 4 - 1, 0, this.cols.length - 1), i = Math.floor(p);
      this.target.copy(this.cols[i]).lerp(this.cols[Math.min(i + 1, this.cols.length - 1)], p - i);
    }
    // Pergantian adegan: getaran terang yang tidak beraturan, bukan kedip periodik.
    const n = Math.sin(time * 1.7) * Math.sin(time * 0.63 + 1.3) + 0.5 * Math.sin(time * 3.1 + Math.sin(time * 0.9) * 2);
    const flick = playing ? 1 + 0.16 * n : 0.8;
    this.target.multiplyScalar(flick);
    this.color.lerp(this.target, 1 - Math.exp(-dt * 3.2));
  }
}
