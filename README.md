# MultiRute — Navigasi Multi Tujuan

Aplikasi web untuk memilih **satu titik awal** dan **beberapa titik tujuan** di peta, lalu menampilkan rute yang harus ditempuh, mirip fitur multi-tujuan pada Grab/Gojek.

- **Peta:** OpenStreetMap + [Leaflet](https://leafletjs.com/) (gratis, tanpa API key)
- **Rute jalan:** [OSRM](https://project-osrm.org/) demo server (`/route` dan `/table`)
- **Pencarian tempat:** Nominatim (OpenStreetMap)
- **Stack:** HTML + CSS + JavaScript murni, **tanpa build step**, tanpa dependensi npm

## Menjalankan

```bash
git clone <url-repo-anda>
cd multi-rute
python3 -m http.server 8000      # atau: npx serve .
# buka http://localhost:8000
```

Bisa juga langsung membuka `index.html` (butuh internet untuk tile peta, Leaflet CDN, OSRM, dan Nominatim).
Untuk deploy gratis: *Settings → Pages → Deploy from branch → `main` / root* di GitHub.

Tes logika algoritma: `node test/algo.test.js`

## Simulasi interaktif

Buka **[`docs/simulasi.html`](docs/simulasi.html)** (berdiri sendiri, tanpa internet). Dua kanvas berdampingan menjalankan *Sesuai Urutan* dan *Greedy* pada titik yang sama:

- tombol **Langkah** / **Putar otomatis** menjalankan keputusan satu per satu,
- pada Greedy, garis putus-putus menunjukkan jarak ke semua kandidat dan yang terpilih (hijau),
- klik area kosong = tambah tujuan, seret titik = pindah, klik kanan titik = hapus, 🎲 = acak.

Setelah semua titik dikunjungi, panel membandingkan total jarak kedua cara.

## Cara memakai aplikasi

1. Klik peta (atau cari tempat) untuk menaruh **titik awal (A)**. Klik berikutnya menambah **tujuan**. Marker bisa diseret.
2. Atur urutan tujuan dengan tombol ▲ ▼ atau hapus dengan ✕ (tombol **Contoh Jakarta** mengisi data contoh).
3. Pilih cara menjalankan rute dan ukuran jarak, lalu **Hitung Rute**.
4. Hasil: garis rute berwarna per ruas, urutan kunjungan bernomor pada marker, jarak tiap ruas, dan total.
5. Ekstra: **▶ Simulasi perjalanan** (mobil bergerak menyusuri rute) dan **◢ Tampilan 3D** (peta dimiringkan dengan perspektif).

## Template rute

- **Contoh Jakarta** — Stasiun Gambir → 4 tujuan acak (untuk membandingkan Urutan vs Greedy).
- **Template Lumajang → Tumpak Sewu** — Stasiun Lumajang → *stop* Alun-Alun Lumajang → Air Terjun Tumpak Sewu. Mode otomatis diset **Sesuai urutan** agar stop di Alun-Alun tidak terlewat. Koordinat stasiun & alun-alun adalah perkiraan (geser marker jika kurang pas).

## Dua cara menjalankan rute

### 1. Sesuai Urutan
Tujuan dikunjungi persis seperti urutan daftar: A → 1 → 2 → … → n.

### 2. Otomatis (Greedy / *Nearest Neighbour*)
Urutan input diabaikan. Algoritma:

```
posisi ← titik awal
selama masih ada tujuan belum dikunjungi:
    pilih tujuan belum dikunjungi dengan jarak terkecil dari posisi
    kunjungi, tandai, posisi ← tujuan itu
```

- **Kompleksitas:** O(n²) — tiap dari n langkah memindai sisa kandidat.
- **Bukan optimal.** Greedy hanya melihat langkah terdekat, bukan total. Contoh tandingan ada di `test/algo.test.js` (kasus 5). Mencari urutan terpendek sejati adalah *Traveling Salesman Problem* (NP-hard); soal ini memang meminta heuristik greedy.
- **Tie-break:** bila dua kandidat berjarak sama, dipilih yang lebih dulu diinput (deterministik).
- Panel **“Mengapa urutan ini?”** menampilkan semua kandidat dan jaraknya di tiap langkah.

### Ukuran “jarak”
| Pilihan | Dipakai untuk |
|---|---|
| **Jarak jalan (OSRM)** | Matriks jarak Greedy (`/table`) dan rute/jarak tiap ruas (`/route`) — mengikuti jalan nyata |
| **Garis lurus (Haversine)** | Matriks Greedy dan ruas digambar lurus; tanpa layanan rute |

Jika OSRM tidak bisa dijangkau, aplikasi otomatis turun ke garis lurus dan memberi peringatan kuning (tidak crash).

## Struktur kode

```
index.html          kerangka halaman (panel kiri + peta)
css/style.css       tema gelap, responsif, mode 3D
js/algo.js          LOGIKA MURNI: haversine, urutan, greedy, panjang jalur (bisa dites di Node)
js/app.js           UI, peta Leaflet, pemanggilan OSRM/Nominatim, render hasil, animasi
docs/simulasi.html  simulasi interaktif algoritma (kanvas, tanpa jaringan)
test/algo.test.js   tes otomatis algoritma
```

### Penjelasan `js/algo.js`
- `haversine(a,b)` — jarak lingkaran-besar antar dua koordinat: `2R·asin(√(sin²(Δφ/2)+cosφ₁·cosφ₂·sin²(Δλ/2)))`, R = 6371 km.
- `haversineMatrix(points)` — matriks N×N; indeks 0 = titik awal.
- `sequentialOrder(n)` — `[1..n]`.
- `greedyOrder(M)` — implementasi pseudocode di atas, mengembalikan `order` dan `steps` (kandidat tiap langkah, untuk penjelasan di UI).
- `pathLength(M, order)` — total jarak sebuah urutan (dipakai tes).

### Penjelasan `js/app.js` (alur)
1. **State** `S` menyimpan titik awal, daftar tujuan, marker, dan lapisan rute. Setiap perubahan titik memanggil `invalidate()` → hapus rute lama, sinkronkan marker, render ulang daftar.
2. **`compute()`**: (a) tentukan urutan — `sequentialOrder` atau `greedyOrder(M)` dengan `M` dari `roadMatrix()` / `haversineMatrix()`; (b) panggil `roadRoute()` satu kali untuk seluruh titik berurutan (OSRM mengembalikan `legs` berisi jarak dan geometri tiap ruas); (c) `render()`.
3. **`render()`** menggambar polyline berwarna per ruas, menomori ulang marker sesuai urutan kunjungan, mengisi daftar ruas + total, dan panel alasan Greedy.
4. **`play()`**: menggabungkan geometri semua ruas, menghitung panjang kumulatif, lalu `requestAnimationFrame` menginterpolasi posisi mobil berdasarkan jarak tempuh; marker tujuan meredup saat dicapai.
5. **Tampilan 3D**: CSS `perspective` + `rotateX` pada kontainer peta. Ini efek visual murni (bukan render 3D bangunan); marker ikut miring.

## Batasan yang diketahui
- OSRM *demo server* untuk pemakaian ringan/pembelajaran, ada batas laju dan jumlah titik; untuk produksi gunakan server sendiri.
- Nominatim membatasi ±1 permintaan/detik; pencarian dilakukan hanya saat tombol/Enter ditekan.
- Rute hanya untuk mobil (`driving`) dan tidak mempertimbangkan lalu lintas atau jalan satu arah selain yang ada di data OSRM.
- Greedy heuristik, tidak menjamin rute terpendek.

## Atribusi
Data peta © kontributor [OpenStreetMap](https://www.openstreetmap.org/copyright). Leaflet © Vladimir Agafonkin (BSD-2).
