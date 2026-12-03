# Cek SK Posyandu — DPMPD Kabupaten Tangerang

Aplikasi web untuk operator desa/kelurahan mengecek **SK Tim Pembina Posyandu** dan **SK Kepengurusan Posyandu** **sebelum** dikirim ke PIC. Hasilnya berupa daftar temuan berwarna:

- 🔴 **Perlu diperbaiki**: ada kesalahan yang harus dibetulkan.
- 🟡 **Hampir siap**: hanya ada peringatan.
- 🟢 **Siap dikirim**: tidak ditemukan kesalahan.

Alamat aplikasi: **https://&lt;username&gt;.github.io/cek-sk-posyandu/**

## Privasi

- **File SK tidak dikirim ke mana pun.** Membaca PDF/Word, OCR scan, dan pengecekan aturan semuanya berjalan di HP/laptop pengguna.
- Tidak ada server, tidak ada login, tidak ada analytics.
- Yang disimpan di perangkat hanya **kecamatan/desa terakhir** (localStorage, dipakai sebagai petunjuk deteksi) dan **cache aplikasi** (supaya bisa offline). File SK tidak disimpan.

## Cara pakai

1. Buka aplikasinya.
2. **Unggah SK**: PDF, Word (.docx), atau foto JPG/PNG per halaman (maks. 8 file, maks. 20 MB per file).
   Di HP bisa langsung **Foto dengan kamera**; ketuk lagi untuk halaman berikutnya.
   File Word lama (.doc) harus disimpan ulang sebagai .docx atau PDF.
3. Ketuk **Cek SK** dan tunggu. Scan dibaca dengan OCR, sekitar 10–40 detik per halaman.
   **Tidak perlu memilih apa-apa.** Jenis SK, kecamatan, desa/kelurahan, dan nama Posyandu dibaca otomatis dari isi SK (judul dan kepala SK).
4. Di hasil, lihat kotak **"Terbaca otomatis dari SK — benar?"**. Kalau ada yang salah, ketuk **Ubah**, betulkan, lalu **Cek SK** lagi. File tidak dibaca ulang, jadi hasilnya langsung keluar.
   Kalau desa atau jenis SK tidak terbaca (misalnya scan buram), aplikasi meminta Anda memilihnya.
5. Baca hasilnya. Perbaiki poin merah dan kuning, lalu cek ulang.
6. Ketuk **Bagikan hasil ke WhatsApp** kalau perlu mengirim ringkasan ke PIC/rekan.

Catatan: nama Posyandu otomatis diambil dari judul SK. Pastikan nama itu sama dengan nama di SIP (kalau beda, ketuk **Ubah** dan isi nama sesuai SIP).

> Pengecekan otomatis bisa keliru kalau scan buram. Tanda tangan dan cap tidak bisa dicek otomatis.

Kalau yang diunggah file Word atau PDF hasil ketik (bukan scan), aplikasi menampilkan pengingat: itu masih draf. Setelah benar, cetak, tanda tangani, cap, lalu scan ulang sebelum dikirim.

## Cara instal di HP / laptop

Setelah diinstal, aplikasi muncul seperti aplikasi biasa dan **bisa dipakai tanpa internet** (setelah dibuka sekali).

- **Android (Chrome):** buka alamat aplikasi → ketuk tombol **📲 Instal aplikasi** di halaman, atau menu ⋮ → **Instal aplikasi / Tambahkan ke layar utama**.
- **iPhone/iPad (Safari):** buka alamat aplikasi di **Safari** → ketuk **Bagikan** (kotak dengan panah ke atas) → **Tambahkan ke Layar Utama**.
- **Laptop (Chrome/Edge):** buka alamat aplikasi → klik tombol **Instal aplikasi** di halaman, atau ikon instal di ujung kanan kolom alamat.

Kalau ada versi baru, muncul tulisan **"Versi baru tersedia"** di atas. Ketuk **Muat ulang**.

## Cara update aturan

Semua aturan ada di satu file: **`rules.js`** (fungsi `cekSK(teks, opt)`).

1. Edit `rules.js` (langsung di GitHub juga bisa: buka file → ikon pensil).
2. Kalau di komputer, jalankan tes dulu:
   ```bash
   npm install
   node tests/run.mjs
   ```
3. Naikkan versi cache di **`sw.js`** (baris `const VERSION = 'v1.1.0'`, misalnya jadi `'v1.1.1'`) supaya HP pengguna mendapat versi baru.
4. Commit dan push ke `main`. GitHub Actions otomatis menjalankan tes lalu men-deploy ke GitHub Pages (±1–2 menit).

Deteksi otomatis ada di fungsi `deteksi()` di `rules.js`. Daftar desa/kelurahan ada di `wilayah.json` (format `{kecamatan: [[nama, "desa"|"kel"], ...]}`).

## Yang dicek

- Teks terbaca (minimal 400 huruf), jenis SK tidak tertukar, judul SK Tim Pembina tepat.
- Kepala SK: "KEPUTUSAN KEPALA DESA X" / "KEPUTUSAN LURAH X"; kop kelurahan.
- Tidak ada nama desa/kelurahan lain (sisa salinan).
- Nomor SK sama di kepala dan lampiran (toleran salah baca OCR; nomor SK lama di klausa pencabutan diabaikan).
- Tanggal sama (toleran salah baca nama bulan).
- Diktum pencabutan tidak salah jenis.
- Dasar hukum: Permendagri 13/2024, PP 16/2026 (bukan PP 43/2014), Kepmendagri 400.5-1935 Tahun 2026 (bukan 100.3-2834 Tahun 2025).
- Bagian "Menetapkan" terisi; format lampiran (LAMPIRAN/KEPUTUSAN/Nomor/Tanggal/Tentang + tabel NO/NAMA/JABATAN); masa bakti sama.
- Susunan: Ketua, Sekretaris, Bendahara (+ Penasihat untuk SK TP), ketua 6 bidang SPM (penggabungan bidang diperbolehkan), kader, **rangkap jabatan**.
- Nama Posyandu konsisten.
- Sisa template (diktum biaya 2 pilihan, catatan template), kata dobel, penomoran berantakan.

## Struktur proyek

```
index.html, styles.css, app.js   Tampilan dan alur layar
reader.js                        Baca PDF (pdf.js), Word (mammoth), OCR (Tesseract.js)
rules.js                         Aturan cek SK (modul ES, juga bisa di-require di Node)
wilayah.json                     Daftar kecamatan dan desa/kelurahan
sw.js, manifest.webmanifest      PWA (offline, instal)
vendor/                          pdf.js, mammoth, Tesseract.js, data bahasa OCR (ind, eng), font
tests/                           Fixture teks + tes Node + tes browser
tools/                           Pembuat ikon dan contoh PDF/scan untuk tes
```

## Tes

```bash
npm install
node tests/run.mjs          # tes aturan dengan fixture teks + file .docx
node tests/ocr-node.mjs     # OCR contoh scan (dan semua PDF di samples/) di Node
node tests/e2e.cjs          # tes browser Playwright (HP 390×844 & laptop 1366×768)
```

Taruh contoh scan SK asli di folder `samples/` untuk dites dengan `ocr-node.mjs`. File di folder itu tidak ikut di-commit.

## Lisensi pihak ketiga

pdf.js (Apache-2.0), mammoth.js (BSD-2-Clause), Tesseract.js (Apache-2.0), data bahasa tessdata (Apache-2.0), Plus Jakarta Sans (OFL-1.1).
