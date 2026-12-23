import { Tv } from './media/tv';
import { Ambience } from './media/ambience';
import { createUI, type MapName, type Settings } from './ui/ui';
import { viewWatching } from './ui/viewport';
import { MAPS, type App, type World } from './maps/world';

/* Cangkang aplikasi: setelan, video, menu, dan suara. Dunia 3D-nya ada di maps/, satu per satu. */
const stage = document.getElementById('stage')!;
const dbg = import.meta.env.DEV ? new URLSearchParams(location.search) : new URLSearchParams();

/* ---------- setelan ---------- */
const settings: Settings = {
  map: 'kamar', monitor: 'crt', lamp: false, fairy: false, blind: 0.86, wind: 0.5, ambience: 0.55,
  quality: 'auto', flow: true, hour: 17.4, jam: 18.4, rain: 0, lift: false, pour: 0.75, thunder: true, bulbs: true,
  jamTenda: 6.5, flap: 0.8, fire: true, glow: true,
};
try {
  const s = JSON.parse(localStorage.getItem('cozywatch.room') ?? 'null');
  if (s && typeof s === 'object') for (const k of Object.keys(settings) as (keyof Settings)[]) if (typeof s[k] === typeof settings[k]) (settings as unknown as Record<string, unknown>)[k] = s[k];
  // Versi lama menyimpan hasil penurunan otomatis sebagai pilihan tetap.
  if (s?.qualityAuto === true || !['hemat', 'sedang', 'tinggi'].includes(settings.quality)) settings.quality = 'auto';
  if (settings.monitor !== 'wide') settings.monitor = 'crt';
} catch { /* pakai bawaan */ }
const wanted = new URLSearchParams(location.search).get('map'); if (wanted) settings.map = wanted as MapName;
if (!(settings.map in MAPS)) settings.map = 'kamar';
if (dbg.has('h')) settings.hour = settings.jam = settings.jamTenda = +dbg.get('h')!;
if (dbg.has('rain')) { settings.rain = settings.pour = +dbg.get('rain')!; settings.lift = settings.rain > 0; }
if (dbg.has('flap')) settings.flap = +dbg.get('flap')!;
if (dbg.has('ql')) settings.quality = dbg.get('ql') as Settings['quality'];
if (dbg.has('m')) settings.monitor = dbg.get('m') as Settings['monitor'];
const saveSoon = (() => { let t = 0; return () => { clearTimeout(t); t = window.setTimeout(() => { try { localStorage.setItem('cozywatch.room', JSON.stringify(settings)); } catch { /* abaikan */ } }, 400); }; })();

/* ---------- video, suara, menu ---------- */
const amb = new Ambience(); amb.volume = settings.ambience;
let world: World | null = null, entered = false, watching = false, moving = 0;
const watch = (v: boolean) => {
  watching = v; stage.classList.toggle('watching', v && tv.loaded); ui.setWatching(v); viewWatching(v);
  if (v && !tv.loaded) ui.openDeck();
};
const tv: Tv = new Tv({ change: () => ui?.syncTv(), message: (t) => ui?.message(t) });
stage.append(tv.css.domElement);
let ui: ReturnType<typeof createUI>;
ui = createUI(document.getElementById('ui')!, tv, settings, {
  enter() { entered = true; amb.start(); },
  watch,
  set(k, v) {
    const same = settings[k] === v; settings[k] = v; saveSoon();
    if (k === 'map') { if (!same) void go(settings.map); return; }
    if (k === 'ambience') amb.volume = v as number;
    world?.set(k);
    if (!['wind', 'blind', 'ambience', 'hour', 'jam', 'jamTenda', 'rain', 'pour', 'flap'].includes(k)) ui.sync();
  },
  hour(h) { world?.hour?.(h); },
  seat() { world?.seat?.(); }, door() { world?.door?.(); },
});

const app: App = {
  stage, settings, tv, amb, ui, dbg, watch, saveSoon,
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
  get entered() { return entered; }, get watching() { return watching; },
  progress(p) { ui.progress(p); }, ready() { ui.ready(); },
};

/** Pindah tempat: map lama dibuang seluruhnya sebelum yang baru dimuat. Video tetap jalan karena iframe-nya milik cangkang. */
async function go(map: MapName) {
  const my = ++moving; document.body.dataset.map = map; ui.sync();
  if (world) {
    ui.cover(true); if (watching) watch(false);
    await new Promise((r) => setTimeout(r, 480)); if (my !== moving) return;
    world.dispose(); world = null; tv.unbind();
  }
  try {
    const create = await MAPS[map](); if (my !== moving) return;
    world = create(app); if (import.meta.env.DEV) Object.assign(window, { cozy: world.dev });
  } catch (e) { console.error(e); ui.message('Tempat ini gagal dimuat. Periksa koneksi, lalu muat ulang halaman.'); }
}
void go(settings.map);
