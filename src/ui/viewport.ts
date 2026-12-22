/** Ukuran tampilan dan layar penuh. Hanya berkas ini yang menyentuh Fullscreen API dan orientasi layar. */
type Doc = Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
type Root = HTMLElement & { webkitRequestFullscreen?: () => void };
const d = document as Doc, el = document.documentElement as Root;

export const touch = matchMedia('(pointer: coarse)').matches;
/** iPhone hanya mengizinkan layar penuh untuk elemen video, bukan halaman web. */
const native = !!(d.fullscreenEnabled || d.webkitFullscreenEnabled);
const active = () => !!(d.fullscreenElement ?? d.webkitFullscreenElement);

export const view = {
  w: innerWidth, h: innerHeight,
  /** HP berdiri (atau jendela sempit) */
  port: false,
  /** HP miring: lebar tapi pendek */
  land: false,
  full: false,
  /** Tampilan diputar 90° lewat CSS, untuk HP yang tidak bisa mengunci orientasi (iPhone) */
  turned: false,
  native, canFull: native || touch,
};
let watching = false, locked = false, job = 0;
const subs: (() => void)[] = [];
/** Mengembalikan fungsi untuk berhenti berlangganan. */
export const onView = (f: () => void) => { subs.push(f); return () => { subs.splice(subs.indexOf(f), 1); }; };

export function measure() {
  const w = innerWidth, h = innerHeight, c = document.body.classList;
  view.turned = touch && view.full && watching && !locked && h > w && w < 640;
  view.w = view.turned ? h : w; view.h = view.turned ? w : h;
  view.land = view.h <= 500 && view.w > view.h; view.port = !view.land && view.w <= 720;
  c.toggle('small', view.land || view.port); c.toggle('land', view.land); c.toggle('port', view.port); c.toggle('turned', view.turned); c.toggle('touch', touch);
  document.body.style.setProperty('--vw', `${view.w}px`); document.body.style.setProperty('--vh', `${view.h}px`);
}

/** HP yang menonton dalam layar penuh dikunci miring; bila ditolak, `measure` yang memutar tampilannya. */
async function settle() {
  const my = ++job, o = screen.orientation as ScreenOrientation & { lock?: (t: string) => Promise<void> };
  const want = touch && native && view.full && watching && Math.min(innerWidth, innerHeight) < 640;
  if (want && !locked && o?.lock) { const ok = await o.lock('landscape').then(() => true, () => false); if (my !== job) return; locked = ok; }
  else if (!want && locked) { locked = false; try { o.unlock(); } catch { /* abaikan */ } }
  subs.forEach((f) => f());
}
const sync = () => { view.full = active(); void settle(); };
d.addEventListener('fullscreenchange', sync); d.addEventListener('webkitfullscreenchange', sync);

export async function setFull(v: boolean) {
  if (!native) { view.full = v; return settle(); }
  if (v === active()) return;
  if (v) await (el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen?.());
  else await (d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen?.());
}
export function viewWatching(v: boolean) {
  if (v === watching) return;
  watching = v; if (!v && !native) view.full = false;
  if (touch) void settle();
}
measure();
