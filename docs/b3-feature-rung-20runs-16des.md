# `b3-feature-rung` stabil (F3, 16 Des 2026)

CI Studio #142 merah dua kali dengan sebab yang sama: `page.waitForSelector('#treeBadge [data-tree-badge="features"]')`
timeout 90 s (`run finished without an exception`). Kode yang sama hijau di #140, #143, dan #144, jadi masalahnya
stabilitas spec/runner.

## Penyebab yang ditemukan

Perbaikan #123 (`studio/b3-stable-read`) sudah membuat caption memakai `liveRun.total` dan spec merekam caption
dengan `MutationObserver`, lalu menunggu pohon stabil. Yang tersisa adalah race startup yang sama dengan yang
ditemukan L6 untuk `ai-code-step`:

- Halaman mulai di Home. `storeInit().finally()` memanggil `goHome()` lalu
  `setTimeout(() => $('#homeAsk').focus(), 60)`.
- Spec lama membuka `BASE` tanpa `?ws`, langsung mengisi `#inp` dan menekan Enter. Bila timer fokus Home jatuh di
  antara isi dan Enter, pesan tidak terkirim, badge fitur tidak pernah muncul, dan penantian badge berakhir timeout.
- Selain itu spec masih memakai loop waktu `sleep(140)` untuk menunggu caption live mencapai langkah 3.

## Perubahan spec (tanpa memperlonggar assertion)

- Buka deep link `?ws` (cara yang sudah didokumentasikan halaman dan dipakai L6) dan tunggu keadaan siap
  `window.__idris && #inp && !body.at-home` sebelum mengetik.
- Ganti `waitForSelector` badge + penantian lama dengan `waitForFunction` pada keadaan stabil: badge fitur ada,
  enam baris pohon ada, dan `#doneMark` menyatakan satu rebuild selesai.
- Ganti loop `sleep(140)` dengan `waitForFunction` pada keadaan yang dicatat `MutationObserver`: caption mencapai
  langkah 3, atau replay live sudah selesai. Tidak ada `sleep` tetap yang menentukan hasil.
- Tunggu tombol Skip ada (atau replay sudah selesai), klik Skip, lalu tunggu keadaan akhir yang stabil: `#liveBox`
  hilang, keenam baris terlihat, dan tidak ada status `working`.
- Semua assertion lama tetap: badge, enam baris urut solver, semua caption `/6`, jumlah baris = langkah, langkah
  bertahap, sumber caption, mulai di `Step 1/6`, volume 74.76 cm³, edit tebal 8 → 10 menjadi 93.46 cm³, badge tetap
  features, tanpa page error.

## Bukti 20 run lokal berturut-turut

Perintah (Chromium dari Playwright, server lokal `python3 -m http.server 3080` di worktree F3):

```sh
for i in $(seq 1 20); do
  node tests/b3-feature-rung.spec.mjs
done
```

Hasil pada head final setelah merge `main` (termasuk #147–#151): **20/20 lulus, 0 timeout, semua `ALL PASS`**.

- Median: **6,15 s** (6,152 s)
- Maksimum: **8,31 s** (8,313 s)
- Minimum: **5,25 s** (5,253 s)

| run | waktu (s) | hasil |
|---:|---:|---|
| 1 | 5,25 | ALL PASS |
| 2 | 5,49 | ALL PASS |
| 3 | 5,42 | ALL PASS |
| 4 | 6,48 | ALL PASS |
| 5 | 8,31 | ALL PASS |
| 6 | 8,31 | ALL PASS |
| 7 | 7,65 | ALL PASS |
| 8 | 7,59 | ALL PASS |
| 9 | 7,69 | ALL PASS |
| 10 | 6,93 | ALL PASS |
| 11 | 6,68 | ALL PASS |
| 12 | 6,68 | ALL PASS |
| 13 | 6,85 | ALL PASS |
| 14 | 5,80 | ALL PASS |
| 15 | 5,82 | ALL PASS |
| 16 | 5,51 | ALL PASS |
| 17 | 5,45 | ALL PASS |
| 18 | 5,55 | ALL PASS |
| 19 | 5,62 | ALL PASS |
| 20 | 5,30 | ALL PASS |
