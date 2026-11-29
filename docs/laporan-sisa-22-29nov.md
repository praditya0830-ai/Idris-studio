# Laporan sisa pekerjaan, 29 Nov 2026

Dua perintah dikerjakan di sesi ini:

1. `perintah-freebuff-fea-sisa-fase2-3-deploy.md` — sisa FEA worker (Bagian A–D).
2. `perintah-freebuff-sisa-modal-report-checks.md` — sisa pekerjaan Studio (Bagian 1–6).

Laporan ini menulis apa yang benar-benar dikerjakan, dengan angka dari tes yang
dijalankan di sesi ini, dan apa yang belum. Bagian yang belum tidak ditulis
seolah selesai.

## Lingkungan

| Hal | Nilai |
|---|---|
| Repo solver | `praditya0830-ai/Idris-ai`, main `4535a8e` |
| Repo Studio | `praditya0830-ai/Idris-studio`, main `fd35e16` |
| CalculiX | 2.20 (paket Debian bookworm, diekstrak lokal; sama dengan yang dipasang `fea_worker/Dockerfile`) |
| gmsh | 4.8.4 (Debian) untuk Python API, 4.15.2 untuk versi yang dilaporkan container |
| Python / NumPy | 3.12.3 / 2.5.5, `pip install --break-system-packages` (PEP 668) |
| Node | v24.22.1 |
| Docker | **tidak tersedia di mesin ini** |
| Tanggal | 29 Nov 2026 |

Docker tidak ada, jadi **tidak ada `docker run`** di sesi ini. Semua angka FEA
berasal dari CalculiX native dengan paket yang sama dengan isi image. Image size
dan detik CPU cold start di container sungguhan **belum diukur**.

## Tabel per bagian

### Perintah FEA worker

| Bagian | Status | PR | Bukti |
|---|---|---|---|
| A — toleransi gate + benchmark akar kantilever | **selesai**, gate hijau | #44 (`solver/fea-gate-tolerances`) | 4 kasus di bawah toleransi baru; 46 tes lulus |
| B — thermal 3D steady | **selesai** (ditambah dua kasus yang diminta) | #43 (`solver/fea-worker-2`) | 5 kasus gate; 65 tes lulus |
| C — panduan deploy | **sudah masuk main lewat #45**; tidak dikerjakan ulang | #45 (merged) | `fea_worker/DEPLOY.md` di main |
| D — Studio memakai worker | **sebagian**: tab 3D FEA ada, angka dari worker, badge dari `/capabilities`, tombol abu-abu dengan alasan, cold start + Cancel | #74 (`studio/fea3d-panel`) | 34 file tes Studio lulus; **belum** diuji di browser |

### Perintah Studio (Bagian 1–6)

