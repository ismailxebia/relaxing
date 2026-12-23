import '@fontsource-variable/instrument-sans';
import '@fontsource/vt323';
import '@fontsource/special-elite/latin-400.css';
import './style.css';
import type { Tv } from '../media/tv';
import { parseLink, thumb } from '../media/youtube';
import type { MonitorKind } from '../world/computer';
import { onView, setFull, touch, view } from './viewport';

export type MapName = 'kamar' | 'teras' | 'tenda';
export interface Settings {
  map: MapName;
  monitor: MonitorKind; lamp: boolean; fairy: boolean; blind: number; wind: number; ambience: number;
  quality: 'auto' | 'hemat' | 'sedang' | 'tinggi'; flow: boolean; hour: number; /** jam di teras */ jam: number; rain: number; lift: boolean;
  /** Teras: derasnya hujan, geluduk, dan lampu gantung. */
  pour: number; thunder: boolean; bulbs: boolean;
  /** Tenda: jam, bukaan pintu 0..1, api unggun, dan lampu tumblr. */
  jamTenda: number; flap: number; fire: boolean; glow: boolean;
}
export interface Actions {
  enter(): void; watch(v: boolean): void; seat(): void; door(): void; set<K extends keyof Settings>(k: K, v: Settings[K]): void; hour(h: number): void;
}

/** Rak kaset bawaan. Semua sudah dicek boleh diputar di luar YouTube. */
const TAPES = [
  { id: 'UcOwc4sfOj0', title: 'Penitipan Anak, KHW Part 409', author: 'Nadia Omara' },
  { id: 'ohGfR7F2-No', title: 'Manusia Menjadi Tuhan, Gara-Gara Teknologi', author: 'Vian Flash' },
  { id: 'lPxPxdesjFI', title: 'Dreams (Instrumental)', author: 'Hixel Music' },
  { id: 'g6Ye4xwXyAw', title: 'Perapian 12 jam', author: 'FOBOS PLANET' },
];

const I = {
  play: '<svg viewBox="0 0 24 24"><path class="solidic" d="M7 4.8v14.4a.8.8 0 0 0 1.2.7l11.6-7.2a.8.8 0 0 0 0-1.4L8.2 4.1A.8.8 0 0 0 7 4.8z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path class="solidic" d="M7 4.5h3.4v15H7zM13.6 4.5H17v15h-3.4z"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path class="solidic" d="M18 5.6v12.8a.7.7 0 0 1-1.1.6L8 12.6V19H6V5h2v6.4L16.9 5a.7.7 0 0 1 1.1.6z"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path class="solidic" d="M6 5.6v12.8a.7.7 0 0 0 1.1.6l8.9-6.4V19h2V5h-2v6.4L7.1 5A.7.7 0 0 0 6 5.6z"/></svg>',
  vol: '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  tape: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="8.5" cy="12" r="2"/><circle cx="15.5" cy="12" r="2"/><path d="M8.5 14h7"/></svg>',
  room: '<svg viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/></svg>',
  rain: '<svg viewBox="0 0 24 24"><path d="M7 14.5a4 4 0 0 1 .3-8 5.2 5.2 0 0 1 9.9 1.3A3.4 3.4 0 0 1 17 14.5zM8.5 18l-.8 2M12.5 18l-.8 2M16.5 18l-.8 2"/></svg>',
  win: '<svg viewBox="0 0 24 24"><rect x="5" y="3.5" width="14" height="15" rx="1"/><path d="M5 11h14M12 3.5V18.5M3.5 21h17"/></svg>',
  fit: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 9.5L5.7 12 8 14.5M16 9.5l2.3 2.5-2.3 2.5"/></svg>',
  full: '<svg viewBox="0 0 24 24"><path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/></svg>',
  tent: '<svg viewBox="0 0 24 24"><path d="M12 4L3.5 19.5h17zM12 4v0M12 9.5l-3.6 10M12 9.5l3.6 10"/></svg>',
  map: '<svg viewBox="0 0 24 24"><path d="M12 21s6.5-5.6 6.5-10.8a6.5 6.5 0 0 0-13 0C5.5 15.4 12 21 12 21z"/><circle cx="12" cy="10.2" r="2.3"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg>',
  unfull: '<svg viewBox="0 0 24 24"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>',
};
const TIMES: Record<MapName, [string, number][]> = { kamar: [['Sore', 16.4], ['Senja', 17.4], ['Magrib', 18.15], ['Malam', 20.5]], teras: [['Pagi', 7], ['Sore', 16.8], ['Senja', 18.4], ['Malam', 20.5]], tenda: [['Pagi', 6.5], ['Sore', 16.8], ['Senja', 17.8], ['Malam', 21]] };
const times = (m: MapName) => TIMES[m].map(([n, h]) => `<button data-h="${h}">${n}</button>`).join('');
/** Rentang jam yang bisa digeser di tiap tempat. */
const SPAN: Record<MapName, [number, number]> = { kamar: [16, 22], teras: [5.5, 22], tenda: [5.5, 22] };
/** Setelan jam milik tiap tempat. */
const JAM = { kamar: 'hour', teras: 'jam', tenda: 'jamTenda' } as const;
const URUT: MapName[] = ['kamar', 'teras', 'tenda'];

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const mmss = (s: number) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `${h ? h + ':' + String(m).padStart(2, '0') : m}:${String(s % 60).padStart(2, '0')}`; };

