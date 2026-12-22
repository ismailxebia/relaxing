import '@fontsource-variable/instrument-sans';
import '@fontsource/vt323';
import './style.css';
import type { Tv } from '../media/tv';
import { parseLink, thumb } from '../media/youtube';
import type { MonitorKind } from '../world/computer';

export interface Settings {
  monitor: MonitorKind; lamp: boolean; fairy: boolean; blind: number; wind: number; ambience: number;
  quality: 'auto' | 'hemat' | 'sedang' | 'tinggi'; flow: boolean; hour: number; rain: number; lift: boolean;
}
export interface Actions {
  enter(): void; watch(v: boolean): void; seat(): void; set<K extends keyof Settings>(k: K, v: Settings[K]): void; hour(h: number): void;
}

/** Rak kaset bawaan. Semua sudah dicek boleh diputar di luar YouTube. */
const TAPES = [
  { id: 'rFZHOHl-L8A', title: 'Lofi untuk belajar', author: 'Lofi Girl' },
  { id: 'c0_ejQQcrwI', title: 'Kedai kopi malam hujan', author: 'Calmed By Nature' },
  { id: 'bHFKkCcUjW0', title: 'Piano Studio Ghibli', author: 'Vagabond' },
  { id: 'WCCovrKvAtU', title: 'City pop Jepang 80-an', author: 'rainbeary' },
  { id: '0nTO4zSEpOs', title: 'Jalan malam di Shibuya', author: 'VIRTUAL JAPAN' },
  { id: 'g6Ye4xwXyAw', title: 'Perapian 12 jam', author: 'FOBOS PLANET' },
  { id: '52P0een2Z7Q', title: 'Kereta malam Gajayana', author: 'AlphaRP Railway' },
  { id: 'mPZkdNFkNps', title: 'Hujan di jendela', author: 'Relaxing Ambience ASMR' },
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
  unfull: '<svg viewBox="0 0 24 24"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>',
};
const TIMES: [string, number][] = [['Sore', 16.4], ['Senja', 17.4], ['Magrib', 18.15], ['Malam', 20.5]];

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const mmss = (s: number) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `${h ? h + ':' + String(m).padStart(2, '0') : m}:${String(s % 60).padStart(2, '0')}`; };