| Bagian | Status | Alasan |
|---|---|---|
| 1 — Modal / Frequency lifecycle | **belum** | lihat "Yang belum" |
| 2 — Manage → Report | **belum** | lihat "Yang belum" |
| 3 — Checks yang basi | **belum** | lihat "Yang belum" |
| 4 — sisa tombol (mk1, gb, no, chip Mark 1) | **belum** | lihat "Yang belum" |
| 5 — rebase 14 PR (#45–#58) + #8 | **belum** | lihat "Yang belum" |
| 6 — laporan ini | **selesai** | dokumen ini |

## Angka gate static (Bagian A)

Diukur dengan CalculiX 2.20 + gmsh 4.8.4, tet orde dua:

| Kasus | Referensi | Terukur | Galat | Toleransi | Hasil | Elemen | Waktu |
|---|---|---|---|---|---|---|---|
| `cantilever_tip_deflection` | 1,9048 mm | 1,9018 mm | 0,155 % | 2 % | lulus | 434 | 0,1 s |
| `cantilever_root_stress` (baru, x = L/2) | 300,0 MPa | 299,15 MPa | 0,284 % | 3 % | lulus | 2359 | 0,7 s |
| `bar_tension_stress` | 100,0 MPa | 99,9898 MPa | 0,010 % | 0,5 % | lulus | 434 | 0,1 s |
| `nafems_le10` (σ_yy di D, permukaan atas) | −5,38 MPa | −5,4408 MPa | 1,129 % | 3 % | lulus | 6382 | 2,3 s |

Dua bug model yang ditemukan saat mengetatkan toleransi:

1. **LE10 tidak mengklep muka luar BCB'C'** dan membaca D di tengah tebal
   (−5,84 MPa, 8,6 %, itulah sebabnya toleransi 10 % dulu lolos). Dengan kondisi
   batas NAFEMS yang benar dan D di (2000, 0, 600), hasilnya −5,44 MPa — sama
   dengan hasil C3D10 coarse Abaqus (+1,15 %) untuk referensi yang sama.
2. **Tekanan positif menarik muka**, bukan mendorongnya. Sekarang `−p·A·n`,
   konvensi `*DLOAD P`. PR #74 di Studio ikut disesuaikan supaya mengirim
   tekanan positif; kalau hanya salah satu yang di-merge, arah beban jadi salah.

## Angka gate thermal (Bagian B)

| Kasus | Referensi | Terukur | Galat | Toleransi | Hasil | Elemen | Waktu |
|---|---|---|---|---|---|---|---|
| `wall_two_films` (h 25 → 100 °C, h 10 → 20 °C) | 77,4648 °C | 77,4648 °C | 0,000 % | 1 % | lulus | 434 | 0,2 s |
| `fin_rod_tip_temperature` (sirip batang, ujung konveksi) | 59,6133 °C | 60,7400 °C | 1,890 % | 2 % | lulus | 3573 | 0,5 s |
| `wall_conduction_midpoint` | 50,0 °C | 50,0 °C | 0,000 % | 2 % | lulus | 434 | 0,1 s |
| `wall_film_surface_temperature` | 33,3333 °C | 33,3333 °C | 0,000 % | 3 % | lulus | 434 | 0,1 s |
| `wall_heat_flux` | 20,0 °C | 20,0 °C | 0,000 % | 3 % | lulus | 434 | 0,1 s |

Galat sirip 1,89 % hampir seluruhnya berasal dari bentuk referensinya sendiri:
Incropera Tabel 3.4 kasus A memakai panjang terkoreksi `Lc = L + t/2`, sedangkan
mesh menyelesaikan konveksi ujung yang sebenarnya.

Yang ditambahkan ke endpoint thermal di PR #43: skema `conditions`
(`temperature` / `heat_flux` / `convection`), tabel korelasi Incropera Tabel 1.1
(geometric mean, sama dengan `solvers/thermal_lumped.py`, sumber ikut di jawaban),
`material.source`, dan `fidelity` di jawaban.

## Tes yang dijalankan

| Perintah | Hasil |
|---|---|
| `pytest tests/test_fea_benchmarks.py tests/test_fea_static.py tests/test_fea_worker.py tests/test_fea3d_client.py` (branch #44) | 46 passed |
| `pytest tests/test_fea_thermal.py tests/test_fea_worker.py tests/test_fea_static.py tests/test_fea3d_client.py` (branch #43) | 65 passed |
| `node --test tests/*.test.mjs` (branch #74, Studio) | 34 file, 34 pass, 0 fail |

## Daftar PR yang ditutup

Tidak ada PR yang ditutup di sesi ini.

## Tombol yang tetap abu-abu dan alasannya

Tidak ada perubahan status tombol di sesi ini (Bagian 4 belum dikerjakan).
Status di main `fd35e16` tetap: 130 `on`, 4 `mk1`, 2 `gb`, 8 `no`. Alasan untuk
yang tetap abu-abu belum ditulis ulang, karena penulisan ulang itu bagian dari
Bagian 4 yang belum dikerjakan.

## Yang belum selesai dan kenapa

**Bagian 1–5 perintah Studio belum dikerjakan.** Bukan karena tidak bisa, tetapi
karena sesi ini kehabisan ruang setelah Bagian A, B, dan D, dan mengubah
`index.html` (17 ribu baris) untuk lifecycle Modal, Report, keadaan basi Checks,
dan 14 rebase PR tanpa tes klik nyata akan melanggar aturan "jangan menulis
selesai tanpa bukti". Rinciannya:

- **Bagian 1 (Modal)** butuh reproduksi dulu (silinder Ø20 × 12, catat status dan
  durasi request ke solver). Mesin ini tidak menjalankan engine + browser
  bersama, jadi reproduksi dan Playwright yang diminta tidak bisa dilakukan.
- **Bagian 2 (Report)** butuh angka kernel (volume 3769,91 mm³) dan unduhan; bisa
  dikerjakan, tetapi belum.
- **Bagian 3 (Checks basi)** butuh model data hasil (sumber, waktu, versi
  geometri, kondisi beban). `state.last` saat ini hanya menyimpan `sf`, `p995`,
  `vmax`, `dmax`, `df`, `key`, `label`.
- **Bagian 4 (tombol)** butuh kaitan `buckling_beam`, `dfm_part`, dan
  `GET /solvers` per tombol.
- **Bagian 5 (rebase 14 PR)** butuh menyelesaikan konflik `index.html` satu per
  satu dan menjalankan tes per PR; 14 PR tidak muat di sesi ini.

**Bagian D juga belum diuji di browser.** Panel 3D FEA ada dan tes node lulus,
tetapi belum ada fixture dari respons asli `/fea3d/capabilities`, `/fea3d/static`,
`/fea3d/thermal`, belum ada spec Playwright 1366×768 / 1280×800, dan belum ada
screenshot kontur dari worker sungguhan. Semua itu diminta perintah Bagian D dan
belum ada. Jangan menganggap panel itu terbukti bekerja sebelum itu dijalankan
dengan worker yang hidup.

**Pekerjaan lama yang masih menggantung:** branch `solver/gear-bending` (rating
ISO 6336-3) belum pernah di-push dan PR-nya belum ada. Patch-nya masih ada di
workspace sesi sebelumnya (`solver-gear-bending.patch`); Studio-nya sudah masuk
main lewat #73. Itu tidak dikerjakan di sesi ini.

## Urutan merge yang disarankan

1. **#44** (solver, gate static) — harus lebih dulu: #74 mengirim tekanan
   positif yang hanya benar setelah #44.
2. **#43** (solver, thermal 3D) — berdasarkan main, memuat #44 juga bila di-rebase
   belakangan; tidak ada konflik fungsional dengan #44 selain `mesh.py` yang
   keduanya menyentuh (perubahan yang sama).
3. **#74** (Studio, panel 3D FEA).
4. **#75 / laporan ini**.

Deploy mengikuti `fea_worker/DEPLOY.md` yang sudah di main, setelah #44 dan #43
di-merge. Panel 3D di #74 tidak perlu worker hidup untuk tampil: tanpa worker,
tombolnya abu-abu dengan alasan dari `/capabilities`.