export function createUI(root: HTMLElement, tv: Tv, s: Settings, act: Actions) {
  root.innerHTML = `
  <section class="intro fade">
    <h1><span class="kamar">Tenang ya... waktu memang berjalan tapi tidak mengapa kamu berhenti sebentar</span><span class="teras">Berhenti sejenak, kamu hanya perlu pulang untuk menikmati setiap cerita</span><span class="tenda">Rebahan dulu sebentar, biar danau dan api unggun yang menemani ceritamu</span></h1>
    <button class="solid" id="enter" disabled>Menyiapkan… 0%</button>
  </section>

  <button class="chip corner fade" id="corner" data-full></button>

  <nav class="dock fade off">
    <button class="chip" id="openDeck" aria-expanded="false">${I.tape}Putar video</button>
    <button class="chip" id="openRoom" aria-expanded="false">${I.room}<span class="kamar">Atur kamar</span><span class="teras">Atur teras</span><span class="tenda">Atur tenda</span></button>
    <button class="chip kamar" id="rainBtn" aria-pressed="false">${I.rain}<span>Hujan</span></button>
    <button class="chip kamar" id="seat" aria-pressed="false">${I.win}<span>Ke jendela</span></button>
    <button class="chip tenda" id="flapBtn">${I.tent}<span></span></button>
    <button class="chip" id="mapBtn">${I.map}<span></span></button>
    <button class="chip" id="dockFull" data-full></button>
  </nav>

  <nav class="top fade off">
    <button class="chip" id="topBack">${I.back}<span></span></button>
    <button class="chip" id="topDeck"></button>
  </nav>

  <div class="stamp fade off">
    <output id="stamp"></output>
    <input type="range" id="hour" min="16" max="22" step="0.01" aria-label="Jam" />
    <div class="kamar">${times('kamar')}</div>
    <div class="teras">${times('teras')}</div>
    <div class="tenda">${times('tenda')}</div>
  </div>

  <section class="sheet deck fade off" aria-label="Putar video">
    <header><h2>Putar video</h2><button class="ic" data-close aria-label="Tutup">${I.close}</button></header>
    <div class="body">
      <form class="paste"><input id="link" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="Tempel link YouTube" aria-label="Link YouTube" /><button class="solid">Putar</button></form>
      <p class="hint" id="hint" role="status"></p>
      <div id="qwrap" hidden><h3>Antrean</h3><ul class="queue" id="queue"></ul></div>
      <h3>Rak kaset</h3>
      <div class="tapes">${TAPES.map((t, i) => `<button class="tape" data-tape="${i}"><span class="im"><img loading="lazy" alt="" src="${thumb(t.id)}" /></span><b>${t.title}</b><small>${t.author}</small></button>`).join('')}</div>
    </div>
  </section>

  <section class="sheet room fade off" aria-label="Atur kamar">
    <header><h2 class="kamar">Atur kamar</h2><h2 class="teras">Atur teras</h2><h2 class="tenda">Atur tenda</h2><button class="ic" data-close aria-label="Tutup">${I.close}</button></header>
    <div class="rows">
      <div class="row"><span>Tempat</span><div class="seg" data-seg="map"><button data-v="kamar">Kamar</button><button data-v="teras">Teras</button><button data-v="tenda">Tenda</button></div></div>
      <label class="row teras"><span>Hujan</span><input type="range" min="0.1" max="1" step=".01" data-r="pour" /></label>
      <div class="row teras"><span id="t1l">Geluduk</span><button class="sw" role="switch" aria-labelledby="t1l" data-sw="thunder"></button></div>
      <div class="row teras"><span id="t2l">Lampu gantung</span><button class="sw" role="switch" aria-labelledby="t2l" data-sw="bulbs"></button></div>
      <label class="row tenda"><span>Bukaan pintu</span><input type="range" min="0" max="1" step=".01" data-r="flap" /></label>
      <div class="row tenda"><span id="d1l">Lampu tumblr</span><button class="sw" role="switch" aria-labelledby="d1l" data-sw="glow"></button></div>
      <div class="row tenda"><span id="d2l">Api unggun</span><button class="sw" role="switch" aria-labelledby="d2l" data-sw="fire"></button></div>
      <div class="stack phone"><span>Waktu</span><div class="seg kamar">${times('kamar')}</div><div class="seg teras">${times('teras')}</div><div class="seg tenda">${times('tenda')}</div></div>
      <div class="row kamar"><span>Monitor</span><div class="seg" data-seg="monitor"><button data-v="crt">CRT</button><button data-v="wide">Lebar</button></div></div>
      <div class="row x kamar"><span id="l1">Lampu meja</span><button class="sw" role="switch" aria-labelledby="l1" data-sw="lamp"></button></div>
      <div class="row x kamar"><span id="l2">Lampu hias</span><button class="sw" role="switch" aria-labelledby="l2" data-sw="fairy"></button></div>
      <label class="row kamar"><span>Hujan</span><input type="range" min="0" max="1" step=".01" data-r="rain" /></label>
      <div class="row phone kamar"><span id="l5">Duduk dekat jendela</span><button class="sw" role="switch" aria-labelledby="l5" id="seat2" aria-checked="false"></button></div>
      <button class="more phone" id="more" aria-expanded="false">Pengaturan lain</button>
      <div class="row x kamar"><span id="l4">Angkat kisi jendela</span><button class="sw" role="switch" aria-labelledby="l4" data-sw="lift"></button></div>
      <label class="row x kamar"><span>Bukaan kisi</span><input type="range" min="0" max="1" step=".01" data-r="blind" /></label>
      <label class="row x"><span>Angin</span><input type="range" min="0" max="1" step=".01" data-r="wind" /></label>
      <label class="row x"><span>Suara sekitar</span><input type="range" min="0" max="1" step=".01" data-r="ambience" /></label>
      <div class="row x"><span id="l3">Waktu ikut berjalan</span><button class="sw" role="switch" aria-labelledby="l3" data-sw="flow"></button></div>
      <div class="stack x"><span>Kualitas <small id="tier"></small></span><div class="seg" data-seg="quality"><button data-v="auto">Otomatis</button><button data-v="hemat">Hemat</button><button data-v="sedang">Sedang</button><button data-v="tinggi">Tinggi</button></div></div>
    </div>
  </section>

  <section class="sheet player fade off" aria-label="Pemutar">
    <div class="seek"><span id="t0">0:00</span><input type="range" id="seek" min="0" max="1000" step="1" value="0" aria-label="Posisi video" /><span id="t1">0:00</span></div>
    <div class="ctl">
      <button class="ic" id="prev" aria-label="Sebelumnya">${I.prev}</button>
      <button class="ic" id="pp" aria-label="Putar atau jeda">${I.play}</button>
      <button class="ic" id="nx" aria-label="Berikutnya">${I.next}</button>
      <button class="ic" id="mute" aria-label="Bisukan">${I.vol}</button>
      <input type="range" id="vol" min="0" max="100" aria-label="Volume video" />
      <span class="now" id="now"></span>
      <button class="ic" id="fill" aria-label="Penuhi layar CRT" title="Penuhi layar CRT">${I.fit}</button>
      <button class="ic txt" id="deck2">Ganti video</button>
      <button class="ic txt" id="back">Kembali</button>
      <button class="ic" id="full" data-full></button>
    </div>
  </section>

  <div class="cover off" role="status"><span></span></div>
  <div class="toast fade off" role="status"></div>
  <div class="tip off"></div>
  <div class="drop fade off">Lepas untuk memutar</div>`;

  const $ = <T extends HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const show = (el: HTMLElement, v: boolean) => el.classList.toggle('off', !v);
  const intro = $('.intro'), dock = $('.dock'), stamp = $('.stamp'), deck = $('.deck'), room = $('.room'), bar = $('.player'), toast = $('.toast'), tip = $('.tip'), drop = $('.drop'), corner = $('#corner'), top = $('.top'), cover = $('.cover');
  const link = $<HTMLInputElement>('#link'), hint = $('#hint'), hourEl = $<HTMLInputElement>('#hour'), seek = $<HTMLInputElement>('#seek'), vol = $<HTMLInputElement>('#vol');
  const lanjut = (): MapName => { return URUT[(URUT.indexOf(s.map) + 1) % URUT.length]; };
  let entered = false, watching = false, seated = false, refull = false, open: 'deck' | 'room' | null = null, seeking = false, idle = 0;
  const paint = (r: HTMLInputElement) => r.style.setProperty('--v', `${((+r.value - +r.min) / (+r.max - +r.min)) * 100}%`);

  const layout = () => {
    show(intro, !entered);
    const small = view.port || view.land, covered = small && !!open;
    // Yang mengganggu disembunyikan: saat menonton, dan di HP juga saat kamar dibuka layar penuh. Satu sentuhan memunculkannya lagi.
    const asleep = entered && !open && idle >= 3.2 && (watching || (touch && view.full));
    show(dock, entered && !watching && !covered && !asleep); show(stamp, entered && !watching && !covered && !asleep);
    show(top, entered && small && !open && !asleep && (watching || seated));
    top.querySelector('span')!.textContent = watching ? 'Kembali' : 'Ke meja'; $('#topDeck').hidden = !watching; $('#topDeck').textContent = tv.loaded ? 'Ganti video' : 'Pilih video';
    bar.classList.toggle('beside', open === 'deck' && !small); bar.classList.toggle('empty', !tv.loaded);
    $('#deck2').textContent = tv.loaded ? 'Ganti video' : 'Pilih video';
    show(deck, entered && open === 'deck'); show(room, entered && open === 'room');
    show(bar, entered && watching && !covered && !asleep && !(small && !tv.loaded));
    show(corner, !small && !asleep); tv.setAsleep(asleep && watching);
    $('#openDeck').setAttribute('aria-expanded', String(open === 'deck')); $('#openRoom').setAttribute('aria-expanded', String(open === 'room'));
    trail();
  };
  /** Tombol atau gestur kembali di HP mundur satu langkah di dalam kamar, bukan keluar dari situs. */
  let pushed = false, skip = false;
  const stepBack = () => { if (open) { open = null; layout(); } else if (watching) act.watch(false); else if (seated) act.seat(); };
  const trail = () => {
    if (!touch || skip) return;
    const inside = entered && (!!open || watching || seated);
    if (inside && !pushed) { pushed = true; history.pushState({ cozy: 1 }, ''); } else if (!inside && pushed) { pushed = false; skip = true; history.back(); }
  };
  addEventListener('popstate', () => { if (skip) skip = false; else if (pushed) { pushed = false; stepBack(); } trail(); });
  const panel = (p: typeof open) => {
    // Mengetik link dalam posisi miring menyiksa: keluar dulu dari layar penuh, lalu kembali setelah video dipilih.
    if (p === 'deck' && open !== 'deck' && touch && view.full && view.land) { refull = true; void setFull(false); }
    open = open === p ? null : p; layout();
    if (open === 'deck') { say(''); if (matchMedia('(hover:hover)').matches) setTimeout(() => link.focus(), 60); }
  };
  const say = (t: string, bad = false) => { hint.textContent = t || (matchMedia('(pointer:coarse)').matches ? 'Di aplikasi YouTube: Bagikan, lalu Salin link.' : 'Bisa juga tekan Ctrl/Cmd+V di mana saja, atau seret linknya ke sini.'); hint.classList.toggle('bad', bad); };
  let tt = 0;
  const message = (t: string) => { toast.textContent = t; show(toast, true); clearTimeout(tt); tt = window.setTimeout(() => show(toast, false), 4200); };

  /** Satu pintu untuk form, tempel, dan seret. */
  const submit = (raw: string, fromForm = false) => {
    const m = parseLink(raw);
    if (!m) {
      const t = raw.trim() ? 'Itu bukan link YouTube. Salin dari tombol Bagikan di YouTube, lalu tempel lagi.' : 'Tempel link YouTube dulu.';
      if (fromForm) say(t, true); else message(t);
      return false;
    }
    link.value = ''; start(m); return true;
  };
  const start = (m: Parameters<Tv['add']>[0]) => { void tv.add(m, true); open = null; act.watch(true); layout(); again(); };
  const again = () => { if (refull) { refull = false; void setFull(true).catch(() => {}); } };

  $('.paste').addEventListener('submit', (e) => { e.preventDefault(); submit(link.value, true); });
  root.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!t) return;
    if (t.dataset.tape) start(TAPES[+t.dataset.tape]);
    else if (t.dataset.h) act.hour(+t.dataset.h);
    else if (t.dataset.close !== undefined) { open = null; layout(); }
    else if (t.dataset.sw) { const k = t.dataset.sw as 'lamp' | 'thunder'; act.set(k, !s[k]); }
    else if (t.dataset.go) { open = null; void tv.play(+t.dataset.go); act.watch(true); layout(); again(); }
    else if (t.dataset.rm) tv.remove(+t.dataset.rm);
    else if (t.dataset.v) { const k = t.parentElement!.dataset.seg as 'monitor'; act.set(k, t.dataset.v as MonitorKind); }
  });
  root.querySelectorAll<HTMLInputElement>('[data-r]').forEach((r) => r.addEventListener('input', () => { paint(r); act.set(r.dataset.r as 'wind', +r.value); }));
  $('#enter').onclick = () => { entered = true; layout(); act.enter(); };
  $('#openDeck').onclick = () => panel('deck'); $('#openRoom').onclick = () => panel('room'); $('#deck2').onclick = () => panel('deck');
  $('#mapBtn').onclick = () => act.set('map', lanjut());
  $('#flapBtn').onclick = () => act.door();
  $('#rainBtn').onclick = () => { act.set('rain', s.rain > 0.02 ? 0 : 0.7); sync(); };
  $('#seat').onclick = $('#seat2').onclick = () => act.seat();
  $('#back').onclick = () => act.watch(false); $('#topBack').onclick = stepBack; $('#topDeck').onclick = () => panel('deck');
  $('#more').onclick = () => { const v = room.classList.toggle('all'); $('#more').setAttribute('aria-expanded', String(v)); $('#more').textContent = v ? 'Lebih ringkas' : 'Pengaturan lain'; };
  // Panel di HP berdiri bisa ditarik turun untuk menutup.
  root.querySelectorAll<HTMLElement>('.sheet header').forEach((hd) => {
    const sh = hd.parentElement!; let y0 = -1, dy = 0;
    hd.addEventListener('pointerdown', (e) => { if (!view.port || (e.target as HTMLElement).closest('button')) return; y0 = e.clientY; dy = 0; hd.setPointerCapture(e.pointerId); sh.style.transition = 'none'; });
    hd.addEventListener('pointermove', (e) => { if (y0 >= 0) { dy = Math.max(0, e.clientY - y0); sh.style.transform = `translateY(${dy}px)`; } });
    const end = () => { if (y0 < 0) return; y0 = -1; sh.style.transition = sh.style.transform = ''; if (dy > 70) { open = null; layout(); } };
    hd.addEventListener('pointerup', end); hd.addEventListener('pointercancel', end);
  });
  $('#pp').onclick = () => tv.toggle(); $('#nx').onclick = () => tv.next(); $('#prev').onclick = () => tv.prev(); $('#mute').onclick = () => tv.toggleMute();
  $('#fill').onclick = () => tv.setFill(!tv.fill);
  const toggleFull = () => { setFull(!view.full).catch(() => message('Browser menolak layar penuh. Coba sekali lagi.')); };
  let wasFull = false;
  const syncFull = () => {
    const on = view.full, t = on ? 'Keluar layar penuh' : 'Layar penuh';
    root.querySelectorAll<HTMLElement>('[data-full]').forEach((b) => {
      b.hidden = !view.canFull; b.title = `${t} (F)`; b.setAttribute('aria-label', t);
      b.innerHTML = `${on ? I.unfull : I.full}<span>${on && b !== corner ? 'Kecilkan' : t}</span>`;
    });
    if (on !== wasFull) { wasFull = on; idle = on && touch ? 1.6 : 0;
      // Di iPhone bar Safari hanya hilang bila dibuka dari layar utama. Cukup diberi tahu sekali.
      if (on && !view.native && !matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) try { if (!localStorage.getItem('cozywatch.tip')) { localStorage.setItem('cozywatch.tip', '1'); message('Biar bar Safari ikut hilang: Bagikan, lalu Tambah ke Layar Utama.'); } } catch { /* abaikan */ }
    }
    layout();
  };
  root.querySelectorAll<HTMLElement>('[data-full]').forEach((b) => { b.onclick = toggleFull; });
  onView(syncFull);
  vol.oninput = () => { paint(vol); tv.setVolume(+vol.value); };
  const jam = () => JAM[s.map]; let lastStamp = '';
  hourEl.oninput = () => { paint(hourEl); act.set(jam(), +hourEl.value); };
  seek.oninput = () => { seeking = true; paint(seek); $('#t0').textContent = mmss((+seek.value / 1000) * tv.duration); };
  seek.onchange = () => { tv.seek((+seek.value / 1000) * tv.duration); seeking = false; };

  addEventListener('paste', (e) => {
    if (!entered || (e.target as HTMLElement).tagName === 'INPUT') return;
    const t = e.clipboardData?.getData('text') ?? ''; if (t.trim()) submit(t);
  });
  let depth = 0;
  addEventListener('dragenter', (e) => { e.preventDefault(); if (entered && depth++ === 0) show(drop, true); });
  addEventListener('dragleave', () => { if (entered && --depth <= 0) { depth = 0; show(drop, false); } });
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => { e.preventDefault(); depth = 0; show(drop, false); if (entered) submit(e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain') || ''); });
  addEventListener('keydown', (e) => {
    if (!entered || e.metaKey || e.ctrlKey || e.altKey) return;
    const el = e.target as HTMLInputElement;
    if (e.key === 'Escape') { if (open) { open = null; layout(); } else if (watching) act.watch(false); return; }
    if (e.key.toLowerCase() === 'f' && el.tagName !== 'INPUT' && view.canFull) { toggleFull(); wake(); return; }
    if (el.tagName === 'INPUT' || el.tagName === 'BUTTON') return;
    if (e.key === ' ') { e.preventDefault(); tv.toggle(); }
    else if (e.key === 'ArrowRight') tv.seek(tv.time + 10); else if (e.key === 'ArrowLeft') tv.seek(Math.max(0, tv.time - 10));
    else if (e.key.toLowerCase() === 'm') tv.toggleMute();
    wake();
  });
  const wake = () => { const was = idle >= 3.2; idle = 0; if (was) layout(); };
  addEventListener('pointermove', wake); addEventListener('pointerdown', wake);

  const pintu = () => { $('#flapBtn').querySelector('span')!.textContent = s.flap > 0.03 ? 'Tutup pintu' : 'Buka pintu'; };
  const sync = () => {
    [hourEl.min, hourEl.max] = SPAN[s.map].map(String); lastStamp = '';
    root.querySelectorAll<HTMLElement>('[data-seg]').forEach((g) => { const v = s[g.dataset.seg as 'monitor']; g.querySelectorAll<HTMLElement>('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v))); });
    root.querySelectorAll<HTMLElement>('[data-sw]').forEach((b) => b.setAttribute('aria-checked', String(s[b.dataset.sw as 'lamp'])));
    root.querySelectorAll<HTMLInputElement>('[data-r]').forEach((r) => { r.value = String(s[r.dataset.r as 'wind']); paint(r); });
    $('#mapBtn').querySelector('span')!.textContent = `Ke ${lanjut()}`; pintu();
    show($('#fill'), s.monitor === 'crt'); $('#rainBtn').setAttribute('aria-pressed', String(s.rain > 0.02));
    layout();
  };
  const syncTv = () => {
    $('#pp').innerHTML = tv.playing ? I.pause : I.play;
    $('#mute').innerHTML = tv.muted || tv.volume === 0 ? I.mute : I.vol;
    $('#fill').setAttribute('aria-pressed', String(tv.fill));
    vol.value = String(tv.muted ? 0 : tv.volume); paint(vol);
    $('#now').textContent = tv.title; layout();
    $('#qwrap').hidden = !tv.queue.length;
    $('#queue').innerHTML = tv.queue.map((m, i) => `<li aria-current="${i === tv.index}"><button class="go" data-go="${i}">${m.id ? `<img alt="" loading="lazy" src="${thumb(m.id)}" />` : '<span class="ph"></span>'}<div class="tx"><span class="t">${esc(m.title || (m.id ? 'Video YouTube' : 'Playlist YouTube'))}</span><small>${esc(m.author ?? '')}</small></div></button><button class="ic" data-rm="${i}" aria-label="Hapus dari antrean">${I.close}</button></li>`).join('');
  };
  const days = new Date(), date = `'${String(days.getFullYear()).slice(2)} ${String(days.getMonth() + 1).padStart(2, ' ')} ${String(days.getDate()).padStart(2, ' ')}`;
  const tick = (dt: number) => {
    const at = s[jam()], h = Math.floor(at), m = Math.floor((at % 1) * 60), st = `${date}  ${h}:${String(m).padStart(2, '0')}`;
    if (st !== lastStamp) {
      lastStamp = st; $('#stamp').textContent = st;
      if (document.activeElement !== hourEl) hourEl.value = String(at); paint(hourEl);
      root.querySelectorAll<HTMLElement>('[data-h]').forEach((b) => b.setAttribute('aria-pressed', String(Math.abs(+b.dataset.h! - at) < 0.25)));
    }
    if (watching || (touch && view.full)) {
      // Di layar sentuh :hover dan fokus menempel setelah tombol disentuh, jadi hanya geseran posisi yang menahan bar.
      const before = idle, hold = touch ? seeking : bar.matches(':hover, :focus-within'); idle = (tv.playing || !watching) && !open && !hold ? idle + dt : 0;
      if (before < 3.2 && idle >= 3.2) layout();
    }
    if (watching) {
      const live = tv.isLive, d = live ? 0 : tv.duration, t = tv.time;
      if (!seeking) { seek.value = String(d ? (t / d) * 1000 : 0); paint(seek); $('#t0').textContent = live ? '' : mmss(t); $('#t1').textContent = d ? mmss(d) : live ? 'Siaran langsung' : ''; seek.hidden = live; }
    }
  };
  sync(); syncTv(); syncFull();
  return {
    sync, syncTv, tick, message, pintu,
    progress(p: number) { const t = `Menyiapkan ${s.map}… ${Math.round(p * 100)}%`; if (entered) cover.querySelector('span')!.textContent = t; else $('#enter').textContent = t; },
    /** Layar gelap selama pindah tempat. */
    cover(v: boolean) { open = null; seated = false; if (v) cover.querySelector('span')!.textContent = ''; show(cover, v); layout(); },
    ready() { const b = $<HTMLButtonElement>('#enter'); b.disabled = false; b.textContent = 'Masuk'; show(cover, false); },
    tier(t: string) { $('#tier').textContent = s.quality === 'auto' ? `sekarang ${t}` : ''; document.body.classList.toggle('lite', t === 'hemat'); },
    setSeat(v: boolean) { seated = v; $('#seat2').setAttribute('aria-checked', String(v)); const b = $('#seat'); b.setAttribute('aria-pressed', String(v)); b.querySelector('span')!.textContent = v ? 'Ke meja' : 'Ke jendela'; },
    setWatching(v: boolean) { watching = v; idle = 0; if (v && open === 'room') open = null; layout(); },
    deckOpen: () => open === 'deck',
    openDeck() { if (open !== 'deck') panel('deck'); },
    /** true bila memang ada panel yang ditutup */
    closePanels() { const was = !!open; if (was) open = null; layout(); return was; },
    tip(text: string, x: number, y: number) { show(tip, !!text); if (text) { tip.textContent = text; tip.style.transform = `translate(${Math.min(x + 14, innerWidth - 190)}px,${y + 16}px)`; } },
  };
}
