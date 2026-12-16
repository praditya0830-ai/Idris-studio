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

Hasil: **20/20 lulus, 0 timeout, semua `ALL PASS`**.

- Median: **5,69 s**
- Maksimum: **7,44 s**
- Minimum: **5,21 s**

| run | waktu (s) | hasil |
|---:|---:|---|
| 1 | 6,27 | ALL PASS |
| 2 | 6,09 | ALL PASS |
| 3 | 6,20 | ALL PASS |
| 4 | 6,75 | ALL PASS |
| 5 | 6,97 | ALL PASS |
| 6 | 7,44 | ALL PASS |
| 7 | 6,10 | ALL PASS |
| 8 | 5,73 | ALL PASS |
| 9 | 5,54 | ALL PASS |
| 10 | 5,31 | ALL PASS |
| 11 | 5,24 | ALL PASS |
| 12 | 5,59 | ALL PASS |
| 13 | 5,45 | ALL PASS |
| 14 | 5,33 | ALL PASS |
| 15 | 5,21 | ALL PASS |
| 16 | 5,48 | ALL PASS |
| 17 | 5,66 | ALL PASS |
| 18 | 5,60 | ALL PASS |
| 19 | 6,07 | ALL PASS |
| 20 | 6,15 | ALL PASS |
