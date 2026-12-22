/** Mengurai semua bentuk link YouTube yang umum: watch, youtu.be, shorts, live, embed, playlist, atau ID mentah. */
export interface Media { id?: string; list?: string; start?: number; title?: string; author?: string }

const ID = /^[\w-]{11}$/;

export function parseLink(raw: string): Media | null {
  const s = raw.trim();
  if (ID.test(s)) return { id: s };
  const found = s.match(/(?:https?:\/\/)?(?:[\w-]+\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)\/[^\s"'<>]+/i);
  if (!found) return null;
  let u: URL;
  try { u = new URL(/^https?:/i.test(found[0]) ? found[0] : `https://${found[0]}`); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  const seg = u.pathname.split('/').filter(Boolean);
  let id: string | undefined;
  if (host === 'youtu.be') id = seg[0];
  else if (['shorts', 'live', 'embed', 'v'].includes(seg[0])) id = seg[1];
  else id = u.searchParams.get('v') ?? undefined;
  if (id && !ID.test(id)) id = undefined;
  const list = u.searchParams.get('list')?.match(/^[\w-]{10,}$/)?.[0];
  if (!id && !list) return null;
  const t = (u.searchParams.get('t') ?? u.searchParams.get('start') ?? '').match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  const start = t ? (+(t[1] ?? 0)) * 3600 + (+(t[2] ?? 0)) * 60 + (+(t[3] ?? 0)) : 0;
  return { id, list, start: start || undefined };
}

export async function fetchInfo(id: string): Promise<{ title: string; author: string } | null> {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`);
    if (!r.ok) return null;
    const j = await r.json();
    return { title: String(j.title ?? ''), author: String(j.author_name ?? '') };
  } catch { return null; }
}

export const thumb = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

let api: Promise<void> | null = null;
export function loadApi() {
  return (api ??= new Promise<void>((ok, fail) => {
    if (window.YT?.Player) return ok();
    (window as unknown as { onYouTubeIframeAPIReady: () => void }).onYouTubeIframeAPIReady = ok;
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { api = null; s.remove(); fail(new Error('offline')); };
    document.head.append(s);
  }));
}

export const ERRORS: Record<number, string> = {
  2: 'Link videonya tidak valid. Salin ulang dari tombol Bagikan di YouTube.',
  5: 'Video ini tidak bisa diputar di browser ini. Coba video lain.',
  100: 'Videonya sudah dihapus atau diprivat. Coba video lain.',
  101: 'Video ini tidak bisa diputar di luar YouTube, atau sudah dihapus. Coba video lain.',
  150: 'Video ini tidak bisa diputar di luar YouTube, atau sudah dihapus. Coba video lain.',
  153: 'YouTube menolak pemutar di alamat ini. Buka lewat http://localhost atau domain https.',
};
