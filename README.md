# Cozy Watch

Tempat virtual yang nyaman untuk nonton YouTube. Three.js + Vite + TypeScript.

Ada tiga tempat, dipilih lewat tombol **Ke ...** atau di panel Atur:

- **Kamar senja**: monitor di meja dekat jendela, sore sampai malam.
- **Teras hujan**: duduk di teras dengan laptop di pangkuan, hujan dan sesekali geluduk. Waktunya Pagi, Sore, Senja, atau Malam.
- **Tenda danau**: rebahan berselimut di dalam tenda, tablet di atas peti kayu, api unggun dan danau berkabut di luar. Pintu tendanya bisa dibuka dan ditutup. Waktunya Pagi, Sore, Senja, atau Malam.

Hanya satu tempat yang dimuat. Saat pindah, tempat lama dilepas dari memori dan video tetap jalan.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # hasil di dist/
```

## Cara pakai

- **Putar video**: tempel link di panel, tekan Ctrl/Cmd+V di mana saja, atau seret link ke halaman. Mendukung `watch`, `youtu.be`, `shorts`, `live`, playlist, dan `?t=`.
- **Hujan**: tombol Hujan di bawah, derasnya diatur di Atur kamar. **Ke jendela** memindahkan kursi ke dekat kaca.
- **Klik benda di kamar**: monitor (nonton dari dekat), lampu, kisi jendela, jam weker (majukan waktu), boombox (suara kamar), tombol power.
- **Di teras**: klik laptop untuk nonton dari dekat, geser layar untuk menengok. Hujan, geluduk, lampu gantung, dan angin diatur di Atur teras.
- **Di tenda**: klik pintu tenda (atau tombol **Tutup pintu**) untuk membuka dan menutupnya, klik tablet untuk nonton dari dekat. Lebar bukaan, lampu tumblr, api unggun, dan angin diatur di Atur tenda. Suara luar teredam saat pintu tertutup.
- **Saat menonton**: spasi = putar/jeda, panah = maju/mundur 10 detik, M = bisukan, F = layar penuh, Esc = mundur. Tombol **Layar penuh** juga selalu ada di pojok kanan atas.
- **Di HP**: tiga tombol di kamar (Putar video, Atur kamar, Layar penuh) dan dua saat menonton (putar/jeda, Layar penuh); semuanya hilang sendiri dan muncul lagi dengan satu sentuhan. Layar penuh memutar video jadi miring. Tombol atau gestur kembali mundur satu langkah di dalam kamar. Di iPhone, bar Safari hanya hilang bila situsnya dibuka lewat **Bagikan > Tambah ke Layar Utama**.

## Peta kode

| Bagian | File |
| --- | --- |
| Setelan, video, pindah tempat | `src/main.ts`, `src/maps/world.ts` |
| Kamar: perakitan adegan | `src/maps/kamar.ts` |
| Teras: perakitan adegan, kamera | `src/maps/teras/index.ts` |
| Teras: warna per jam | `src/maps/teras/waktu.ts` |
| Teras: cahaya, bangunan, tirai, kaca | `src/maps/teras/light.ts`, `src/maps/teras/terrace.ts` |
| Teras: hujan, geluduk | `src/maps/teras/rain.ts`, `src/maps/teras/storm.ts` |
| Teras: langit, hutan, pohon, dahan yang masuk ke teras, bunga | `src/maps/teras/backdrop.ts`, `pohon.ts`, `ranting.ts`, `plants.ts` |
| Teras: laptop, selimut, cangkir | `src/maps/teras/lap.ts` |
| Tenda: perakitan adegan, warna per jam | `src/maps/tenda/index.ts`, `waktu.ts` |
| Tenda: cahaya, kanvas dan pintu, lampu tumblr | `src/maps/tenda/cahaya.ts`, `kain.ts`, `lampu.ts` |
| Tenda: selimut, peti, tablet | `src/maps/tenda/isi.ts` |
| Tenda: danau, gunung, pohon, api unggun | `src/maps/tenda/luar.ts` |
| Tenda: berkas cahaya dan debu | `src/maps/tenda/sinar.ts` |
| Tenda: simulasi kain pintu dan selimut (dijalankan manual) | `tools/kain.mjs` |
| Dipakai bersama teras dan tenda: kamera duduk, layar, pemuat model | `src/maps/duduk.ts`, `layar.ts`, `umum.ts` |
| Cahaya matahari (jendela, kisi, tirai, daun, bayangan) | `src/core/glsl.ts`, `src/render/keylight.ts` |
| Kamar: warna per jam (sore sampai malam) | `src/core/daytime.ts` |
| Pipeline render (SSGI/AO, god rays, bokeh, bloom, grade film) | `src/render/pipeline.ts` |
| Kamar, komputer, benda, pohon di luar | `src/world/` |
| Air di kaca: tetes, penyatuan, aliran, jejak | `src/world/glass.ts` (simulasi), `src/world/rain.ts` (tampilan kaca, garis hujan, cipratan daun) |
| Pemutar YouTube, cahaya layar, suara kamar | `src/media/` |
| Panel dan kontrol, daftar kaset bawaan (`TAPES`) | `src/ui/ui.ts` |

Video adalah iframe YouTube asli yang diposisikan 3D di belakang kanvas; kanvas transparan tepat di area layar.

## Kualitas dan panas

Pilihannya ada di Atur kamar. `Otomatis` memilih Hemat atau Sedang, dan turun satu tingkat saat memakai baterai. `Tinggi` hanya aktif kalau dipilih sendiri.

Semua mode berjalan 60 fps; bedanya hanya resolusi dan kehalusan bayangan/blur.

Waktu GPU per frame. Batas untuk 60 fps adalah 16,7 ms:

| Mode | Kamar | Teras, duduk | Teras, nonton dari dekat | Tenda, duduk | Tenda, nonton dari dekat |
| --- | --- | --- | --- | --- | --- |
| Hemat | 2,4-2,8 ms | 3,0 ms | 4,2 ms | 3,2 ms | 3,1 ms |
| Sedang | 6,3-7,2 ms | 6,8 ms | 8,7 ms | 7,4 ms | 6,7 ms |
| Tinggi | 12-13,5 ms | 11,2 ms | 15,7 ms | 10,3 ms | 9,9 ms |

Diukur di M4 Pro pada 1512x900 @2x. Perangkat lain akan berbeda. Angkanya diatur di `QUALITY` dalam `src/render/pipeline.ts` (kamar), `src/maps/teras/renderer.ts` (teras), dan `src/maps/tenda/renderer.ts` (tenda). Chrome membatasi semua halaman ke 30 fps saat Penghemat Energi aktif, biasanya waktu baterai lemah.

Kalau menambah model glTF: hindari material `transmission` (kaca tembus pandang). Satu saja membuat three.js menggambar seluruh kamar dua kali tiap frame.

## Aset

Semua model, tekstur, dan foto lingkungan di `public/` dari [Poly Haven](https://polyhaven.com) (CC0). Pohon terdekat (`ranting.glb`) adalah potongan model 3D `tree_small_02`; pohon di belakangnya gambar datar yang dibuat dari model `tree_small_02`, `island_tree_02`, dan `jacaranda_tree`; ruang di balik kaca adalah potongan `lythwood_lounge`. Pohon di tenda dibuat dari `fir_tree_01` dan `pine_tree_01`.
