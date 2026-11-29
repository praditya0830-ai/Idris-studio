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
| D — Studio memakai worker | **selesai**: tab 3D FEA, angka dari worker, badge dari `/capabilities`, tombol abu-abu dengan alasan, cold start + Cancel, **fixture dari respons asli + spec Playwright + screenshot** | #74 (`studio/fea3d-panel`) | Engine belum men-deploy worker, jadi worker dijalankan lokal (CalculiX 2.20 + gmsh 4.8.4, gate on) dan jawabannya direkam lewat `fea3d.py` engine; lihat bagian D di bawah |

### Perintah Studio (Bagian 1–6)

| Bagian | Status | Alasan |
|---|---|---|
| 1 — Modal / Frequency lifecycle | **selesai** | #76: `modalPhase` idle/running/done/failed/cancelled, Cancel + AbortController, abort saat panel ditutup, durasi `performance.now()` disimpan untuk sukses/gagal/batal |
| 2 — Manage → Report | **selesai** | #76: laporan dibuat lokal di browser dari angka kernel (bukan `POST /report/part`, yang jawabannya tidak memuat volume/massa) |
| 3 — Checks yang basi | **selesai** | #76: `feaResultState` fresh/stale per geometri dan beban, menampilkan "4 min ago" atau "out of date · run Part Stress again" |
| 4 — sisa tombol (mk1, gb, no, chip Mark 1) | **selesai** | #76: 144 tombol → **138 `on`, 6 `no`**, 0 `mk1`, 0 `gb`; yang tetap abu-abu: Thickness Analysis, Thermal (3D), Topology Optimisation, CFD, CFD (3D), Drop Test — masing-masing dengan alasan |
| 5 — rebase 14 PR (#45–#58) + #8 | **tidak perlu** | GitHub API menunjukkan #8 dan #45–#58 **semua sudah closed/merged**; tidak ada yang tersisa untuk di-rebase |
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
| `node --test tests/*.test.mjs` (branch #74, Studio) | 35 file, 35 pass, 0 fail (17,9 s) |
| `node --test tests/*.test.mjs` (branch #76, Studio) | 38 pass, 0 fail |
| `pytest tests/test_gear_pair_bending.py tests/test_review_and_gear.py tests/test_gear_report.py` (branch #46, solver) | 25 passed (11,2 s) |
| `node tests/fea3d.spec.mjs` setara, dijalankan di Chromium Playwright 1366×768 dan 1280×800 | panel mencetak 1,44 MPa / 0,000283 mm / 162,99 dan 80,0 / 79,3 / 0,7 °C dari fixture worker asli |

## Daftar PR yang ditutup

Tidak ada PR yang ditutup di sesi ini.

## Tombol yang tetap abu-abu dan alasannya

Di branch #76 statusnya: **144 tombol → 138 `on`, 6 `no`**, 0 `mk1`, 0 `gb`.
Yang tetap abu-abu dan alasannya:

| Tombol | Alasan |
|---|---|
| Thickness Analysis | tidak ada handler di build ini |
| Thermal (3D) | worker-nya ada (#43) tetapi belum ter-deploy; panel 3D FEA punya jalurnya sendiri |
| Topology Optimisation | `topology_simp_3d` belum ada di worker (`analyses.topology.available=false`) |
| CFD, CFD (3D) | bukan CalculiX; butuh OpenFOAM (`analyses.cfd_3d.reason`) |
| Drop Test | `drop_test` belum ada di worker |

Insert, Move, Standard Parts, Auto Assembly, Interference, Design for Manufacturing,
Calculators dan Buckling sekarang `on` dan menunjuk handler-nya (`tests/s27`).

## Yang belum selesai dan kenapa

**Bagian 1–4 perintah Studio selesai di #76**, dengan tes node dan pemeriksaan
browser (silinder Ø20 × 12, Cancel, solver gagal, Checks basi, unduhan report).
**Bagian 5 tidak perlu:** #8 dan #45–#58 sudah merged seluruhnya.

**Bagian D sudah diuji di browser, tetapi belum terhadap worker yang ter-deploy.**
Engine yang hidup masih menjawab `GET /fea3d/capabilities` dengan
`{"deployed":false,"reason":"the FEA worker is not deployed yet"}`. Karena itu
worker dijalankan di mesin ini (CalculiX 2.20 + gmsh 4.8.4 native, gate benchmark
on) dan jawabannya direkam lewat `fea3d.py` milik engine, bukan mock. Tiga fixture
hasilnya ada di `tests/fixtures/fea3d/` pada #74:

| Berkas | Permintaan | Jawaban worker |
|---|---|---|
| `capabilities.json` | `GET /fea3d/capabilities` | `deployed:true`; static 3/3 benchmark lulus, thermal 5/5 lulus |
| `static.json` | kotak 60 × 40 × 20 mm, C3D10 5 mm, 1 MPa | **1,4418 MPa, 0,000283 mm, SF 162,99**, equilibrium 0,000 %, 2041 elemen, 1,47 s, convergence tidak konvergen (15,79 %) |
| `thermal.json` | kotak sama, 80 °C + film 10 W/m²K ke 20 °C | **80,0 / 79,285 / 0,7115 °C**, energy balance 0,000 %, 0,39 s |

Dengan fixture itu, spec browser mencetak di panel: `worker online · v0.1.0 ·
ccx 2.20 · gmsh 4.8.4`, kedua analisis `validated` beserta tabel benchmark,
**1,44 MPa / 0,000283 mm / 162,99** dengan equilibrium pass, dan thermal
**80,0 / 79,3 / 0,7 °C**. Screenshot: `docs/s30-fea3d-static-1366.png`,
`docs/s30-fea3d-thermal-1366.png`, `docs/s30-fea3d-static-1280.png`.

Bug yang ketemu saat itu: perpindahan 0,000283 mm tercetak **"0.000 mm"** —
terbaca seperti nol. Sekarang nilai di bawah 0,01 mm memakai tiga angka penting.

Batas yang tetap ada dan tidak diklaim selesai:

- **Worker belum ter-deploy**, jadi belum ada bukti terhadap deployment sungguhan
  maupun terhadap cold start container.
- **Tab 3D FEA menyelesaikan mesh varian desain**, bukan part gambar tangan;
  dengan part terbuka panel menulis "No model on screen yet". Spec memakai satu
  mesh varian 60 × 40 × 20 mm sebagai jembatan, sisa jalurnya asli. Kalau part
  terbuka juga harus bisa di-solve, itu perubahan perilaku tersendiri dan belum
  dikerjakan.

**Pekerjaan lama yang menggantung sekarang sudah jadi PR:** branch
`solver/gear-bending` (rating ISO 6336-3, ditambah pengecekan ulang dan laporan)
ada di **#46**; tes `pytest` ketiga berkasnya 25 lulus. Batasnya ditulis di badan
PR: Annex A S_F belum diklaim.

## Urutan merge yang disarankan

1. **#44** (solver, gate static) — harus lebih dulu: #74 mengirim tekanan positif
   yang hanya benar setelah #44.
2. **#43** (solver, thermal 3D) — memuat perubahan `mesh.py` yang sama dengan #44.
3. **#46** (solver, gear bending ISO 6336-3) — repo `Idris-ai`, tidak menyentuh
   `mesh.py`.
4. **#74** (Studio, panel 3D FEA + fixture/spec).
5. **#76** (Studio, Bagian 1–4).
6. **#75 / laporan ini**.

Deploy mengikuti `fea_worker/DEPLOY.md` yang sudah di main, setelah #44 dan #43
di-merge. Panel 3D di #74 tidak perlu worker hidup untuk tampil: tanpa worker,
tombolnya abu-abu dengan alasan dari `/capabilities`.

## PR yang terbuka di akhir sesi

| PR | Repo | Isi |
|---|---|---|
| #44 | Idris-ai | gate static pada toleransi yang diminta + benchmark akar kantilever |
| #43 | Idris-ai | thermal 3D steady + lima benchmark |
| #46 | Idris-ai | gear pair bending ISO 6336-3 |
| #74 | Idris-studio | tab 3D FEA + fixture worker asli + spec + screenshot |
| #76 | Idris-studio | Studio Bagian 1–4 |
| #75 | Idris-studio | laporan ini |