export function createUI(root: HTMLElement, tv: Tv, s: Settings, act: Actions) {
  root.innerHTML = `
  <section class="intro fade">
    <h1>Sudah sore. Duduk dulu.</h1>
    <p>Pilih video YouTube, putar di monitor, lalu biarkan mataharinya turun pelan-pelan.</p>
    <button class="solid" id="enter" disabled>Menyiapkan kamar… 0%</button>
  </section>

  <button class="chip corner fade" id="corner" data-full></button>

  <nav class="dock fade off">
    <button class="chip" id="openDeck" aria-expanded="false">${I.tape}Putar video</button>
    <button class="chip" id="openRoom" aria-expanded="false">${I.room}Atur kamar</button>
    <button class="chip" id="rainBtn" aria-pressed="false">${I.rain}<span>Hujan</span></button>
    <button class="chip" id="seat" aria-pressed="false">${I.win}<span>Ke jendela</span></button>
  </nav>

  <div class="stamp fade off">
    <output id="stamp"></output>
    <input type="range" id="hour" min="16" max="22" step="0.01" aria-label="Jam di kamar" />
    <div>${TIMES.map(([n, h]) => `<button data-h="${h}">${n}</button>`).join('')}</div>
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
    <header><h2>Atur kamar</h2><button class="ic" data-close aria-label="Tutup">${I.close}</button></header>
    <div class="rows">
      <div class="row"><span>Monitor</span><div class="seg" data-seg="monitor"><button data-v="crt">CRT</button><button data-v="wide">Lebar</button></div></div>
      <div class="row"><span id="l1">Lampu meja</span><button class="sw" role="switch" aria-labelledby="l1" data-sw="lamp"></button></div>
      <div class="row"><span id="l2">Lampu hias</span><button class="sw" role="switch" aria-labelledby="l2" data-sw="fairy"></button></div>
      <label class="row"><span>Hujan</span><input type="range" min="0" max="1" step=".01" data-r="rain" /></label>
      <div class="row"><span id="l4">Angkat kisi jendela</span><button class="sw" role="switch" aria-labelledby="l4" data-sw="lift"></button></div>
      <label class="row"><span>Bukaan kisi</span><input type="range" min="0" max="1" step=".01" data-r="blind" /></label>
      <label class="row"><span>Angin</span><input type="range" min="0" max="1" step=".01" data-r="wind" /></label>
      <label class="row"><span>Suara kamar</span><input type="range" min="0" max="1" step=".01" data-r="ambience" /></label>
      <div class="row"><span id="l3">Matahari ikut turun</span><button class="sw" role="switch" aria-labelledby="l3" data-sw="flow"></button></div>
      <div class="stack"><span>Kualitas <small id="tier"></small></span><div class="seg" data-seg="quality"><button data-v="auto">Otomatis</button><button data-v="hemat">Hemat</button><button data-v="sedang">Sedang</button><button data-v="tinggi">Tinggi</button></div></div>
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
      <button class="ic txt" id="back">Mundur</button>
      <button class="ic" id="full" data-full></button>
    </div>
  </section>

  <div class="toast fade off" role="status"></div>
  <div class="tip off"></div>
  <div class="drop fade off">Lepas untuk memutar</div>`;

  const $ = <T extends HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const show = (el: HTMLElement, v: boolean) => el.classList.toggle('off', !v);
  const intro = $('.intro'), dock = $('.dock'), stamp = $('.stamp'), deck = $('.deck'), room = $('.room'), bar = $('.player'), toast = $('.toast'), tip = $('.tip'), drop = $('.drop'), corner = $('#corner');
  const link = $<HTMLInputElement>('#link'), hint = $('#hint'), hourEl = $<HTMLInputElement>('#hour'), seek = $<HTMLInputElement>('#seek'), vol = $<HTMLInputElement>('#vol');
  let entered = false, watching = false, open: 'deck' | 'room' | null = null, seeking = false, idle = 0;
  const paint = (r: HTMLInputElement) => r.style.setProperty('--v', `${((+r.value - +r.min) / (+r.max - +r.min)) * 100}%`);

  const layout = () => {
    show(intro, !entered);
    show(dock, entered && !watching); show(stamp, entered && !watching && !(innerWidth <= 720 && open));
    bar.classList.toggle('beside', open === 'deck' && innerWidth > 720); bar.classList.toggle('empty', !tv.loaded);
    $('#deck2').textContent = tv.loaded ? 'Ganti video' : 'Pilih video';
    show(deck, entered && open === 'deck'); show(room, entered && open === 'room');
    const asleep = entered && watching && idle >= 3.2;
    show(bar, entered && watching && !(innerWidth <= 720 && open) && !asleep);
    show(corner, !asleep); tv.setAsleep(asleep);
    $('#openDeck').setAttribute('aria-expanded', String(open === 'deck')); $('#openRoom').setAttribute('aria-expanded', String(open === 'room'));
  };
  const panel = (p: typeof open) => {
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
  const start = (m: Parameters<Tv['add']>[0]) => { void tv.add(m, true); open = null; act.watch(true); layout(); };

  $('.paste').addEventListener('submit', (e) => { e.preventDefault(); submit(link.value, true); });
  root.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!t) return;
    if (t.dataset.tape) start(TAPES[+t.dataset.tape]);
    else if (t.dataset.h) act.hour(+t.dataset.h);
    else if (t.dataset.close !== undefined) { open = null; layout(); }
    else if (t.dataset.sw) { const k = t.dataset.sw as 'lamp' | 'fairy' | 'flow' | 'lift'; act.set(k, !s[k]); }
    else if (t.dataset.go) { open = null; void tv.play(+t.dataset.go); act.watch(true); layout(); }
    else if (t.dataset.rm) tv.remove(+t.dataset.rm);
    else if (t.dataset.v) { const k = t.parentElement!.dataset.seg as 'monitor'; act.set(k, t.dataset.v as MonitorKind); }
  });
  root.querySelectorAll<HTMLInputElement>('[data-r]').forEach((r) => r.addEventListener('input', () => { paint(r); act.set(r.dataset.r as 'wind', +r.value); }));
  $('#enter').onclick = () => { entered = true; layout(); act.enter(); };
  $('#openDeck').onclick = () => panel('deck'); $('#openRoom').onclick = () => panel('room'); $('#deck2').onclick = () => panel('deck');
  $('#rainBtn').onclick = () => { act.set('rain', s.rain > 0.02 ? 0 : 0.7); sync(); };
  $('#seat').onclick = () => act.seat();
  $('#back').onclick = () => act.watch(false);
  $('#pp').onclick = () => tv.toggle(); $('#nx').onclick = () => tv.next(); $('#prev').onclick = () => tv.prev(); $('#mute').onclick = () => tv.toggleMute();
  $('#fill').onclick = () => tv.setFill(!tv.fill);
  const toggleFull = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => message('Browser menolak layar penuh. Coba klik tombolnya sekali lagi.')); };
  const syncFull = () => {
    const on = !!document.fullscreenElement, t = on ? 'Keluar layar penuh' : 'Layar penuh';
    root.querySelectorAll<HTMLElement>('[data-full]').forEach((b) => {
      // iPhone tidak punya layar penuh untuk halaman web, jadi tombolnya tidak ditampilkan di sana.
      b.hidden = !document.fullscreenEnabled; b.title = `${t} (F)`; b.setAttribute('aria-label', t);
      b.innerHTML = (on ? I.unfull : I.full) + (b === corner ? `<span>${t}</span>` : '');
    });
  };
  root.querySelectorAll<HTMLElement>('[data-full]').forEach((b) => { b.onclick = toggleFull; });
  document.addEventListener('fullscreenchange', syncFull); syncFull();
  vol.oninput = () => { paint(vol); tv.setVolume(+vol.value); };
  hourEl.oninput = () => { paint(hourEl); act.set('hour', +hourEl.value); };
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
    if (e.key.toLowerCase() === 'f' && el.tagName !== 'INPUT' && document.fullscreenEnabled) { toggleFull(); wake(); return; }
    if (el.tagName === 'INPUT' || el.tagName === 'BUTTON') return;
    if (e.key === ' ') { e.preventDefault(); tv.toggle(); }
    else if (e.key === 'ArrowRight') tv.seek(tv.time + 10); else if (e.key === 'ArrowLeft') tv.seek(Math.max(0, tv.time - 10));
    else if (e.key.toLowerCase() === 'm') tv.toggleMute();
    wake();
  });
  const wake = () => { const was = idle >= 3.2; idle = 0; if (was) layout(); };
  addEventListener('pointermove', wake); addEventListener('pointerdown', wake);

  const sync = () => {
    root.querySelectorAll<HTMLElement>('[data-seg]').forEach((g) => { const v = s[g.dataset.seg as 'monitor']; g.querySelectorAll<HTMLElement>('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v))); });
    root.querySelectorAll<HTMLElement>('[data-sw]').forEach((b) => b.setAttribute('aria-checked', String(s[b.dataset.sw as 'lamp'])));
    root.querySelectorAll<HTMLInputElement>('[data-r]').forEach((r) => { r.value = String(s[r.dataset.r as 'wind']); paint(r); });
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
  let lastStamp = '';
  const tick = (dt: number) => {
    const h = Math.floor(s.hour), m = Math.floor((s.hour % 1) * 60), st = `${date}  ${h}:${String(m).padStart(2, '0')}`;
    if (st !== lastStamp) {
      lastStamp = st; $('#stamp').textContent = st;
      if (document.activeElement !== hourEl) hourEl.value = String(s.hour); paint(hourEl);
      root.querySelectorAll<HTMLElement>('[data-h]').forEach((b) => b.setAttribute('aria-pressed', String(Math.abs(+b.dataset.h! - s.hour) < 0.25)));
    }
    if (watching) {
      const before = idle; idle = tv.playing && !open && !bar.matches(':hover, :focus-within') ? idle + dt : 0;
      if (before < 3.2 && idle >= 3.2) layout();
      const live = tv.isLive, d = live ? 0 : tv.duration, t = tv.time;
      if (!seeking) { seek.value = String(d ? (t / d) * 1000 : 0); paint(seek); $('#t0').textContent = live ? '' : mmss(t); $('#t1').textContent = d ? mmss(d) : live ? 'Siaran langsung' : ''; seek.hidden = live; }
    }
  };
  sync(); syncTv();
  return {
    sync, syncTv, tick, message,
    progress(p: number) { $('#enter').textContent = `Menyiapkan kamar… ${Math.round(p * 100)}%`; },
    ready() { const b = $<HTMLButtonElement>('#enter'); b.disabled = false; b.textContent = 'Masuk'; },
    tier(t: string) { $('#tier').textContent = s.quality === 'auto' ? `sekarang ${t}` : ''; document.body.classList.toggle('lite', t === 'hemat'); },
    setSeat(v: boolean) { const b = $('#seat'); b.setAttribute('aria-pressed', String(v)); b.querySelector('span')!.textContent = v ? 'Ke meja' : 'Ke jendela'; },
    setWatching(v: boolean) { watching = v; idle = 0; if (v && open === 'room') open = null; layout(); },
    deckOpen: () => open === 'deck',
    openDeck() { if (open !== 'deck') panel('deck'); },
    closePanels() { if (open) { open = null; layout(); } },
    tip(text: string, x: number, y: number) { show(tip, !!text); if (text) { tip.textContent = text; tip.style.transform = `translate(${Math.min(x + 14, innerWidth - 190)}px,${y + 16}px)`; } },
  };
}
