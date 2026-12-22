# Cozy Watch

Kamar senja virtual untuk nonton YouTube. Three.js + Vite + TypeScript.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # hasil di dist/
```

## Cara pakai

- **Putar video**: tempel link di panel, tekan Ctrl/Cmd+V di mana saja, atau seret link ke halaman. Mendukung `watch`, `youtu.be`, `shorts`, `live`, playlist, dan `?t=`.
- **Hujan**: tombol Hujan di bawah, derasnya diatur di Atur kamar. **Ke jendela** memindahkan kursi ke dekat kaca.
- **Klik benda**: monitor (nonton dari dekat), lampu, kisi jendela, jam weker (majukan waktu), boombox (suara kamar), tombol power.
- **Saat menonton**: spasi = putar/jeda, panah = maju/mundur 10 detik, M = bisukan, F = layar penuh, Esc = mundur. Tombol **Layar penuh** juga selalu ada di pojok kanan atas.
- **Di HP**: tiga tombol di kamar (Putar video, Atur kamar, Layar penuh) dan dua saat menonton (putar/jeda, Layar penuh); semuanya hilang sendiri dan muncul lagi dengan satu sentuhan. Layar penuh memutar video jadi miring. Tombol atau gestur kembali mundur satu langkah di dalam kamar. Di iPhone, bar Safari hanya hilang bila situsnya dibuka lewat **Bagikan > Tambah ke Layar Utama**.

## Peta kode

| Bagian | File |
| --- | --- |
| Cahaya matahari (jendela, kisi, tirai, daun, bayangan) | `src/core/glsl.ts`, `src/render/keylight.ts` |
| Warna per jam (sore sampai malam) | `src/core/daytime.ts` |
| Pipeline render (SSGI/AO, god rays, bokeh, bloom, grade film) | `src/render/pipeline.ts` |
| Kamar, komputer, benda, pohon di luar | `src/world/` |
| Air di kaca: tetes, penyatuan, aliran, jejak | `src/world/glass.ts` (simulasi), `src/world/rain.ts` (tampilan kaca, garis hujan, cipratan daun) |
| Pemutar YouTube, cahaya layar, suara kamar | `src/media/` |
| Panel dan kontrol, daftar kaset bawaan (`TAPES`) | `src/ui/ui.ts` |

Video adalah iframe YouTube asli yang diposisikan 3D di belakang kanvas; kanvas transparan tepat di area layar.

## Kualitas dan panas

Pilihannya ada di Atur kamar. `Otomatis` memilih Hemat atau Sedang, dan turun satu tingkat saat memakai baterai. `Tinggi` hanya aktif kalau dipilih sendiri.

Semua mode berjalan 60 fps; bedanya hanya resolusi dan kehalusan bayangan/blur.

| Mode | Waktu GPU per frame | Beban GPU di 60 fps |
| --- | --- | --- |
| Hemat | 2,4-2,8 ms | 15-17% |
| Sedang | 6,3-7,2 ms | 38-43% |
| Tinggi | 12-13,5 ms | 73-81% |

Diukur di M4 Pro pada 1512x900 @2x. Perangkat lain akan berbeda. Semua angka diatur di `QUALITY` dalam `src/render/pipeline.ts`.

Kalau menambah model glTF: hindari material `transmission` (kaca tembus pandang). Satu saja membuat three.js menggambar seluruh kamar dua kali tiap frame.

## Aset

Model dan tekstur di `public/` dari [Poly Haven](https://polyhaven.com) (CC0).
